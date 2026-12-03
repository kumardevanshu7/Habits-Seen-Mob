import { create } from 'zustand';
import {
  AppReleaseInfo,
  CURRENT_APP_VERSION,
  CURRENT_BUILD_COMMIT,
  DownloadProgressDetails,
  NativeOtaDiagnostics,
  acknowledgeJustUpdated as acknowledgeNativeJustUpdated,
  cancelLiveDownload,
  checkForAppUpdate,
  downloadAndInstallApk,
  downloadLiveUpdate,
  getNativeOtaDiagnostics,
  openApkInstallerPopup,
  relaunchNativeApp,
  resetToBuiltinBundle,
  restartApp,
} from '../services/updateService';
import { DirectOta, isDirectOtaAvailable } from '../services/directOta';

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
  if (phase === 'connecting') return 'Connecting to GitHub (cache bypassed)...';
  if (phase.startsWith('retrying_')) return `Retrying download (attempt ${phase.split('_')[1] || '2'})...`;
  if (phase === 'verifying') return 'Verifying APK package signature & versionCode...';
  if (phase === 'extracting') return 'Extracting & verifying bundle files...';
  if (phase === 'staging') return 'Preparing update for restart...';
  if (phase === 'ready') return 'Verified and ready to install!';
  if (typeof details.downloadedMb === 'number' && typeof details.totalMb === 'number' && details.totalMb > 0) {
    return `${details.downloadedMb.toFixed(2)} MB / ${details.totalMb.toFixed(2)} MB`;
  }
  if (details.downloadedBytes && details.totalBytes && details.totalBytes > 0) {
    const dlMb = (details.downloadedBytes / (1024 * 1024)).toFixed(2);
    const totalMb = (details.totalBytes / (1024 * 1024)).toFixed(2);
    return `${dlMb} MB / ${totalMb} MB`;
  }
  if (details.downloadedBytes && details.downloadedBytes > 0) {
    return `${(details.downloadedBytes / (1024 * 1024)).toFixed(2)} MB downloaded...`;
  }
  return 'Downloading update...';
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

export type OtaDialogState =
  | 'hidden'
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'downloading'
  | 'needs-permission'
  | 'ready-to-install'
  | 'just-updated'
  | 'error';

export interface VerifiedApkMeta {
  versionCode: number;
  versionName: string;
  mirrorUsed?: string;
}

interface UpdateStoreState {
  updateStatus: UpdateStatus;
  dialogState: OtaDialogState;
  updateInfo: AppReleaseInfo | null;
  updateError: string | null;
  downloadProgress: number;
  downloadStageText: string;
  downloadedMb: number;
  totalMb: number;
  verifiedApkInfo: VerifiedApkMeta | null;
  justUpdatedMeta: { fromCode: number; toCode: number; versionName: string } | null;
  lastCheckedAt: string;
  pendingBundleId: string | null;
  diagnostics: NativeOtaDiagnostics | null;
  isRestarting: boolean;
  isRestartModalOpen: boolean;

  setRestartModalOpen: (open: boolean) => void;
  openUpdateDialog: () => void;
  closeUpdateDialog: () => void;
  initStartupCheck: () => Promise<void>;
  syncNativeStatus: () => Promise<void>;
  checkUpdates: (userInitiated?: boolean) => Promise<void>;
  startApkDownloadAndInstall: () => Promise<void>;
  reopenApkInstallerPopup: () => Promise<void>;
  startLiveDownload: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  restartToApply: () => Promise<void>;
  relaunchNow: () => Promise<void>;
  dismissJustUpdated: () => Promise<void>;
  resetToBuiltin: () => Promise<void>;
}

let startupInitialized = false;
let resumeListenerBound = false;

