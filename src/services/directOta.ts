import { Capacitor, registerPlugin } from '@capacitor/core';

export interface DirectOtaProgressEvent {
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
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
}

export interface DirectOtaPlugin {
  getStatus(): Promise<DirectOtaStatus>;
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
}

export const DirectOta = registerPlugin<DirectOtaPlugin>('DirectOta');

export function isDirectOtaAvailable(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('DirectOta');
  } catch {
    return false;
  }
}
