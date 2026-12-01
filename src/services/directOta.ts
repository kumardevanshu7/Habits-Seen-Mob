import { Capacitor, registerPlugin } from '@capacitor/core';

export interface DirectOtaProgressEvent {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadedMb?: number;
  totalMb?: number;
  phase: string;
}

export interface DirectOtaStatus {
  available: boolean;
  activeBundleId: string;
  activeVersion: string;
  activeCommit: string;
  pendingBundleId: string;
  pendingVersion: string;
  pendingCommit: string;
  capServerPath: string;
  activeDirExists: boolean;
  nativeVersionCode: number;
  nativeVersionName: string;
  installedCommit?: string;
  justUpdated?: boolean;
  justUpdatedFromCode?: number;
  hasCachedApk?: boolean;
  cachedApkVersionCode?: number;
  cachedApkVersionName?: string;
  canRequestPackageInstalls?: boolean;
}

export interface DirectOtaApkCheckResult {
  updateAvailable: boolean;
  installedVersionCode: number;
  installedVersionName: string;
  installedCommit: string;
  fetchedVersionCode: number;
  fetchedVersionName: string;
  fetchedCommit: string;
  apkUrl: string;
  bundleUrl?: string;
  bundleChecksum?: string;
  bundleSizeBytes?: number;
  notes: string;
  updatedAt: string;
  sourceLabel: string;
  checkedAtFormatted: string;
}

export interface DirectOtaApkDownloadResult {
  status: 'INSTALL_LAUNCHED' | 'NEEDS_PERMISSION' | 'MISSING_APK' | 'FAILED';
  apkReady: boolean;
  archiveVersionCode: number;
  archiveVersionName: string;
  mirrorUsed?: string;
  canInstallPackages?: boolean;
}

export interface DirectOtaPlugin {
  getStatus(): Promise<DirectOtaStatus>;
  checkApkUpdate(options?: { runningCommit?: string }): Promise<DirectOtaApkCheckResult>;
  downloadAndInstallApk(options: {
    apkUrl?: string;
    expectedVersionCode?: number;
  }): Promise<DirectOtaApkDownloadResult>;
  openApkInstallerPopup(): Promise<{ status: string; canInstallPackages: boolean }>;
  acknowledgeJustUpdated(): Promise<void>;
  relaunchApp(): Promise<void>;
  downloadAndStage(options: {
    url: string;
    version: string;
    checksum?: string;
    commitSha?: string;
  }): Promise<{
    bundleId: string;
    version: string;
    commitSha: string;
    checksum: string;
  }>;
  applyBundle(options?: {
    id?: string;
    restart?: boolean;
  }): Promise<{
    applied: boolean;
    bundleId: string;
  }>;
  cancelDownload(): Promise<void>;
  resetToBuiltin(options?: { restart?: boolean }): Promise<void>;
  markBootHealthy(): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: DirectOtaProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'apkInstallerLaunched',
    listenerFunc: (event: { status: string; canInstallPackages: boolean }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export const DirectOta = registerPlugin<DirectOtaPlugin>('DirectOta');

export function isDirectOtaAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('DirectOta');
  } catch {
    return false;
  }
}
