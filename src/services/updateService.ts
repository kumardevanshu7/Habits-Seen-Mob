// Service to check and trigger GitHub Live Updates (OTA) & Releases for HabitSeen

import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { Capacitor } from '@capacitor/core';
import {
  DirectOta,
  DirectOtaApkDownloadResult,
  DirectOtaProgressEvent,
  DirectOtaStatus,
  isDirectOtaAvailable,
} from './directOta';

export interface DownloadProgressDetails {
  percent: number;
  phase?: string;
  downloadedBytes?: number;
  totalBytes?: number;
  downloadedMb?: number;
  totalMb?: number;
}

export interface NativeOtaDiagnostics {
  engine: 'direct' | 'capgo' | 'web';
  runningCommit: string;
  installedVersionCode?: number;
  installedVersionName?: string;
  justUpdated?: boolean;
  justUpdatedFromCode?: number;
  hasCachedApk?: boolean;
  cachedApkVersionCode?: number;
  cachedApkVersionName?: string;
  canRequestPackageInstalls?: boolean;
  activeBundleId?: string;
  activeVersion?: string;
  activeCommit?: string;
  pendingBundleId?: string;
  pendingVersion?: string;
  pendingCommit?: string;
}

export interface AppReleaseInfo {
  version: string;
  versionCode?: number;
  installedVersionCode?: number;
  installedVersionName?: string;
  commitSha?: string;
  sourceLabel?: string;
  checkedAtFormatted?: string;
  name: string;
  notes: string;
  bundleUrl?: string; // Direct OTA bundle zip URL (for live update without installing APK)
  bundleSizeBytes?: number; // Byte size of bundle.zip for transparent mobile UX
  checksum?: string; // SHA-256 checksum of bundle.zip required by CapgoUpdater
  apkDownloadUrl?: string; // Direct verified APK URL
  publishedAt: string;
  hasUpdate: boolean;
  isLiveUpdate?: boolean; // True if OTA live update bundle is available
}

export interface ParsedReleaseDetails {
  title: string;
  commitSha?: string;
  message: string;
}

/**
 * Strips raw markdown syntax and cleanly formats release notes for mobile display
 */
