import React from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { useUpdateStore } from '../../stores/useUpdateStore';
import {
  CURRENT_APP_VERSION,
  CURRENT_APP_VERSION_CODE,
  CURRENT_BUILD_COMMIT,
  parseReleaseNotes,
} from '../../services/updateService';
import {
  AlertTriangle,
  ArrowDownCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Smartphone,
} from 'lucide-react';

/** Dedicated native Android APK + Live OTA Update dialog covering all lifecycle states. */
export const OtaUpdateModal: React.FC = () => {
  const {
    dialogState,
    updateInfo,
    updateError,
    downloadProgress,
    downloadStageText,
    downloadedMb,
    totalMb,
    verifiedApkInfo,
    justUpdatedMeta,
    lastCheckedAt,
    diagnostics,
    isRestarting,
    closeUpdateDialog,
    checkUpdates,
    startApkDownloadAndInstall,
    reopenApkInstallerPopup,
    startLiveDownload,
    cancelDownload,
    relaunchNow,
    dismissJustUpdated,
  } = useUpdateStore();

  const isOpen = dialogState !== 'hidden';
  if (!isOpen) return null;

  const installedCode =
    diagnostics?.installedVersionCode || updateInfo?.installedVersionCode || CURRENT_APP_VERSION_CODE;
  const installedName = diagnostics?.installedVersionName || CURRENT_APP_VERSION;
  const parsed = updateInfo
    ? parseReleaseNotes(updateInfo.notes, updateInfo.version)
    : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={closeUpdateDialog}
      title={
        dialogState === 'just-updated'
          ? 'Updated & Restarted!'
          : dialogState === 'needs-permission'
          ? 'Install Permission Required'
          : dialogState === 'ready-to-install'
          ? 'APK Ready to Install'
          : 'HabitSeen App Updater'
      }
      subtitle="Cache-bypassed GitHub Releases & Verified Android Installer"
      maxWidth="sm"
    >
      <div className="space-y-4 pt-1">
        {/* CHECKING */}
        {dialogState === 'checking' && (
          <div className="py-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <RefreshCw size={22} className="animate-spin" />
            </div>
            <div>
              <h4 className="font-display font-bold text-base text-ink">
                Checking GitHub Live...
              </h4>
              <p className="text-xs text-mute mt-1">
                Querying GitHub Contents API, Releases &amp; CDN mirrors with cache bypass
              </p>
            </div>
          </div>
        )}

        {/* JUST UPDATED CELEBRATION */}
        {dialogState === 'just-updated' && justUpdatedMeta && (
          <div className="text-center py-3 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
              <Sparkles size={28} />
            </div>
            <div className="space-y-1">
              <h4 className="font-display font-extrabold text-lg text-ink">
                HabitSeen Successfully Updated! 🎉
              </h4>
              <p className="text-xs text-charcoal leading-relaxed">
                Updated cleanly to <span className="font-mono font-bold">v{justUpdatedMeta.versionName}</span>{' '}
                (Build <span className="font-mono font-bold">#{justUpdatedMeta.toCode}</span>). Your habits, streaks, and login state are preserved.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => void dismissJustUpdated()}
              className="w-full font-bold justify-center"
            >
              Continue to HabitSeen
            </Button>
          </div>
        )}

        {/* UP TO DATE */}
        {dialogState === 'up-to-date' && (
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1">
                <h4 className="font-display font-bold text-sm text-emerald-950">
                  You&apos;re on the Latest Build
                </h4>
                <div className="text-xs text-emerald-900 space-y-0.5 font-mono">
                  <p>
                    Installed: v{installedName} (Build #{installedCode}) • {CURRENT_BUILD_COMMIT}
                  </p>
                  {updateInfo && (
                    <p>
                      Server: v{updateInfo.version}
                      {updateInfo.versionCode ? ` (Build #${updateInfo.versionCode})` : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-mute px-1">
              <span>Source: {updateInfo?.sourceLabel || 'GitHub'}</span>
              <span>Checked: {lastCheckedAt || 'Just now'}</span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void checkUpdates(true)}
                className="flex-1 gap-1.5 font-bold justify-center"
              >
                <RefreshCw size={14} /> Fetch Live
              </Button>
              {updateInfo?.apkDownloadUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void startApkDownloadAndInstall()}
                  className="gap-1.5 font-bold"
                  title="Force re-download & re-open APK installer"
                >
                  <Download size={14} /> Reinstall APK
                </Button>
              )}
            </div>
          </div>
        )}

        {/* UPDATE AVAILABLE */}
        {dialogState === 'update-available' && updateInfo && (
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm text-emerald-950">
                  <Sparkles size={15} className="text-emerald-600 shrink-0" />
                  New Update Available
                </span>
                <span className="text-[10px] font-mono font-bold text-emerald-800 bg-white px-2 py-0.5 rounded-full border border-emerald-200">
                  {updateInfo.versionCode ? `Build #${updateInfo.versionCode}` : updateInfo.version}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                <div className="p-2 rounded-xl bg-white/80 border border-emerald-200/70">
                  <span className="block text-[9px] uppercase text-stone font-sans font-bold">
                    Installed
                  </span>
                  <span className="font-bold text-ink">
                    v{installedName} (#{installedCode})
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-white border border-emerald-300">
                  <span className="block text-[9px] uppercase text-emerald-700 font-sans font-bold">
                    Server ({updateInfo.sourceLabel || 'GitHub'})
                  </span>
                  <span className="font-bold text-emerald-900">
                    v{updateInfo.version}
                  </span>
                </div>
              </div>

              {parsed && (
                <div className="p-2.5 rounded-xl bg-white/95 border border-emerald-200/80 text-xs text-zinc-700 leading-relaxed">
                  {parsed.message}
                </div>
              )}
            </div>

            {updateError && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                <span>{updateError}</span>
              </div>
            )}

            <div className="space-y-2">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => void startApkDownloadAndInstall()}
                className="w-full gap-2 font-bold justify-center shadow-sm"
              >
                <Download size={16} />
                <span>Download &amp; Install APK</span>
              </Button>

              {diagnostics?.hasCachedApk && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void reopenApkInstallerPopup()}
                  className="w-full gap-1.5 text-xs font-bold justify-center"
                >
                  <Smartphone size={14} /> Open Downloaded APK Install Popup
                </Button>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void checkUpdates(true)}
                  className="text-[11px] font-bold text-charcoal hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={11} /> Re-fetch
                </button>
                {updateInfo.bundleUrl && (
                  <button
                    type="button"
                    onClick={() => void startLiveDownload()}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Or Fast Web Patch (~3 MB)
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* DOWNLOADING */}
        {dialogState === 'downloading' && (
          <div className="p-4 rounded-2xl bg-gradient-to-br from-primary/5 via-primary/10 to-transparent border border-primary/20 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-bold text-primary min-w-0 truncate">
                <ArrowDownCircle size={16} className="animate-bounce shrink-0" />
                <span className="truncate">{downloadStageText || 'Downloading APK...'}</span>
              </span>
              <span className="font-mono font-black text-primary shrink-0">
                {downloadProgress}%
              </span>
            </div>

            <div className="w-full bg-surface-bone rounded-full h-2.5 overflow-hidden p-0.5 border border-hairline">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary via-rose-500 to-amber-400 transition-all duration-200"
                style={{ width: `${Math.max(4, downloadProgress)}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] text-mute">
              <span>
                {totalMb > 0
                  ? `${downloadedMb.toFixed(2)} MB / ${totalMb.toFixed(2)} MB · Verifying APK package`
                  : 'Verifying package archive before opening installer'}
              </span>
              <button
                type="button"
                onClick={() => void cancelDownload()}
                className="text-rose-600 font-bold hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* NEEDS INSTALL UNKNOWN APPS PERMISSION */}
        {dialogState === 'needs-permission' && (
          <div className="space-y-3.5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <ShieldCheck size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="font-display font-bold text-base text-ink">
                Enable &quot;Allow from this source&quot;
              </h4>
              <p className="text-xs text-charcoal leading-relaxed">
                Android Settings opened for HabitSeen. Toggle <strong>Allow from this source</strong> ON and press Back — the verified APK install popup will launch automatically without re-downloading!
              </p>
            </div>
            <div className="space-y-2 pt-1">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => void reopenApkInstallerPopup()}
                className="w-full gap-2 font-bold justify-center"
              >
                <ExternalLink size={15} /> Open Install Popup / Settings
              </Button>
            </div>
          </div>
        )}

        {/* READY TO INSTALL / RE-OPEN APK POPUP */}
        {dialogState === 'ready-to-install' && (
          <div className="space-y-3.5 text-center py-2">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <Smartphone size={24} />
            </div>
            <div className="space-y-1">
              <h4 className="font-display font-bold text-base text-ink">
                Verified APK Ready to Install
              </h4>
              <p className="text-xs text-charcoal leading-relaxed">
                {verifiedApkInfo
                  ? `Verified v${verifiedApkInfo.versionName} (Build #${verifiedApkInfo.versionCode}). Tap below anytime to open Android's system "Install / Update" popup.`
                  : 'Verified APK downloaded. Confirm Android’s package installer popup to finish updating.'}
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => void reopenApkInstallerPopup()}
                className="w-full gap-2 font-bold justify-center"
              >
                <Download size={16} /> Open APK Installer Popup Again
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void relaunchNow()}
                disabled={isRestarting}
                className="w-full gap-2 font-bold justify-center"
              >
                <RotateCcw size={14} className={isRestarting ? 'animate-spin' : ''} />
                <span>{isRestarting ? 'Restarting...' : 'Restart App Now'}</span>
              </Button>
            </div>
          </div>
        )}

        {/* ERROR */}
        {dialogState === 'error' && (
          <div className="space-y-3.5">
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2.5">
              <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <strong className="block font-bold">Update Check / Download Failed</strong>
                <span>{updateError || 'Unable to verify remote APK.'}</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  updateInfo?.apkDownloadUrl
                    ? void startApkDownloadAndInstall()
                    : void checkUpdates(true)
                }
                className="flex-1 gap-1.5 font-bold justify-center"
              >
                <RefreshCw size={14} /> Retry
              </Button>
              {updateInfo?.apkDownloadUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(updateInfo.apkDownloadUrl, '_system')}
                  className="gap-1.5 font-bold"
                >
                  <ExternalLink size={14} /> Browser
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