export const useUpdateStore = create<UpdateStoreState>((set, get) => ({
  updateStatus: 'idle',
  dialogState: 'hidden',
  updateInfo: null,
  updateError: null,
  downloadProgress: 0,
  downloadStageText: '',
  downloadedMb: 0,
  totalMb: 0,
  verifiedApkInfo: null,
  justUpdatedMeta: null,
  lastCheckedAt: '',
  pendingBundleId: null,
  diagnostics: null,
  isRestarting: false,
  isRestartModalOpen: false,

  setRestartModalOpen: (open: boolean) => set({ isRestartModalOpen: open }),

  openUpdateDialog: () => {
    const state = get();
    if (state.dialogState !== 'hidden') return;
    if (state.justUpdatedMeta) {
      set({ dialogState: 'just-updated' });
      return;
    }
    if (state.verifiedApkInfo || state.diagnostics?.hasCachedApk) {
      set({
        dialogState:
          state.diagnostics?.canRequestPackageInstalls === false
            ? 'needs-permission'
            : 'ready-to-install',
      });
      return;
    }
    if (state.updateInfo?.hasUpdate) {
      set({ dialogState: 'update-available' });
      return;
    }
    if (state.updateInfo && !state.updateInfo.hasUpdate) {
      set({ dialogState: 'up-to-date' });
      return;
    }
    void get().checkUpdates(true);
  },

  closeUpdateDialog: () => {
    if (get().dialogState === 'just-updated') {
      void get().dismissJustUpdated();
      return;
    }
    set({ dialogState: 'hidden' });
  },

  initStartupCheck: async () => {
    if (startupInitialized) return;
    startupInitialized = true;

    if (!resumeListenerBound && isDirectOtaAvailable()) {
      resumeListenerBound = true;
      DirectOta.addListener('apkInstallerLaunched', (event) => {
        if (event?.status === 'INSTALL_LAUNCHED') {
          set({
            dialogState: 'ready-to-install',
            updateError: null,
          });
        }
      }).catch(() => {});
    }

    await get().syncNativeStatus();
    const diag = get().diagnostics;
    if (diag?.justUpdated && diag.installedVersionCode) {
      set({
        justUpdatedMeta: {
          fromCode: diag.justUpdatedFromCode || 0,
          toCode: diag.installedVersionCode,
          versionName: diag.installedVersionName || CURRENT_APP_VERSION,
        },
        dialogState: 'just-updated',
      });
      return;
    }

    // Silent background check on launch; only shows dialog automatically if a newer version is found
    await get().checkUpdates(false);
  },

  syncNativeStatus: async () => {
    try {
      const diag = await getNativeOtaDiagnostics();
      const stored = readStoredPendingOta();
      const nativePendingId = diag.pendingBundleId;
      const nativePendingCommit = (diag.pendingCommit || '').toLowerCase();
      const running = (CURRENT_BUILD_COMMIT || '').toLowerCase();

      if (stored?.commitSha && running && stored.commitSha.toLowerCase() === running) {
        saveStoredPendingOta(null);
      }

      const cachedMeta: VerifiedApkMeta | null =
        diag.hasCachedApk && diag.cachedApkVersionCode && diag.cachedApkVersionCode > 0
          ? {
              versionCode: diag.cachedApkVersionCode,
              versionName: diag.cachedApkVersionName || CURRENT_APP_VERSION,
            }
          : get().verifiedApkInfo;

      if (nativePendingId && (!nativePendingCommit || nativePendingCommit !== running)) {
        set((state) => ({
          diagnostics: diag,
          verifiedApkInfo: cachedMeta,
          pendingBundleId: nativePendingId,
          updateStatus:
            state.updateStatus === 'downloading' || state.updateStatus === 'checking'
              ? state.updateStatus
              : 'ready-to-restart',
        }));
        return;
      }

      set({ diagnostics: diag, verifiedApkInfo: cachedMeta });
    } catch {
      // Non-fatal diagnostics sync
    }
  },

  checkUpdates: async (userInitiated = true) => {
    const { updateStatus } = get();
    if (updateStatus === 'checking' || updateStatus === 'downloading') {
      if (userInitiated) {
        set({ dialogState: updateStatus === 'downloading' ? 'downloading' : 'checking' });
      }
      return;
    }

    set((state) => ({
      updateStatus: 'checking',
      updateError: null,
      dialogState: userInitiated ? 'checking' : state.dialogState,
    }));

    try {
      const [release, diag] = await Promise.all([
        checkForAppUpdate(),
        getNativeOtaDiagnostics().catch(() => null),
      ]);
      const formattedTime =
        release.checkedAtFormatted ||
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      set((state) => ({
        diagnostics: diag || state.diagnostics,
        updateInfo: release,
        lastCheckedAt: formattedTime,
        updateStatus: release.hasUpdate ? 'available' : 'latest',
        dialogState: release.hasUpdate
          ? 'update-available'
          : userInitiated
          ? 'up-to-date'
          : state.dialogState,
      }));
    } catch (err: any) {
      const errMsg =
        err?.message || 'Could not connect to GitHub. Please check your internet connection.';
      set((state) => ({
        updateStatus: 'error',
        updateError: errMsg,
        dialogState: userInitiated ? 'error' : state.dialogState,
      }));
    }
  },

  startApkDownloadAndInstall: async () => {
    const { updateInfo, updateStatus } = get();
    if (updateStatus === 'downloading') return;

    set({
      updateStatus: 'downloading',
      dialogState: 'downloading',
      downloadProgress: 2,
      downloadedMb: 0,
      totalMb: 0,
      downloadStageText: 'Connecting to GitHub APK mirrors...',
      updateError: null,
    });

    try {
      const result = await downloadAndInstallApk(
        updateInfo?.apkDownloadUrl,
        updateInfo?.versionCode,
        (details) => {
          set({
            downloadProgress: details.percent,
            downloadedMb: details.downloadedMb || 0,
            totalMb: details.totalMb || 0,
            downloadStageText: formatProgressLabel(details),
          });
        }
      );

      const diag = await getNativeOtaDiagnostics().catch(() => get().diagnostics);
      const nextState: OtaDialogState =
        result.status === 'NEEDS_PERMISSION' ? 'needs-permission' : 'ready-to-install';

      set({
        diagnostics: diag,
        updateStatus: 'available',
        dialogState: nextState,
        downloadProgress: 100,
        downloadStageText: 'APK verified & ready!',
        verifiedApkInfo: {
          versionCode: result.archiveVersionCode,
          versionName: result.archiveVersionName || updateInfo?.version || CURRENT_APP_VERSION,
          mirrorUsed: result.mirrorUsed,
        },
        updateError: null,
      });
    } catch (err: any) {
      set({
        updateStatus: 'error',
        dialogState: 'error',
        downloadStageText: '',
        updateError:
          err?.message || 'APK download verification failed. Tap Retry to try the next mirror.',
      });
    }
  },

  reopenApkInstallerPopup: async () => {
    set({ updateError: null });
    try {
      const res = await openApkInstallerPopup();
      const diag = await getNativeOtaDiagnostics().catch(() => get().diagnostics);
      set({
        diagnostics: diag,
        dialogState: res.status === 'NEEDS_PERMISSION' ? 'needs-permission' : 'ready-to-install',
      });
    } catch (err: any) {
      // Fallback: if no cached APK exists yet, download & install fresh
      if (get().updateInfo?.apkDownloadUrl) {
        await get().startApkDownloadAndInstall();
        return;
      }
      set({
        dialogState: 'error',
        updateError: err?.message || 'Could not launch Android APK installer.',
      });
    }
  },

  startLiveDownload: async () => {
    const { updateInfo, updateStatus } = get();
    if (!updateInfo || !updateInfo.bundleUrl || updateStatus === 'downloading') return;

    set({
      updateStatus: 'downloading',
      dialogState: 'downloading',
      downloadProgress: 2,
      downloadedMb: 0,
      totalMb: 0,
      downloadStageText: 'Connecting to GitHub CDN...',
      updateError: null,
      pendingBundleId: null,
    });

    try {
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
          dialogState: 'hidden',
          downloadProgress: 100,
          downloadStageText: 'Ready to restart!',
          pendingBundleId: res.bundleId || null,
          isRestartModalOpen: true,
        });
      } else {
        set({
          updateStatus: 'available',
          dialogState: 'update-available',
          downloadStageText: '',
          updateError:
            res.error || 'Web bundle failed. Tap Download & Install APK instead.',
        });
      }
    } catch (err: any) {
      set({
        updateStatus: 'available',
        dialogState: 'update-available',
        downloadStageText: '',
        updateError:
          err?.message || 'Web bundle failed unexpectedly. Tap Download & Install APK instead.',
      });
    }
  },

  cancelDownload: async () => {
    try {
      await cancelLiveDownload();
    } catch {
      // Ensure local state always recovers even if native plugin rejects cancellation
    } finally {
      set({
        updateStatus: get().updateInfo?.hasUpdate ? 'available' : 'idle',
        dialogState: get().updateInfo?.hasUpdate ? 'update-available' : 'hidden',
        downloadProgress: 0,
        downloadStageText: '',
      });
    }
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
          'Could not switch bundle automatically. Use Download & Install APK instead.',
      });
    }
  },

  relaunchNow: async () => {
    if (get().isRestarting) return;
    set({ isRestarting: true });
    try {
      await relaunchNativeApp();
    } catch {
      set({ isRestarting: false });
      window.location.reload();
    }
  },

  dismissJustUpdated: async () => {
    await acknowledgeNativeJustUpdated();
    set({ justUpdatedMeta: null, dialogState: 'hidden' });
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