export function parseReleaseNotes(rawNotes: string, version?: string): ParsedReleaseDetails {
  if (!rawNotes) {
    return {
      title: 'Update Highlights',
      commitSha: version?.includes('-') ? version.split('-').slice(1).join('-') : undefined,
      message: 'Includes stability and performance improvements.',
    };
  }

  const commitMatch = rawNotes.match(/Commit[\*:`\s]+([a-f0-9]{7,40})/i);
  const commitSha = commitMatch
    ? commitMatch[1]
    : version?.includes('-')
    ? version.split('-').slice(1).join('-')
    : undefined;

  const messageMatch = rawNotes.match(/Message[\*:`\s]+([^\n\r]+)/i);
  let cleanMessage = messageMatch ? messageMatch[1].trim() : '';

  if (!cleanMessage) {
    cleanMessage = rawNotes
      .replace(/###\s*[^\n\r]+/g, '')
      .replace(/\*\s*\*\*Commit\*\*[^\n\r]+/gi, '')
      .replace(/\*\s*\*\*Built by\*\*[^\n\r]+/gi, '')
      .replace(/Download the attached[^\n\r]+/gi, '')
      .replace(/[\*`#_]/g, '')
      .trim();
  }

  cleanMessage = cleanMessage.replace(/^["'`]+|["'`]+$/g, '').trim();

  return {
    title: 'Update Highlights',
    commitSha,
    message: cleanMessage || 'Bug fixes, UI enhancements, and stability improvements.',
  };
}

export const CURRENT_APP_VERSION = '1.0.19';
export const CURRENT_APP_VERSION_CODE = 19;
export const CURRENT_BUILD_COMMIT =
  ((import.meta as any).env?.VITE_COMMIT_SHA as string) || '1ea0fa4'; // Injected build commit SHA
export const GITHUB_REPO = 'kumardevanshu7/Habits-Seen-Mob';

/**
 * Checks if a release tag represents a newer version than currently installed
 */
export function isReleaseNewer(
  releaseTag: string,
  currentVersion: string,
  currentCommit: string
): boolean {
  const cleanTag = releaseTag.replace(/^v/i, '').trim();
  const cleanCurrent = currentVersion.replace(/^v/i, '').trim();

  // If the release tag directly contains or matches the current build commit, it's the exact same build
  if (currentCommit && cleanTag.toLowerCase().includes(currentCommit.toLowerCase())) {
    return false;
  }

  // Check semantic version difference (e.g. "1.1.0" vs "1.0.0")
  const tagBase = cleanTag.split('-')[0];
  const currentBase = cleanCurrent.split('-')[0];
  const semverComp = compareVersions(tagBase, currentBase);

  if (semverComp > 0) return true;
  if (semverComp < 0) return false;

  // If base versions are equal (e.g. 1.0.0 vs 1.0.0):
  // If the release has a commit suffix and it's different from our current commit, it's newer
  const tagCommit = cleanTag.includes('-') ? cleanTag.split('-').slice(1).join('-') : '';
  if (tagCommit && currentCommit && tagCommit.toLowerCase() !== currentCommit.toLowerCase()) {
    return true;
  }

  return false;
}

/**
 * Compares two semantic version strings (e.g. "1.0.1" vs "1.0.0")
 * Returns:
 *   1 if v1 > v2 (v1 is newer)
 *  -1 if v1 < v2 (v1 is older)
 *   0 if equal
 */
export function compareVersions(v1: string, v2: string): number {
  const clean1 = v1.replace(/^v/i, '').trim();
  const clean2 = v2.replace(/^v/i, '').trim();

  const parts1 = clean1.split('.').map((p) => parseInt(p, 10) || 0);
  const parts2 = clean2.split('.').map((p) => parseInt(p, 10) || 0);

  const len = Math.max(parts1.length, parts2.length);
  for (let i = 0; i < len; i++) {
    const p1 = parts1[i] ?? 0;
    const p2 = parts2[i] ?? 0;
    if (p1 > p2) return 1;
    if (p1 < p2) return -1;
  }
  return 0;
}

function formatDownloadError(rawMessage?: string): string {
  const msg = rawMessage || '';
  if (/download_cancelled/i.test(msg)) {
    return 'Download cancelled.';
  }
  if (/insufficient_disk_space/i.test(msg)) {
    return 'Not enough phone storage space free. Free up a little space or install the APK directly.';
  }
  if (/checksum/i.test(msg)) {
    return 'Update security verification failed. Please retry or download the full APK.';
  }
  if (/integrity validation/i.test(msg)) {
    return 'Downloaded package was incomplete or corrupted. Please tap Download again.';
  }
  if (/timeout|timed out|socket/i.test(msg)) {
    return 'Download timed out on slow network. Tap Download again or switch to Wi-Fi.';
  }
  if (/low_mem_fail/i.test(msg)) {
    return 'Device memory ran low during download. Close other apps and retry.';
  }
  return msg || 'Download failed. You can still download the full APK.';
}

async function getEffectiveBuildCommit(): Promise<string> {
  // Always trust CURRENT_BUILD_COMMIT baked into the running JS bundle Chromium is actually executing,
  // because native bundle metadata can outpace or mismatch WebView reloads if a switch hasn't completed.
  return CURRENT_BUILD_COMMIT;
}

export async function getNativeOtaDiagnostics(): Promise<NativeOtaDiagnostics> {
  if (!Capacitor.isNativePlatform()) {
    return {
      engine: 'web',
      runningCommit: CURRENT_BUILD_COMMIT,
    };
  }

  if (isDirectOtaAvailable()) {
    try {
      const status: DirectOtaStatus = await DirectOta.getStatus();
      return {
        engine: 'direct',
        runningCommit: CURRENT_BUILD_COMMIT,
        installedVersionCode: status.nativeVersionCode,
        installedVersionName: status.nativeVersionName,
        justUpdated: status.justUpdated,
        justUpdatedFromCode: status.justUpdatedFromCode,
        hasCachedApk: status.hasCachedApk,
        cachedApkVersionCode: status.cachedApkVersionCode,
        cachedApkVersionName: status.cachedApkVersionName,
        canRequestPackageInstalls: status.canRequestPackageInstalls,
        activeBundleId: status.activeBundleId || undefined,
        activeVersion: status.activeVersion || undefined,
        activeCommit: status.activeCommit || undefined,
        pendingBundleId: status.pendingBundleId || undefined,
        pendingVersion: status.pendingVersion || undefined,
        pendingCommit: status.pendingCommit || undefined,
      };
    } catch {
      return { engine: 'direct', runningCommit: CURRENT_BUILD_COMMIT };
    }
  }

  try {
    const cur = await CapacitorUpdater.current();
    const next = await CapacitorUpdater.getNextBundle().catch(() => null);
    return {
      engine: 'capgo',
      runningCommit: CURRENT_BUILD_COMMIT,
      activeBundleId: cur?.bundle?.id,
      activeVersion: cur?.bundle?.version,
      pendingBundleId: next?.id || undefined,
      pendingVersion: next?.version || undefined,
    };
  } catch {
    return { engine: 'capgo', runningCommit: CURRENT_BUILD_COMMIT };
  }
}

export async function cancelLiveDownload(): Promise<void> {
  if (isDirectOtaAvailable()) {
    await DirectOta.cancelDownload().catch(() => {});
  }
}

export async function resetToBuiltinBundle(): Promise<void> {
  if (isDirectOtaAvailable()) {
    await DirectOta.resetToBuiltin({ restart: true });
    return;
  }
  if (Capacitor.isNativePlatform()) {
    await CapacitorUpdater.reset();
    await CapacitorUpdater.reload();
  }
}

/**
 * Checks GitHub Releases & Commits for the latest HabitSeen Live Updates and APKs
 */
export async function checkForAppUpdate(): Promise<AppReleaseInfo> {
  try {
    const activeCommit = await getEffectiveBuildCommit();

    // 0. Preferred native multi-source check (GitHub Contents API + Releases + Raw + jsDelivr, cache-bypassed)
    if (isDirectOtaAvailable()) {
      try {
        const res = await DirectOta.checkApkUpdate({ runningCommit: activeCommit });
        const displayVersion = res.fetchedCommit
          ? `${res.fetchedVersionName || CURRENT_APP_VERSION}-${res.fetchedCommit}`
          : res.fetchedVersionName || CURRENT_APP_VERSION;
        return {
          version: displayVersion,
          versionCode: res.fetchedVersionCode || undefined,
          installedVersionCode: res.installedVersionCode || undefined,
          installedVersionName: res.installedVersionName || CURRENT_APP_VERSION,
          commitSha: res.fetchedCommit || undefined,
          sourceLabel: res.sourceLabel || 'GitHub Releases',
          checkedAtFormatted: res.checkedAtFormatted || undefined,
          name: `HabitSeen v${res.fetchedVersionName || CURRENT_APP_VERSION}`,
          notes:
            res.notes ||
            'Verified HabitSeen update ready for direct in-app APK installation.',
          apkDownloadUrl:
            res.apkUrl ||
            `https://github.com/${GITHUB_REPO}/releases/latest/download/HabitSeen.apk`,
          bundleUrl: res.bundleUrl || undefined,
          checksum: res.bundleChecksum || undefined,
          bundleSizeBytes:
            typeof res.bundleSizeBytes === 'number' && res.bundleSizeBytes > 0
              ? res.bundleSizeBytes
              : undefined,
          publishedAt: res.updatedAt || new Date().toISOString(),
          hasUpdate: Boolean(res.updateAvailable),
          isLiveUpdate: Boolean(res.bundleUrl),
        };
      } catch (nativeErr) {
        console.warn('Native checkApkUpdate fallback to web GitHub API:', nativeErr);
      }
    }

    // 1. Check recent official GitHub Releases + /releases/latest (GitHub's /releases list sorts tags
    // lexicographically by tag name instead of publish timestamp, which previously put v1.0.0-e8d5fe5 above v1.0.0-a0cec63!)
    let latestRelease: any = null;
    let pendingUploadRelease: any = null;
    let releaseCheckError: string | null = null;
    const cacheBust = Date.now();
    try {
      const headers = { Accept: 'application/vnd.github.v3+json' };
      const [listRes, latestTagRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=20&_ts=${cacheBust}`, {
          cache: 'no-store',
          headers,
        }),
        fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest?_ts=${cacheBust}`, {
          cache: 'no-store',
          headers,
        }).catch(() => null),
      ]);

      const combined: any[] = [];
      if (latestTagRes && latestTagRes.ok) {
        const latestObj = await latestTagRes.json().catch(() => null);
        if (latestObj && !latestObj.draft && !latestObj.prerelease) {
          combined.push(latestObj);
        }
      }

      if (listRes.ok) {
        const releases = await listRes.json();
        if (Array.isArray(releases)) {
          for (const r of releases) {
            if (!r?.draft && !r?.prerelease && !combined.some((x) => x.id === r.id)) {
              combined.push(r);
            }
          }
        }
      } else if (!combined.length && listRes.status !== 404) {
        releaseCheckError =
          listRes.status === 403 || listRes.status === 429
            ? 'GitHub API rate limit reached. Please try again in a few minutes.'
            : `GitHub Releases returned HTTP ${listRes.status}.`;
      }

      if (combined.length > 0) {
        // Always sort strictly newest-first by publish/create timestamp
        const releaseTime = (r: any) =>
          Date.parse(r?.published_at || r?.created_at || '') || 0;
        const validReleases = [...combined].sort((a, b) => releaseTime(b) - releaseTime(a));

        const newest = validReleases[0] || null;
        const withBundle = validReleases.find(
          (r: any) =>
            Array.isArray(r.assets) &&
            r.assets.some((a: any) => a.name?.toLowerCase() === 'bundle.zip')
        );

        // If the newest release is still uploading bundle.zip, avoid falling back to a stale release
        if (newest && withBundle && newest.id !== withBundle.id) {
          const newestTag = (newest.tag_name || '').replace(/^v/i, '').trim();
          if (isReleaseNewer(newestTag, CURRENT_APP_VERSION, activeCommit)) {
            pendingUploadRelease = newest;
          }
        }

        latestRelease =
          withBundle ||
          validReleases.find((r: any) => Array.isArray(r.assets) && r.assets.length > 0) ||
          newest ||
          null;
      }
    } catch (err: any) {
      releaseCheckError = err?.message || 'Could not reach GitHub Releases.';
    }

    if (pendingUploadRelease && !latestRelease?.assets?.some((a: any) => a.name?.toLowerCase() === 'bundle.zip')) {
      const pendingTag = (pendingUploadRelease.tag_name || '').replace(/^v/i, '').trim();
      return {
        version: pendingTag || CURRENT_APP_VERSION,
        name: pendingUploadRelease.name || `HabitSeen v${pendingTag}`,
        notes: 'GitHub Actions is currently compiling the in-app live update bundle (~2 mins). Tap Check Updates again shortly.',
        hasUpdate: false,
        publishedAt: pendingUploadRelease.published_at || new Date().toISOString(),
        isLiveUpdate: false,
      };
    }

    if (latestRelease) {
      const latestTag = (latestRelease.tag_name || '').replace(/^v/i, '').trim();

      // Look for bundle.zip (live OTA update)
      const bundleAsset = Array.isArray(latestRelease.assets)
        ? latestRelease.assets.find(
            (a: { name?: string }) =>
              a.name?.toLowerCase() === 'bundle.zip' ||
              a.name?.toLowerCase().endsWith('.zip')
          )
        : undefined;

      // Extract sha256 checksum from asset digest (GitHub API provides sha256:...) or release body
      const rawDigest: string = (bundleAsset as any)?.digest || '';
      let bundleChecksum = rawDigest ? rawDigest.replace(/^sha256:/i, '').trim().toLowerCase() : '';
      if (!bundleChecksum && latestRelease.body) {
        const match = latestRelease.body.match(/Checksum[\*:`\s]+([a-f0-9]{64})/i);
        if (match) {
          bundleChecksum = match[1].trim().toLowerCase();
        }
      }

      // Look for HabitSeen.apk (full installer)
      const apkAsset = Array.isArray(latestRelease.assets)
        ? latestRelease.assets.find(
            (a: { name?: string; content_type?: string }) =>
              a.name?.toLowerCase().endsWith('.apk') ||
              a.content_type === 'application/vnd.android.package-archive'
          )
        : undefined;

      const hasNewerVersion = isReleaseNewer(latestTag, CURRENT_APP_VERSION, activeCommit);

      if (hasNewerVersion) {
        return {
          version: latestTag || CURRENT_APP_VERSION,
          name: latestRelease.name || `HabitSeen v${latestTag}`,
          notes: latestRelease.body || 'Includes new features, UI enhancements, and stability improvements.',
          bundleUrl: bundleAsset?.browser_download_url,
          bundleSizeBytes: typeof bundleAsset?.size === 'number' ? bundleAsset.size : undefined,
          checksum: bundleChecksum || undefined,
          apkDownloadUrl: apkAsset?.browser_download_url || latestRelease.html_url,
          publishedAt: latestRelease.published_at || new Date().toISOString(),
          hasUpdate: true,
          isLiveUpdate: Boolean(bundleAsset),
        };
      }
    }

    // 2. Check live GitHub Commits on main branch to detect pushed updates that are still building
    const commitRes = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/commits?per_page=1&_ts=${cacheBust}`,
      {
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github.v3+json',
        },
      }
    );

    if (commitRes.ok) {
      const commits = await commitRes.json();
      if (Array.isArray(commits) && commits.length > 0) {
        const latestCommit = commits[0];
        const shortSha = (latestCommit.sha || '').slice(0, 7);
        const commitMsg = latestCommit.commit?.message?.split('\n')[0] || 'Latest updates pushed to GitHub';
        const commitDate = latestCommit.commit?.author?.date || new Date().toISOString();

        if (shortSha && shortSha.toLowerCase() !== activeCommit.toLowerCase()) {
          return {
            version: CURRENT_APP_VERSION,
            name: `HabitSeen v${CURRENT_APP_VERSION} (${activeCommit})`,
            notes: `New code was recently pushed: "${commitMsg}". GitHub Actions is currently compiling the in-app live update bundle (~2 mins). Tap Check Updates in a moment to apply it instantly!`,
            hasUpdate: false,
            publishedAt: commitDate,
            isLiveUpdate: false,
          };
        }
      }
    } else if (!latestRelease) {
      // Neither GitHub Releases nor Commits succeeded — surface an error instead of falsely reporting up to date
      const commitErr =
        commitRes.status === 403 || commitRes.status === 429
          ? 'GitHub API rate limit reached. Please try again in a few minutes.'
          : `GitHub check failed (HTTP ${commitRes.status}).`;
      throw new Error(releaseCheckError || commitErr);
    }

    // 3. App is genuinely up to date
    return {
      version: CURRENT_APP_VERSION,
      name: `HabitSeen v${CURRENT_APP_VERSION} (${activeCommit})`,
      notes: 'Your app is fully synchronized with the latest GitHub code and releases.',
      hasUpdate: false,
      publishedAt: new Date().toISOString(),
      isLiveUpdate: false,
    };
  } catch (error) {
    console.error('Failed to check for updates:', error);
    throw error;
  }
}

async function cleanupStaleCapgoBundles(): Promise<void> {
  try {
    const cur = await CapacitorUpdater.current().catch(() => null);
    const currentId = cur?.bundle?.id;
    const listed = await CapacitorUpdater.list().catch(() => null);
    const bundles = Array.isArray(listed?.bundles) ? listed.bundles : [];
    for (const b of bundles) {
      if (!b?.id || b.id === 'builtin' || b.id === currentId) continue;
      if (b.status === 'error' || b.status === 'downloading' || b.status === 'pending') {
        await CapacitorUpdater.delete({ id: b.id }).catch(() => {});
      }
    }
  } catch {
    // Non-fatal cleanup
  }
}

function extractCommitFromVersion(version: string): string {
  if (!version) return '';
  const clean = version.replace(/^v/i, '').trim();
  if (clean.includes('-')) {
    return clean.split('-').slice(1).join('-').trim();
  }
  return '';
}

/**
 * Downloads and stages a Live OTA Update bundle without installing an APK.
 * Uses DirectOtaPlugin (streaming HTTPS + integrity validation) when available in the APK,
 * falling back cleanly to hardened CapacitorUpdater on older APKs.
 */
export async function downloadLiveUpdate(
  bundleUrl: string,
  version: string,
  checksum?: string,
  onProgress?: (details: DownloadProgressDetails) => void
): Promise<{ success: boolean; bundleId?: string; error?: string }> {
  let downloadListener: any = null;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  try {
    // If running in browser (non-native), simulate progress for testing
    if (!Capacitor.isNativePlatform()) {
      for (let p = 10; p <= 100; p += 15) {
        onProgress?.({ percent: p, phase: p === 100 ? 'ready' : 'downloading' });
        await new Promise((r) => setTimeout(r, 150));
      }
      return { success: true };
    }

    if (!bundleUrl || !bundleUrl.toLowerCase().endsWith('.zip')) {
      return {
        success: false,
        error: 'Live update bundle (.zip) is not yet available in the latest release.',
      };
    }

    if (!checksum) {
      return {
        success: false,
        error: 'Update security checksum is missing. Please download the full APK package.',
      };
    }

    const commitSha = extractCommitFromVersion(version);

    // Preferred path: Native DirectOtaPlugin (zero WorkManager stalls, smooth byte progress, full asset validation)
    if (isDirectOtaAvailable()) {
      downloadListener = await DirectOta.addListener(
        'downloadProgress',
        (event: DirectOtaProgressEvent) => {
          onProgress?.({
            percent: Math.min(100, Math.max(0, Math.round(event.percent || 0))),
            phase: event.phase,
            downloadedBytes: event.downloadedBytes,
            totalBytes: event.totalBytes,
          });
        }
      );

      const staged = await DirectOta.downloadAndStage({
        url: bundleUrl,
        version: version || 'latest',
        checksum,
        commitSha,
      });

      onProgress?.({ percent: 100, phase: 'ready' });
      return { success: true, bundleId: staged.bundleId };
    }

    // Legacy APK fallback: harden Capgo download with stale bundle cleanup + 50s stall watchdog
    await cleanupStaleCapgoBundles();

    let rejectOnStall: ((err: Error) => void) | null = null;
    const stallPromise = new Promise<never>((_, reject) => {
      rejectOnStall = reject;
    });

    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        rejectOnStall?.(
          new Error('Download timed out waiting on network response. Please retry or install the updated APK.')
        );
      }, 55_000);
    };
    resetStallTimer();

    try {
      downloadListener = await CapacitorUpdater.addListener('download', (event: any) => {
        resetStallTimer();
        if (typeof event?.percent === 'number') {
          onProgress?.({
            percent: Math.min(100, Math.max(0, Math.round(event.percent))),
            phase: event.percent >= 71 ? 'extracting' : 'downloading',
          });
        }
      });
    } catch (e) {
      console.warn('Could not register download listener:', e);
    }

    const bundle = await Promise.race([
      CapacitorUpdater.download({
        url: bundleUrl,
        version: version || 'latest',
        checksum,
      }),
      stallPromise,
    ]);

    if (stallTimer) clearTimeout(stallTimer);

    await CapacitorUpdater.next({ id: bundle.id });

    onProgress?.({ percent: 100, phase: 'ready' });
    return { success: true, bundleId: bundle.id };
  } catch (err: any) {
    console.error('Failed to download live update bundle:', err);
    return { success: false, error: formatDownloadError(err?.message) };
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    if (downloadListener && typeof downloadListener.remove === 'function') {
      Promise.resolve(downloadListener.remove()).catch(() => {});
    }
  }
}

/**
 * Restarts the application to apply the downloaded Live Update.
 * Uses DirectOta.applyBundle for deterministic switching & clean relaunch when available,
 * and falls back to CapacitorUpdater.set({ id }) on older APKs.
 */
export async function restartApp(bundleId?: string | null): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    if ('serviceWorker' in navigator) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
      } catch {}
    }
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        // Keep cached motivational reels across code-only OTA updates so unchanged videos never re-download
        await Promise.all(
          keys
            .filter((k) => !k.startsWith('habitseen-reels-'))
            .map((k) => caches.delete(k).catch(() => false))
        );
      } catch {}
    }

    if (isDirectOtaAvailable()) {
      await DirectOta.applyBundle({ id: bundleId || '', restart: true });
      return;
    }

    if (bundleId) {
      await CapacitorUpdater.set({ id: bundleId });
    } else {
      await CapacitorUpdater.reload();
    }
  } else {
    window.location.reload();
  }
}

