import { create } from 'zustand';
import {
  AppReleaseInfo,
  CURRENT_BUILD_COMMIT,
  DownloadProgressDetails,
  NativeOtaDiagnostics,
  cancelLiveDownload,
  checkForAppUpdate,
  downloadLiveUpdate,
  getNativeOtaDiagnostics,
  resetToBuiltinBundle,
  restartApp,
} from '../services/updateService';

const PENDING_OTA_STORAGE_KEY = 'hs_pending_ota_v1';

interface StoredPendingOta {
  bundleId?: string;
  version?: string;
  commitSha?: string;
}

function readStoredPendingOta(): StoredPendingOta | null {
  try {
    const raw = localStorage.getItem(PENDING_OTA_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveStoredPendingOta(pending: StoredPendingOta | null): void {
  try {
    if (!pending) {
      localStorage.removeItem(PENDING_OTA_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_OTA_STORAGE_KEY, JSON.stringify(pending));
    }
  } catch {
    // Non-fatal
  }
}

function formatProgressLabel(details: DownloadProgressDetails): string {
  const phase = details.phase || 'downloading';
  if (phase === 'connecting') return 'Connecting to GitHub CDN...';
  if (phase.startsWith('retrying_')) return `Retrying download (attempt ${phase.split('_')[1] || '2'})...`;
  if (phase === 'verifying') return 'Verifying SHA-256 checksum...';
  if (phase === 'extracting') return 'Extracting & verifying bundle files...';
  if (phase === 'staging') return 'Preparing bundle for restart...';
  if (phase === 'ready') return 'Ready to restart!';
  if (details.downloadedBytes && details.totalBytes && details.totalBytes > 0) {
    const dlMb = (details.downloadedBytes / (1024 * 1024)).toFixed(2);
    const totalMb = (details.totalBytes / (1024 * 1024)).toFixed(2);
    return `${dlMb} MB / ${totalMb} MB`;
  }
  if (details.downloadedBytes && details.downloadedBytes > 0) {
    return `${(details.downloadedBytes / (1024 * 1024)).toFixed(2)} MB downloaded...`;
  }
  return 'Downloading update bundle...';
}

function extractCommitFromVersion(version?: string): string {
  if (!version) return '';
  const clean = version.replace(/^v/i, '').trim();
  if (clean.includes('-')) {
    return clean.split('-').slice(1).join('-').trim().toLowerCase();
  }
  return '';
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready-to-restart'
  | 'latest'
  | 'error';

interface UpdateStoreState {
  updateStatus: UpdateStatus;
  updateInfo: AppReleaseInfo | null;
  updateError: string | null;
  downloadProgress: number;
  downloadStageText: string;
  pendingBundleId: string | null;
  diagnostics: NativeOtaDiagnostics | null;
  isRestarting: boolean;
  isRestartModalOpen: boolean;

  setRestartModalOpen: (open: boolean) => void;
  syncNativeStatus: () => Promise<void>;
  checkUpdates: () => Promise<void>;
  startLiveDownload: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  restartToApply: () => Promise<void>;
  resetToBuiltin: () => Promise<void>;
}

export const useUpdateStore = create<UpdateStoreState>((set, get) => ({
  updateStatus: 'idle',
  updateInfo: null,
  updateError: null,
  downloadProgress: 0,
  downloadStageText: '',
  pendingBundleId: null,
  diagnostics: null,
  isRestarting: false,
  isRestartModalOpen: false,

  setRestartModalOpen: (open: boolean) => set({ isRestartModalOpen: open }),

  syncNativeStatus: async () => {
    try {
      const diag = await getNativeOtaDiagnostics();
      const stored = readStoredPendingOta();
      const nativePendingId = diag.pendingBundleId;
      const nativePendingCommit = (diag.pendingCommit || '').toLowerCase();
      const running = (CURRENT_BUILD_COMMIT || '').toLowerCase();

      // Clear stale pending record if this running JS commit ALREADY reflects it
      if (stored?.commitSha && running && stored.commitSha.toLowerCase() === running) {
        saveStoredPendingOta(null);
      }

      if (nativePendingId && (!nativePendingCommit || nativePendingCommit !== running)) {
        set((state) => ({
          diagnostics: diag,
          pendingBundleId: nativePendingId,
          updateStatus:
            state.updateStatus === 'downloading' || state.updateStatus === 'checking'
              ? state.updateStatus
              : 'ready-to-restart',
        }));
        return;
      }

      const freshStored = readStoredPendingOta();
      if (freshStored?.bundleId && diag.engine === 'capgo' && diag.pendingBundleId === freshStored.bundleId) {
        set((state) => ({
          diagnostics: diag,
          pendingBundleId: freshStored.bundleId || null,
          updateStatus:
            state.updateStatus === 'downloading' || state.updateStatus === 'checking'
              ? state.updateStatus
              : 'ready-to-restart',
        }));
        return;
      }

      set({ diagnostics: diag });
    } catch {
      // Non-fatal diagnostics sync
    }
  },

  checkUpdates: async () => {
    const { updateStatus } = get();
    if (updateStatus === 'checking' || updateStatus === 'downloading') return;

    set({ updateStatus: 'checking', updateError: null });
    try {
      const [release, diag] = await Promise.all([
        checkForAppUpdate(),
        getNativeOtaDiagnostics().catch(() => null),
      ]);
      set({
        diagnostics: diag,
        updateInfo: release,
        updateStatus: release.hasUpdate ? 'available' : 'latest',
      });
    } catch (err: any) {
      set({
        updateStatus: 'error',
        updateError:
          err?.message || 'Could not connect to GitHub. Please check internet connection.',
      });
    }
  },

  startLiveDownload: async () => {
    const { updateInfo, updateStatus } = get();
    if (!updateInfo || !updateInfo.bundleUrl || updateStatus === 'downloading') return;

    set({
      updateStatus: 'downloading',
      downloadProgress: 2,
      downloadStageText: 'Connecting to GitHub CDN...',
      updateError: null,
      pendingBundleId: null,
    });

    const res = await downloadLiveUpdate(
      updateInfo.bundleUrl,
      updateInfo.version,
      updateInfo.checksum,
      (details) => {
        set({
          downloadProgress: details.percent,
          downloadStageText: formatProgressLabel(details),
        });
      }
    );

    if (res.success) {
      saveStoredPendingOta({
        bundleId: res.bundleId,
        version: updateInfo.version,
        commitSha: extractCommitFromVersion(updateInfo.version),
      });
      const diag = await getNativeOtaDiagnostics().catch(() => get().diagnostics);
      set({
        diagnostics: diag,
        updateStatus: 'ready-to-restart',
        downloadProgress: 100,
        downloadStageText: 'Ready to restart!',
        pendingBundleId: res.bundleId || null,
        isRestartModalOpen: true,
      });
    } else {
      set({
        updateStatus: 'available',
        downloadStageText: '',
        updateError:
          res.error || 'Live bundle update failed. You can still download the full APK.',
      });
    }
  },

  cancelDownload: async () => {
    await cancelLiveDownload();
    set({
      updateStatus: get().updateInfo?.hasUpdate ? 'available' : 'idle',
      downloadProgress: 0,
      downloadStageText: '',
    });
  },

  restartToApply: async () => {
    const { pendingBundleId, isRestarting } = get();
    if (isRestarting) return;
    set({ isRestarting: true, updateError: null });
    try {
      await restartApp(pendingBundleId);
    } catch (err: any) {
      set({
        isRestarting: false,
        updateError:
          err?.message ||
          'Could not switch OTA bundle automatically. Try closing & reopening the app or install the APK directly.',
      });
    }
  },

  resetToBuiltin: async () => {
    set({ isRestarting: true, updateError: null });
    try {
      saveStoredPendingOta(null);
      await resetToBuiltinBundle();
    } catch (err: any) {
      set({
        isRestarting: false,
        updateError: err?.message || 'Could not reset to built-in version.',
      });
    }
  },
}));