export async function downloadAndInstallApk(
  apkUrl: string | undefined,
  expectedVersionCode: number | undefined,
  onProgress?: (details: DownloadProgressDetails) => void
): Promise<DirectOtaApkDownloadResult> {
  if (!Capacitor.isNativePlatform()) {
    for (let p = 15; p <= 100; p += 20) {
      onProgress?.({ percent: p, downloadedMb: (p / 100) * 9.8, totalMb: 9.8, phase: p === 100 ? 'ready' : 'downloading' });
      await new Promise((r) => setTimeout(r, 120));
    }
    return {
      status: 'INSTALL_LAUNCHED',
      apkReady: true,
      archiveVersionCode: expectedVersionCode || 11,
      archiveVersionName: CURRENT_APP_VERSION,
    };
  }

  let listener: any = null;
  try {
    listener = await DirectOta.addListener('downloadProgress', (event: DirectOtaProgressEvent) => {
      onProgress?.({
        percent: Math.min(100, Math.max(0, Math.round(event.percent || 0))),
        phase: event.phase,
        downloadedBytes: event.downloadedBytes,
        totalBytes: event.totalBytes,
        downloadedMb: event.downloadedMb,
        totalMb: event.totalMb,
      });
    });

    return await DirectOta.downloadAndInstallApk({
      apkUrl:
        apkUrl ||
        `https://github.com/${GITHUB_REPO}/releases/latest/download/HabitSeen.apk`,
      expectedVersionCode: expectedVersionCode || 0,
    });
  } finally {
    if (listener && typeof listener.remove === 'function') {
      Promise.resolve(listener.remove()).catch(() => {});
    }
  }
}

export async function openApkInstallerPopup(): Promise<{
  status: string;
  canInstallPackages: boolean;
}> {
  if (!isDirectOtaAvailable()) {
    throw new Error('Native APK installer popup requires Android build.');
  }
  return await DirectOta.openApkInstallerPopup();
}

export async function acknowledgeJustUpdated(): Promise<void> {
  if (isDirectOtaAvailable()) {
    await DirectOta.acknowledgeJustUpdated().catch(() => {});
  }
}

export async function relaunchNativeApp(): Promise<void> {
  if (isDirectOtaAvailable()) {
    await DirectOta.relaunchApp();
    return;
  }
  window.location.reload();
}

