package com.arigatolabs.habitsseen;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

@CapacitorPlugin(name = "DirectOta")
public class DirectOtaPlugin extends Plugin {

    private static final String TAG = "HabitSeenDirectOta";
    private static final String OTA_PREFS_NAME = "habitseen_ota_prefs";
    private static final String KEY_NATIVE_VERSION_CODE = "native_version_code";
    private static final String KEY_NATIVE_VERSION_NAME = "native_version_name";
    private static final String KEY_NATIVE_LAST_UPDATE_TIME = "native_last_update_time";
    private static final String KEY_ACTIVE_BUNDLE_ID = "active_bundle_id";
    private static final String KEY_ACTIVE_VERSION = "active_version";
    private static final String KEY_ACTIVE_COMMIT = "active_commit";
    private static final String KEY_ACTIVE_CHECKSUM = "active_checksum";
    private static final String KEY_ACTIVE_VERIFIED = "active_verified";
    private static final String KEY_ACTIVE_BOOT_ATTEMPTS = "active_boot_attempts";
    private static final String KEY_PENDING_BUNDLE_ID = "pending_bundle_id";
    private static final String KEY_PENDING_VERSION = "pending_version";
    private static final String KEY_PENDING_COMMIT = "pending_commit";
    private static final String KEY_PENDING_CHECKSUM = "pending_checksum";
    private static final String KEY_LAST_LAUNCHED_VERSION_CODE = "last_launched_version_code";
    private static final String KEY_JUST_UPDATED_FROM_CODE = "just_updated_from_code";
    private static final String KEY_PENDING_INSTALL_APK_PATH = "pending_install_apk_path";
    private static final String KEY_PENDING_INSTALL_VERSION_CODE = "pending_install_version_code";
    private static final String KEY_PENDING_INSTALL_VERSION_NAME = "pending_install_version_name";
    private static final String KEY_AWAITING_PERMISSION_RESUME = "awaiting_permission_resume";

    // Capgo-compatible keys in WebView.WEBVIEW_PREFS_NAME ("CapWebViewSettings")
    private static final String CAPGO_INFO_SUFFIX = "_info";
    private static final String CAPGO_FALLBACK_VERSION = "pastVersion";
    private static final String CAPGO_NEXT_VERSION = "nextVersion";
    private static final String CAPGO_LATEST_NATIVE_CODE = "LatestNativeBuildVersion";
    private static final String CAPGO_VERSIONS_DIR = "versions";

    private static final String DIRECT_STAGING_DIR = "direct_ota_staging";
    private static final String DIRECT_PENDING_DIR = "direct_ota_pending";

    private static final Pattern ASSET_REF_PATTERN = Pattern.compile(
        "(?:src|href)=[\"']/?(assets/[^\"'?#]+)[\"']",
        Pattern.CASE_INSENSITIVE
    );

    private static final AtomicBoolean bootConfirmed = new AtomicBoolean(false);
    private static volatile WeakReference<DirectOtaPlugin> activePluginRef = new WeakReference<>(null);
    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean downloadCancelled = new AtomicBoolean(false);
    private final AtomicBoolean downloadRunning = new AtomicBoolean(false);

    @Override
    public void load() {
        super.load();
        activePluginRef = new WeakReference<>(this);
    }

    /**
     * Observes Activity ON_RESUME so when user enables "Install unknown apps" in Android Settings
     * and returns to the app, the verified APK installation dialog opens immediately without re-downloading.
     */
    public static void handleActivityResume(final Activity activity) {
        if (activity == null) return;
        try {
            final SharedPreferences otaPrefs = activity.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final boolean awaitingPerm = otaPrefs.getBoolean(KEY_AWAITING_PERMISSION_RESUME, false);
            if (!awaitingPerm) return;

            final String pendingPath = otaPrefs.getString(KEY_PENDING_INSTALL_APK_PATH, "");
            if (pendingPath == null || pendingPath.isEmpty()) {
                otaPrefs.edit().putBoolean(KEY_AWAITING_PERMISSION_RESUME, false).apply();
                return;
            }
            final File apkFile = new File(pendingPath);
            if (!apkFile.isFile()) {
                otaPrefs.edit().putBoolean(KEY_AWAITING_PERMISSION_RESUME, false).apply();
                return;
            }
            if (OtaUpdateManager.canInstallPackages(activity)) {
                otaPrefs.edit().putBoolean(KEY_AWAITING_PERMISSION_RESUME, false).commit();
                final OtaUpdateManager.InstallTriggerStatus status = OtaUpdateManager.launchInstallOrPermission(activity, apkFile);
                final DirectOtaPlugin instance = activePluginRef.get();
                if (instance != null) {
                    final JSObject payload = new JSObject();
                    payload.put("status", status.name());
                    payload.put("canInstallPackages", true);
                    instance.notifyListeners("apkInstallerLaunched", payload, false);
                }
            }
        } catch (final Throwable t) {
            Log.w(TAG, "handleActivityResume warning: " + t.getMessage());
        }
    }

    /**
     * Synchronously promotes any pending OTA bundle and syncs Capacitor/Capgo state BEFORE BridgeActivity
     * creates the WebView or loads CapacitorUpdaterPlugin. Ensures zero Capgo rollback & reliable cold restarts.
     */
    public static void prepareActiveBundleOnLaunch(final Context context) {
        if (context == null) return;
        bootConfirmed.set(false);
        try {
            final SharedPreferences otaPrefs = context.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final SharedPreferences capWebPrefs = context.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
            final NativeVersionInfo nativeVer = readNativeVersion(context);

            final long storedCode = otaPrefs.getLong(KEY_NATIVE_VERSION_CODE, -1L);
            final String storedName = otaPrefs.getString(KEY_NATIVE_VERSION_NAME, "");
            final long storedUpdateTime = otaPrefs.getLong(KEY_NATIVE_LAST_UPDATE_TIME, -1L);
            final long prevLaunchedCode = otaPrefs.getLong(KEY_LAST_LAUNCHED_VERSION_CODE, -1L);

            // Fresh install or upgraded/reinstalled APK binary: wipe any stale OTA state so the new APK builtin runs cleanly
            if (storedCode != nativeVer.code || !nativeVer.name.equals(storedName) || storedUpdateTime != nativeVer.lastUpdateTime) {
                Log.i(TAG, "Native binary changed (" + storedCode + " -> " + nativeVer.code + "); resetting OTA state.");
                clearAllOtaStateAndFiles(context, otaPrefs, capWebPrefs, nativeVer);
                final SharedPreferences.Editor ed = otaPrefs.edit();
                if (prevLaunchedCode > 0 && nativeVer.code > prevLaunchedCode) {
                    ed.putLong(KEY_JUST_UPDATED_FROM_CODE, prevLaunchedCode);
                }
                ed.putLong(KEY_LAST_LAUNCHED_VERSION_CODE, nativeVer.code);
                ed.commit();
                deleteRecursively(new File(context.getCacheDir(), "ota"));
                return;
            }

            if (prevLaunchedCode <= 0) {
                otaPrefs.edit().putLong(KEY_LAST_LAUNCHED_VERSION_CODE, nativeVer.code).commit();
            } else if (nativeVer.code > prevLaunchedCode) {
                otaPrefs
                    .edit()
                    .putLong(KEY_JUST_UPDATED_FROM_CODE, prevLaunchedCode)
                    .putLong(KEY_LAST_LAUNCHED_VERSION_CODE, nativeVer.code)
                    .commit();
            }

            final File filesDir = context.getFilesDir();

            // Promote any staged pending bundle requested for next restart
            final String pendingId = otaPrefs.getString(KEY_PENDING_BUNDLE_ID, "");
            if (pendingId != null && !pendingId.isEmpty()) {
                final File pendingDir = new File(new File(filesDir, DIRECT_PENDING_DIR), pendingId);
                final File targetVersionDir = new File(new File(filesDir, CAPGO_VERSIONS_DIR), pendingId);
                if (validateBundleDirectory(pendingDir)) {
                    if (moveOrReplaceDirectory(pendingDir, targetVersionDir) && validateBundleDirectory(targetVersionDir)) {
                        final String pVer = otaPrefs.getString(KEY_PENDING_VERSION, "");
                        final String pCommit = otaPrefs.getString(KEY_PENDING_COMMIT, "");
                        final String pSum = otaPrefs.getString(KEY_PENDING_CHECKSUM, "");
                        otaPrefs
                            .edit()
                            .putString(KEY_ACTIVE_BUNDLE_ID, pendingId)
                            .putString(KEY_ACTIVE_VERSION, pVer)
                            .putString(KEY_ACTIVE_COMMIT, pCommit)
                            .putString(KEY_ACTIVE_CHECKSUM, pSum)
                            .putBoolean(KEY_ACTIVE_VERIFIED, false)
                            .putInt(KEY_ACTIVE_BOOT_ATTEMPTS, 0)
                            .remove(KEY_PENDING_BUNDLE_ID)
                            .remove(KEY_PENDING_VERSION)
                            .remove(KEY_PENDING_COMMIT)
                            .remove(KEY_PENDING_CHECKSUM)
                            .commit();
                        Log.i(TAG, "Promoted pending OTA bundle on startup: " + pendingId + " (" + pVer + ")");
                    }
                } else {
                    Log.w(TAG, "Pending OTA bundle invalid on startup, discarding: " + pendingId);
                    deleteRecursively(pendingDir);
                    clearPendingKeys(otaPrefs);
                }
            }

            // Ensure active bundle path and Capgo bundle metadata match and rollback broken unverified bundles automatically
            final String activeId = otaPrefs.getString(KEY_ACTIVE_BUNDLE_ID, "");
            if (activeId != null && !activeId.isEmpty()) {
                final boolean verified = otaPrefs.getBoolean(KEY_ACTIVE_VERIFIED, false);
                final int bootAttempts = otaPrefs.getInt(KEY_ACTIVE_BOOT_ATTEMPTS, 0);
                final File activeDir = new File(new File(filesDir, CAPGO_VERSIONS_DIR), activeId);

                if (!verified && bootAttempts >= 2) {
                    Log.w(TAG, "OTA bundle failed repeated unverified boots (" + activeId + "); rolling back to builtin.");
                    deleteRecursively(activeDir);
                    clearActiveKeys(otaPrefs);
                    resetCapgoToBuiltin(capWebPrefs);
                    return;
                }

                if (validateBundleDirectory(activeDir)) {
                    if (!verified) {
                        otaPrefs.edit().putInt(KEY_ACTIVE_BOOT_ATTEMPTS, bootAttempts + 1).commit();
                    }
                    final String activeVer = otaPrefs.getString(KEY_ACTIVE_VERSION, "1.0.0");
                    final String activeSum = otaPrefs.getString(KEY_ACTIVE_CHECKSUM, "");
                    writeCapgoSuccessPrefs(capWebPrefs, activeId, activeVer, activeSum, activeDir.getAbsolutePath(), nativeVer.code);
                    cleanupOldBundlesExcept(new File(filesDir, CAPGO_VERSIONS_DIR), activeId);
                    Log.i(TAG, "Active DirectOta bundle ready for Bridge: " + activeDir.getAbsolutePath());
                } else {
                    Log.w(TAG, "Active OTA bundle missing/corrupt on disk, falling back to builtin: " + activeId);
                    clearActiveKeys(otaPrefs);
                    resetCapgoToBuiltin(capWebPrefs);
                }
            }
        } catch (final Throwable t) {
            Log.e(TAG, "prepareActiveBundleOnLaunch failed cleanly, keeping safe state", t);
        }
    }

    /**
     * If an unverified OTA bundle fails to mount React (#root remains empty) within 8 seconds,
     * automatically rolls back to the built-in APK bundle and restarts MainActivity cleanly.
     */
    public static void armBootWatchdogIfNeeded(final BridgeActivity activity) {
        if (activity == null) return;
        try {
            final SharedPreferences otaPrefs = activity.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final String activeId = otaPrefs.getString(KEY_ACTIVE_BUNDLE_ID, "");
            final boolean verified = otaPrefs.getBoolean(KEY_ACTIVE_VERIFIED, false);
            if (activeId == null || activeId.isEmpty() || verified) {
                return;
            }

            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                try {
                    if (bootConfirmed.get() || activity.isFinishing() || activity.isDestroyed()) {
                        return;
                    }
                    if (activity.getBridge() == null || activity.getBridge().getWebView() == null) {
                        return;
                    }
                    activity.getBridge().getWebView().evaluateJavascript(
                        "(function(){var r=document.getElementById('root');return r&&r.children.length>0?'1':'0';})()",
                        (result) -> {
                            if (bootConfirmed.get()) return;
                            if ("\"1\"".equals(result) || "1".equals(result)) {
                                bootConfirmed.set(true);
                                otaPrefs.edit().putBoolean(KEY_ACTIVE_VERIFIED, true).putInt(KEY_ACTIVE_BOOT_ATTEMPTS, 0).commit();
                                return;
                            }
                            Log.e(TAG, "OTA boot watchdog detected blank/white screen for bundle " + activeId + "; rolling back to builtin.");
                            final SharedPreferences capWebPrefs = activity.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
                            clearActiveKeys(otaPrefs);
                            resetCapgoToBuiltin(capWebPrefs);
                            cleanupDirectoryContents(new File(activity.getFilesDir(), CAPGO_VERSIONS_DIR));
                            try {
                                activity.getBridge().getWebView().clearCache(false);
                            } catch (final Exception ignored) {}
                            relaunchMainActivity(activity);
                        }
                    );
                } catch (final Throwable ignored) {}
            }, 8000L);
        } catch (final Throwable ignored) {}
    }

    @PluginMethod
    public void getStatus(final PluginCall call) {
        try {
            final Context ctx = getContext();
            final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final SharedPreferences capWebPrefs = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
            final NativeVersionInfo nativeVer = readNativeVersion(ctx);

            final String activeId = otaPrefs.getString(KEY_ACTIVE_BUNDLE_ID, "");
            final String pendingId = otaPrefs.getString(KEY_PENDING_BUNDLE_ID, "");
            final String activePath = activeId != null && !activeId.isEmpty()
                ? new File(new File(ctx.getFilesDir(), CAPGO_VERSIONS_DIR), activeId).getAbsolutePath()
                : "";
            final boolean activeExists = !activePath.isEmpty() && validateBundleDirectory(new File(activePath));

            final JSObject res = new JSObject();
            final String pendingApkPath = otaPrefs.getString(KEY_PENDING_INSTALL_APK_PATH, "");
            final File cachedApk = !pendingApkPath.isEmpty() ? new File(pendingApkPath) : OtaUpdateManager.getCachedApkFile(ctx);
            final boolean hasCachedApk = cachedApk.isFile() && cachedApk.length() >= 1_000_000L;
            final long justUpdatedFrom = otaPrefs.getLong(KEY_JUST_UPDATED_FROM_CODE, -1L);

            res.put("available", true);
            res.put("activeBundleId", activeId);
            res.put("activeVersion", otaPrefs.getString(KEY_ACTIVE_VERSION, ""));
            res.put("activeCommit", otaPrefs.getString(KEY_ACTIVE_COMMIT, ""));
            res.put("pendingBundleId", pendingId);
            res.put("pendingVersion", otaPrefs.getString(KEY_PENDING_VERSION, ""));
            res.put("pendingCommit", otaPrefs.getString(KEY_PENDING_COMMIT, ""));
            res.put("capServerPath", capWebPrefs.getString(WebView.CAP_SERVER_PATH, ""));
            res.put("activeDirExists", activeExists);
            res.put("nativeVersionCode", nativeVer.code);
            res.put("nativeVersionName", nativeVer.name);
            res.put("installedCommit", BuildConfig.GIT_COMMIT_SHA);
            res.put("justUpdated", justUpdatedFrom > 0 && nativeVer.code > justUpdatedFrom);
            res.put("justUpdatedFromCode", justUpdatedFrom);
            res.put("hasCachedApk", hasCachedApk);
            res.put("cachedApkVersionCode", otaPrefs.getLong(KEY_PENDING_INSTALL_VERSION_CODE, -1L));
            res.put("cachedApkVersionName", otaPrefs.getString(KEY_PENDING_INSTALL_VERSION_NAME, ""));
            res.put("canRequestPackageInstalls", OtaUpdateManager.canInstallPackages(ctx));
            call.resolve(res);
        } catch (final Exception e) {
            call.reject("Failed to read DirectOta status: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void cancelDownload(final PluginCall call) {
        downloadCancelled.set(true);
        call.resolve();
    }

    @PluginMethod
    public void acknowledgeJustUpdated(final PluginCall call) {
        try {
            final Context ctx = getContext();
            final NativeVersionInfo nativeVer = readNativeVersion(ctx);
            final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            otaPrefs
                .edit()
                .remove(KEY_JUST_UPDATED_FROM_CODE)
                .putLong(KEY_LAST_LAUNCHED_VERSION_CODE, nativeVer.code)
                .commit();
            call.resolve();
        } catch (final Exception e) {
            call.reject("acknowledgeJustUpdated failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void checkApkUpdate(final PluginCall call) {
        final String runningCommit = call.getString("runningCommit", BuildConfig.GIT_COMMIT_SHA);
        downloadExecutor.execute(() -> {
            try {
                final Context ctx = getContext();
                final NativeVersionInfo nativeVer = readNativeVersion(ctx);
                final OtaUpdateManager.CheckOutcome outcome = OtaUpdateManager.checkForUpdate(
                    ctx,
                    nativeVer.code,
                    nativeVer.name,
                    runningCommit
                );
                if (!outcome.error.isEmpty() && outcome.fetchedVersionCode <= 0 && outcome.apkUrl.isEmpty()) {
                    call.reject(outcome.error);
                    return;
                }
                final JSObject res = new JSObject();
                res.put("updateAvailable", outcome.updateAvailable);
                res.put("installedVersionCode", outcome.installedVersionCode);
                res.put("installedVersionName", outcome.installedVersionName);
                res.put("installedCommit", outcome.installedCommit);
                res.put("fetchedVersionCode", outcome.fetchedVersionCode);
                res.put("fetchedVersionName", outcome.fetchedVersionName);
                res.put("fetchedCommit", outcome.fetchedCommit);
                res.put("apkUrl", outcome.apkUrl);
                res.put("bundleUrl", outcome.bundleUrl);
                res.put("bundleChecksum", outcome.bundleChecksum);
                res.put("bundleSizeBytes", outcome.bundleSizeBytes);
                res.put("notes", outcome.notes);
                res.put("updatedAt", outcome.updatedAt);
                res.put("sourceLabel", outcome.sourceLabel);
                res.put("checkedAtFormatted", outcome.checkedAtFormatted);
                call.resolve(res);
            } catch (final Exception e) {
                call.reject("checkApkUpdate failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void downloadAndInstallApk(final PluginCall call) {
        final String apkUrl = call.getString("apkUrl", "").trim();
        final long expectedVersionCode = call.getInt("expectedVersionCode", 0);

        if (downloadRunning.get()) {
            downloadCancelled.set(true);
        }
        downloadCancelled.set(false);

        downloadExecutor.execute(() -> {
            downloadRunning.set(true);
            try {
                final Context ctx = getContext();
                final OtaUpdateManager.VerifiedApkResult res = OtaUpdateManager.downloadUpdateApk(
                    ctx,
                    apkUrl,
                    expectedVersionCode,
                    downloadCancelled,
                    (percent, downloadedBytes, totalBytes, downloadedMb, totalMb, phase) ->
                        emitProgress(percent, downloadedBytes, totalBytes, downloadedMb, totalMb, phase)
                );

                final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
                otaPrefs
                    .edit()
                    .putString(KEY_PENDING_INSTALL_APK_PATH, res.apkFile.getAbsolutePath())
                    .putLong(KEY_PENDING_INSTALL_VERSION_CODE, res.archiveVersionCode)
                    .putString(KEY_PENDING_INSTALL_VERSION_NAME, res.archiveVersionName)
                    .commit();

                final Activity activity = getActivity();
                if (activity == null || activity.isFinishing()) {
                    final JSObject out = new JSObject();
                    out.put("status", "FAILED");
                    out.put("apkReady", true);
                    out.put("archiveVersionCode", res.archiveVersionCode);
                    out.put("archiveVersionName", res.archiveVersionName);
                    call.resolve(out);
                    return;
                }

                activity.runOnUiThread(() -> {
                    final OtaUpdateManager.InstallTriggerStatus status =
                        OtaUpdateManager.launchInstallOrPermission(activity, res.apkFile);
                    otaPrefs
                        .edit()
                        .putBoolean(
                            KEY_AWAITING_PERMISSION_RESUME,
                            status == OtaUpdateManager.InstallTriggerStatus.NEEDS_PERMISSION
                        )
                        .commit();

                    final JSObject out = new JSObject();
                    out.put("status", status.name());
                    out.put("apkReady", true);
                    out.put("archiveVersionCode", res.archiveVersionCode);
                    out.put("archiveVersionName", res.archiveVersionName);
                    out.put("mirrorUsed", res.mirrorUsed);
                    out.put("canInstallPackages", OtaUpdateManager.canInstallPackages(activity));
                    call.resolve(out);
                });
            } catch (final Exception e) {
                Log.e(TAG, "downloadAndInstallApk failed: " + e.getMessage(), e);
                call.reject(e.getMessage() != null ? e.getMessage() : "APK download failed", e);
            } finally {
                downloadRunning.set(false);
            }
        });
    }

    @PluginMethod
    public void openApkInstallerPopup(final PluginCall call) {
        try {
            final Context ctx = getContext();
            final Activity activity = getActivity();
            if (activity == null || activity.isFinishing()) {
                call.reject("Activity unavailable");
                return;
            }
            final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final String path = otaPrefs.getString(KEY_PENDING_INSTALL_APK_PATH, "");
            final File apkFile = !path.isEmpty() ? new File(path) : OtaUpdateManager.getCachedApkFile(ctx);
            if (!apkFile.isFile() || apkFile.length() < 1_000_000L) {
                call.reject("No verified APK file cached on device. Please download again.");
                return;
            }

            activity.runOnUiThread(() -> {
                final OtaUpdateManager.InstallTriggerStatus status =
                    OtaUpdateManager.launchInstallOrPermission(activity, apkFile);
                otaPrefs
                    .edit()
                    .putBoolean(
                        KEY_AWAITING_PERMISSION_RESUME,
                        status == OtaUpdateManager.InstallTriggerStatus.NEEDS_PERMISSION
                    )
                    .commit();
                final JSObject out = new JSObject();
                out.put("status", status.name());
                out.put("canInstallPackages", OtaUpdateManager.canInstallPackages(activity));
                call.resolve(out);
            });
        } catch (final Exception e) {
            call.reject("Failed to open APK installer: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void relaunchApp(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity != null && !activity.isFinishing()) {
            call.resolve();
            new Handler(Looper.getMainLooper()).postDelayed(() -> relaunchMainActivity(activity), 60L);
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void downloadAndStage(final PluginCall call) {
        final String url = call.getString("url", "").trim();
        final String version = call.getString("version", "latest").trim();
        final String expectedChecksum = call.getString("checksum", "").trim().toLowerCase(Locale.ROOT);
        final String commitSha = call.getString("commitSha", "").trim().toLowerCase(Locale.ROOT);

        if (url.isEmpty() || !url.startsWith("https://")) {
            call.reject("Invalid HTTPS update bundle URL.");
            return;
        }
        if (downloadRunning.get()) {
            // Cancel prior download cleanly and wait briefly before starting the new one
            downloadCancelled.set(true);
        }

        downloadCancelled.set(false);
        downloadExecutor.execute(() -> {
            downloadRunning.set(true);
            final Context ctx = getContext();
            final String shortTag = !commitSha.isEmpty()
                ? commitSha.replaceAll("[^a-zA-Z0-9]", "")
                : String.valueOf(System.currentTimeMillis());
            final String bundleId = "hs_" + shortTag + "_" + System.currentTimeMillis();
            final File stagingRoot = new File(ctx.getFilesDir(), DIRECT_STAGING_DIR);
            final File zipFile = new File(stagingRoot, bundleId + ".zip");
            final File extractDir = new File(stagingRoot, bundleId + "_extract");
            final File pendingRoot = new File(ctx.getFilesDir(), DIRECT_PENDING_DIR);
            final File pendingDir = new File(pendingRoot, bundleId);

            try {
                cleanupDirectoryContents(stagingRoot);
                ensureDir(stagingRoot);
                ensureDir(pendingRoot);

                // Quick disk sanity check (~10 MB minimum for a 3 MB zip + extracted files)
                if (ctx.getFilesDir().getUsableSpace() < 10L * 1024L * 1024L) {
                    throw new IOException("insufficient_disk_space");
                }

                emitProgress(2, 0, 0, "connecting");

                final String calculatedSha256 = downloadZipWithRetries(url, zipFile, expectedChecksum);

                if (downloadCancelled.get()) {
                    throw new IOException("download_cancelled");
                }

                emitProgress(88, zipFile.length(), zipFile.length(), "verifying");
                if (!expectedChecksum.isEmpty() && !expectedChecksum.equalsIgnoreCase(calculatedSha256)) {
                    throw new IOException("checksum_mismatch: expected " + expectedChecksum + " got " + calculatedSha256);
                }

                emitProgress(92, zipFile.length(), zipFile.length(), "extracting");
                unzipSafe(zipFile, extractDir);
                normalizeExtractedRoot(extractDir);

                if (!validateBundleDirectory(extractDir)) {
                    throw new IOException("Downloaded bundle failed HTML/asset integrity validation.");
                }

                emitProgress(97, zipFile.length(), zipFile.length(), "staging");
                if (!moveOrReplaceDirectory(extractDir, pendingDir) || !validateBundleDirectory(pendingDir)) {
                    throw new IOException("Failed to stage verified OTA bundle on device.");
                }
                cleanupOldBundlesExcept(pendingRoot, bundleId);
                safeDeleteFile(zipFile);

                final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
                otaPrefs
                    .edit()
                    .putString(KEY_PENDING_BUNDLE_ID, bundleId)
                    .putString(KEY_PENDING_VERSION, version)
                    .putString(KEY_PENDING_COMMIT, commitSha)
                    .putString(KEY_PENDING_CHECKSUM, calculatedSha256)
                    .commit();

                emitProgress(100, zipFile.length(), zipFile.length(), "ready");

                final JSObject result = new JSObject();
                result.put("bundleId", bundleId);
                result.put("version", version);
                result.put("commitSha", commitSha);
                result.put("checksum", calculatedSha256);
                call.resolve(result);
            } catch (final Exception e) {
                safeDeleteFile(zipFile);
                deleteRecursively(extractDir);
                deleteRecursively(pendingDir);
                Log.e(TAG, "DirectOta downloadAndStage failed: " + e.getMessage(), e);
                call.reject(e.getMessage() != null ? e.getMessage() : "OTA download failed", e);
            } finally {
                downloadRunning.set(false);
            }
        });
    }

    @PluginMethod
    public void applyBundle(final PluginCall call) {
        try {
            final Context ctx = getContext();
            final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final SharedPreferences capWebPrefs = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
            final NativeVersionInfo nativeVer = readNativeVersion(ctx);

            String bundleId = call.getString("id", "").trim();
            if (bundleId.isEmpty()) {
                bundleId = otaPrefs.getString(KEY_PENDING_BUNDLE_ID, "");
            }
            if (bundleId == null || bundleId.isEmpty()) {
                call.reject("No staged OTA bundle found to apply.");
                return;
            }

            final File pendingDir = new File(new File(ctx.getFilesDir(), DIRECT_PENDING_DIR), bundleId);
            final File versionsRoot = new File(ctx.getFilesDir(), CAPGO_VERSIONS_DIR);
            final File targetDir = new File(versionsRoot, bundleId);

            if (pendingDir.exists()) {
                if (!validateBundleDirectory(pendingDir)) {
                    deleteRecursively(pendingDir);
                    clearPendingKeys(otaPrefs);
                    call.reject("Staged OTA bundle is incomplete. Please download again.");
                    return;
                }
                if (!moveOrReplaceDirectory(pendingDir, targetDir)) {
                    call.reject("Failed to activate OTA bundle directory.");
                    return;
                }
            }

            if (!validateBundleDirectory(targetDir)) {
                call.reject("OTA bundle directory missing or invalid: " + bundleId);
                return;
            }

            final String version = bundleId.equals(otaPrefs.getString(KEY_PENDING_BUNDLE_ID, ""))
                ? otaPrefs.getString(KEY_PENDING_VERSION, "1.0.0")
                : otaPrefs.getString(KEY_ACTIVE_VERSION, "1.0.0");
            final String commitSha = bundleId.equals(otaPrefs.getString(KEY_PENDING_BUNDLE_ID, ""))
                ? otaPrefs.getString(KEY_PENDING_COMMIT, "")
                : otaPrefs.getString(KEY_ACTIVE_COMMIT, "");
            final String checksum = bundleId.equals(otaPrefs.getString(KEY_PENDING_BUNDLE_ID, ""))
                ? otaPrefs.getString(KEY_PENDING_CHECKSUM, "")
                : otaPrefs.getString(KEY_ACTIVE_CHECKSUM, "");

            otaPrefs
                .edit()
                .putString(KEY_ACTIVE_BUNDLE_ID, bundleId)
                .putString(KEY_ACTIVE_VERSION, version)
                .putString(KEY_ACTIVE_COMMIT, commitSha)
                .putString(KEY_ACTIVE_CHECKSUM, checksum)
                .putBoolean(KEY_ACTIVE_VERIFIED, false)
                .putInt(KEY_ACTIVE_BOOT_ATTEMPTS, 0)
                .remove(KEY_PENDING_BUNDLE_ID)
                .remove(KEY_PENDING_VERSION)
                .remove(KEY_PENDING_COMMIT)
                .remove(KEY_PENDING_CHECKSUM)
                .commit();

            writeCapgoSuccessPrefs(capWebPrefs, bundleId, version, checksum, targetDir.getAbsolutePath(), nativeVer.code);
            cleanupOldBundlesExcept(versionsRoot, bundleId);
            cleanupDirectoryContents(new File(ctx.getFilesDir(), DIRECT_PENDING_DIR));

            final boolean restart = call.getBoolean("restart", true);
            final Activity activity = getActivity();

            if (activity != null && !activity.isFinishing()) {
                final String finalPath = targetDir.getAbsolutePath();
                activity.runOnUiThread(() -> {
                    try {
                        if (getBridge() != null && getBridge().getWebView() != null) {
                            getBridge().getWebView().clearCache(false);
                        }
                    } catch (final Exception ignored) {}

                    final JSObject out = new JSObject();
                    out.put("applied", true);
                    out.put("bundleId", bundleIdFallback(otaPrefs));
                    call.resolve(out);

                    if (restart) {
                        new Handler(Looper.getMainLooper()).postDelayed(() -> relaunchMainActivity(activity), 80L);
                    } else if (getBridge() != null) {
                        getBridge().setServerBasePath(finalPath);
                    }
                });
            } else {
                final JSObject out = new JSObject();
                out.put("applied", true);
                out.put("bundleId", bundleId);
                call.resolve(out);
            }
        } catch (final Exception e) {
            Log.e(TAG, "applyBundle failed: " + e.getMessage(), e);
            call.reject("Failed to apply OTA bundle: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void resetToBuiltin(final PluginCall call) {
        try {
            final Context ctx = getContext();
            final SharedPreferences otaPrefs = ctx.getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            final SharedPreferences capWebPrefs = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE);
            clearActiveKeys(otaPrefs);
            clearPendingKeys(otaPrefs);
            resetCapgoToBuiltin(capWebPrefs);
            cleanupDirectoryContents(new File(ctx.getFilesDir(), CAPGO_VERSIONS_DIR));
            cleanupDirectoryContents(new File(ctx.getFilesDir(), DIRECT_PENDING_DIR));
            cleanupDirectoryContents(new File(ctx.getFilesDir(), DIRECT_STAGING_DIR));

            final boolean restart = call.getBoolean("restart", true);
            final Activity activity = getActivity();
            if (activity != null && !activity.isFinishing()) {
                activity.runOnUiThread(() -> {
                    try {
                        if (getBridge() != null && getBridge().getWebView() != null) {
                            getBridge().getWebView().clearCache(false);
                        }
                    } catch (final Exception ignored) {}
                    call.resolve();
                    if (restart) {
                        new Handler(Looper.getMainLooper()).postDelayed(() -> relaunchMainActivity(activity), 80L);
                    }
                });
            } else {
                call.resolve();
            }
        } catch (final Exception e) {
            call.reject("Failed to reset to builtin: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void markBootHealthy(final PluginCall call) {
        bootConfirmed.set(true);
        try {
            final SharedPreferences otaPrefs = getContext().getSharedPreferences(OTA_PREFS_NAME, Context.MODE_PRIVATE);
            otaPrefs.edit().putBoolean(KEY_ACTIVE_VERIFIED, true).putInt(KEY_ACTIVE_BOOT_ATTEMPTS, 0).commit();
        } catch (final Exception ignored) {}
        call.resolve();
    }

    private String downloadZipWithRetries(final String urlStr, final File zipFile, final String expectedChecksum)
        throws Exception {
        IOException lastIo = null;
        for (int attempt = 1; attempt <= 3; attempt++) {
            if (downloadCancelled.get()) {
                throw new IOException("download_cancelled");
            }
            if (attempt > 1) {
                emitProgress(4, 0, 0, "retrying_" + attempt);
                Thread.sleep(1000L * attempt);
            }
            try {
                return downloadZipOnce(urlStr, zipFile);
            } catch (final IOException ioe) {
                lastIo = ioe;
                safeDeleteFile(zipFile);
                if ("download_cancelled".equals(ioe.getMessage()) || ioe.getMessage() != null && ioe.getMessage().startsWith("HTTP 404")) {
                    throw ioe;
                }
                Log.w(TAG, "Attempt " + attempt + " failed: " + ioe.getMessage());
            }
        }
        throw lastIo != null ? lastIo : new IOException("Download failed after retries");
    }

    private String downloadZipOnce(final String startUrl, final File zipFile) throws Exception {
        String currentUrl = startUrl;
        HttpURLConnection conn = null;

        try {
            // Follow up to 8 HTTPS redirects explicitly (handles GitHub -> release-assets Azure CDN)
            for (int hop = 0; hop < 8; hop++) {
                if (!currentUrl.startsWith("https://")) {
                    throw new IOException("Blocked non-HTTPS URL during OTA download");
                }
                final URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15_000);
                conn.setReadTimeout(25_000);
                conn.setUseCaches(false);
                conn.setRequestProperty("User-Agent", "HabitSeen-Android-OTA/1.0");
                conn.setRequestProperty("Accept", "application/octet-stream, application/zip, */*");
                conn.setRequestProperty("Accept-Encoding", "identity");
                conn.connect();

                final int code = conn.getResponseCode();
                if (code == HttpURLConnection.HTTP_MOVED_PERM ||
                    code == HttpURLConnection.HTTP_MOVED_TEMP ||
                    code == HttpURLConnection.HTTP_SEE_OTHER ||
                    code == 307 ||
                    code == 308) {
                    final String location = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (location == null || location.isEmpty()) {
                        throw new IOException("Redirect without Location header");
                    }
                    currentUrl = new URL(url, location).toString();
                    continue;
                }
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IOException("HTTP " + code + " downloading OTA bundle");
                }
                break;
            }

            if (conn == null) {
                throw new IOException("Too many redirects downloading OTA bundle");
            }

            final long totalBytes = conn.getContentLengthLong();
            final MessageDigest digest = MessageDigest.getInstance("SHA-256");
            final byte[] buffer = new byte[32 * 1024];
            long downloadedBytes = 0;
            long lastEmitAt = 0;
            int lastEmitPercent = -1;

            emitProgress(5, 0, Math.max(0, totalBytes), "downloading");

            try (
                final InputStream in = new BufferedInputStream(conn.getInputStream(), 32 * 1024);
                final FileOutputStream out = new FileOutputStream(zipFile)
            ) {
                int read;
                while ((read = in.read(buffer)) != -1) {
                    if (downloadCancelled.get()) {
                        throw new IOException("download_cancelled");
                    }
                    out.write(buffer, 0, read);
                    digest.update(buffer, 0, read);
                    downloadedBytes += read;

                    final long now = System.currentTimeMillis();
                    int pct = totalBytes > 0
                        ? (int) Math.min(85, Math.max(5, 5 + (downloadedBytes * 80L) / totalBytes))
                        : Math.min(85, (int) (5 + (downloadedBytes / (100_000L))));

                    if (pct != lastEmitPercent && (now - lastEmitAt >= 120L || pct == 85)) {
                        lastEmitPercent = pct;
                        lastEmitAt = now;
                        emitProgress(pct, downloadedBytes, Math.max(0, totalBytes), "downloading");
                    }
                }
                out.flush();
            }

            if (totalBytes > 0 && downloadedBytes != totalBytes) {
                throw new IOException("Incomplete download: got " + downloadedBytes + " of " + totalBytes + " bytes");
            }

            return toHex(digest.digest());
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private void emitProgress(final int percent, final long downloadedBytes, final long totalBytes, final String phase) {
        emitProgress(
            percent,
            downloadedBytes,
            totalBytes,
            downloadedBytes / (1024.0 * 1024.0),
            totalBytes > 0 ? totalBytes / (1024.0 * 1024.0) : 0.0,
            phase
        );
    }

    private void emitProgress(
        final int percent,
        final long downloadedBytes,
        final long totalBytes,
        final double downloadedMb,
        final double totalMb,
        final String phase
    ) {
        final JSObject payload = new JSObject();
        payload.put("percent", Math.min(100, Math.max(0, percent)));
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        payload.put("downloadedMb", Math.round(downloadedMb * 100.0) / 100.0);
        payload.put("totalMb", Math.round(totalMb * 100.0) / 100.0);
        payload.put("phase", phase);
        notifyListeners("downloadProgress", payload, false);
    }

    private static void relaunchMainActivity(final Activity activity) {
        try {
            final Intent relaunch = new Intent(activity, activity.getClass());
            relaunch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            activity.startActivity(relaunch);
            activity.overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out);
            activity.finish();
        } catch (final Exception e) {
            Log.e(TAG, "relaunchMainActivity failed, falling back to recreate", e);
            activity.recreate();
        }
    }

    private static void unzipSafe(final File zipFile, final File targetDir) throws IOException {
        deleteRecursively(targetDir);
        ensureDir(targetDir);
        final String canonicalBase = targetDir.getCanonicalPath() + File.separator;
        final byte[] buffer = new byte[32 * 1024];

        try (final ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                final String entryName = entry.getName().replace('\\', '/');
                if (entryName.isEmpty() || entryName.startsWith("/") || entryName.contains("..")) {
                    throw new IOException("Unsafe zip entry: " + entryName);
                }
                final File outFile = new File(targetDir, entryName);
                final String canonicalOut = outFile.getCanonicalPath();
                if (!canonicalOut.equals(targetDir.getCanonicalPath()) && !canonicalOut.startsWith(canonicalBase)) {
                    throw new IOException("Zip slip detected: " + entryName);
                }

                if (entry.isDirectory()) {
                    ensureDir(outFile);
                } else {
                    ensureDir(outFile.getParentFile());
                    try (final FileOutputStream fos = new FileOutputStream(outFile)) {
                        int count;
                        while ((count = zis.read(buffer)) != -1) {
                            fos.write(buffer, 0, count);
                        }
                        fos.flush();
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static void normalizeExtractedRoot(final File extractDir) throws IOException {
        final File indexAtRoot = new File(extractDir, "index.html");
        if (indexAtRoot.isFile()) return;

        final File[] children = extractDir.listFiles();
        if (children != null && children.length == 1 && children[0].isDirectory()) {
            final File nested = children[0];
            if (new File(nested, "index.html").isFile()) {
                final File tempSwap = new File(extractDir.getParentFile(), extractDir.getName() + "_flat");
                deleteRecursively(tempSwap);
                if (!nested.renameTo(tempSwap)) {
                    throw new IOException("Failed to flatten nested bundle root");
                }
                deleteRecursively(extractDir);
                if (!tempSwap.renameTo(extractDir)) {
                    throw new IOException("Failed to finalize flattened bundle root");
                }
            }
        }
    }

    private static boolean validateBundleDirectory(final File dir) {
        if (dir == null || !dir.isDirectory()) return false;
        final File indexFile = new File(dir, "index.html");
        if (!indexFile.isFile() || indexFile.length() < 100) return false;

        try {
            final String html = readSmallTextFile(indexFile, 128 * 1024);
            final Matcher matcher = ASSET_REF_PATTERN.matcher(html);
            int totalRefs = 0;
            int jsRefs = 0;
            while (matcher.find()) {
                final String relPath = matcher.group(1);
                if (relPath == null || relPath.isEmpty()) continue;
                totalRefs++;
                if (relPath.endsWith(".js") || relPath.endsWith(".mjs")) {
                    jsRefs++;
                }
                final File assetFile = new File(dir, relPath);
                if (!assetFile.isFile() || assetFile.length() <= 0) {
                    Log.w(TAG, "Bundle validation missing referenced asset: " + relPath);
                    return false;
                }
            }
            return totalRefs > 0 && jsRefs > 0;
        } catch (final Exception e) {
            Log.w(TAG, "Bundle validation exception", e);
            return false;
        }
    }

    private static String readSmallTextFile(final File file, final int maxBytes) throws IOException {
        try (final FileInputStream fis = new FileInputStream(file); final ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            final byte[] buf = new byte[4096];
            int total = 0;
            int n;
            while ((n = fis.read(buf)) != -1) {
                final int allowed = Math.min(n, maxBytes - total);
                if (allowed <= 0) break;
                bos.write(buf, 0, allowed);
                total += allowed;
            }
            return new String(bos.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static void writeCapgoSuccessPrefs(
        final SharedPreferences capWebPrefs,
        final String bundleId,
        final String version,
        final String checksum,
        final String dirPath,
        final long nativeCode
    ) {
        try {
            final SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZ", Locale.US);
            sdf.setTimeZone(TimeZone.getTimeZone("GMT"));

            final JSONObject info = new JSONObject();
            info.put("id", bundleId);
            info.put("version", (version == null || version.isEmpty()) ? "1.0.0" : version);
            info.put("downloaded", sdf.format(new Date()));
            info.put("checksum", checksum == null ? "" : checksum);
            info.put("status", "success");

            capWebPrefs
                .edit()
                .putString(WebView.CAP_SERVER_PATH, dirPath)
                .putString(bundleId + CAPGO_INFO_SUFFIX, info.toString())
                .putString(CAPGO_FALLBACK_VERSION, bundleId)
                .putString(CAPGO_LATEST_NATIVE_CODE, Long.toString(nativeCode))
                .remove(CAPGO_NEXT_VERSION)
                .commit();
        } catch (final Exception e) {
            Log.e(TAG, "Failed writing Capgo-compatible prefs", e);
        }
    }

    private static void resetCapgoToBuiltin(final SharedPreferences capWebPrefs) {
        capWebPrefs
            .edit()
            .putString(WebView.CAP_SERVER_PATH, "")
            .putString(CAPGO_FALLBACK_VERSION, "builtin")
            .remove(CAPGO_NEXT_VERSION)
            .commit();
    }

    private static void clearAllOtaStateAndFiles(
        final Context ctx,
        final SharedPreferences otaPrefs,
        final SharedPreferences capWebPrefs,
        final NativeVersionInfo nativeVer
    ) {
        otaPrefs
            .edit()
            .clear()
            .putLong(KEY_NATIVE_VERSION_CODE, nativeVer.code)
            .putString(KEY_NATIVE_VERSION_NAME, nativeVer.name)
            .putLong(KEY_NATIVE_LAST_UPDATE_TIME, nativeVer.lastUpdateTime)
            .commit();
        resetCapgoToBuiltin(capWebPrefs);
        cleanupDirectoryContents(new File(ctx.getFilesDir(), CAPGO_VERSIONS_DIR));
        cleanupDirectoryContents(new File(ctx.getFilesDir(), DIRECT_PENDING_DIR));
        cleanupDirectoryContents(new File(ctx.getFilesDir(), DIRECT_STAGING_DIR));
    }

    private static void clearActiveKeys(final SharedPreferences otaPrefs) {
        otaPrefs
            .edit()
            .remove(KEY_ACTIVE_BUNDLE_ID)
            .remove(KEY_ACTIVE_VERSION)
            .remove(KEY_ACTIVE_COMMIT)
            .remove(KEY_ACTIVE_CHECKSUM)
            .remove(KEY_ACTIVE_VERIFIED)
            .remove(KEY_ACTIVE_BOOT_ATTEMPTS)
            .commit();
    }

    private static void clearPendingKeys(final SharedPreferences otaPrefs) {
        otaPrefs
            .edit()
            .remove(KEY_PENDING_BUNDLE_ID)
            .remove(KEY_PENDING_VERSION)
            .remove(KEY_PENDING_COMMIT)
            .remove(KEY_PENDING_CHECKSUM)
            .commit();
    }

    private static String bundleIdFallback(final SharedPreferences otaPrefs) {
        return otaPrefs.getString(KEY_ACTIVE_BUNDLE_ID, "");
    }

    private static NativeVersionInfo readNativeVersion(final Context ctx) throws PackageManager.NameNotFoundException {
        final PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
        final long code = PackageInfoCompat.getLongVersionCode(pInfo);
        final String name = pInfo.versionName != null ? pInfo.versionName : "";
        final long lastUpdateTime = pInfo.lastUpdateTime;
        return new NativeVersionInfo(code, name, lastUpdateTime);
    }

    private static final class NativeVersionInfo {
        final long code;
        final String name;
        final long lastUpdateTime;

        NativeVersionInfo(final long code, final String name, final long lastUpdateTime) {
            this.code = code;
            this.name = name;
            this.lastUpdateTime = lastUpdateTime;
        }
    }

    private static boolean moveOrReplaceDirectory(final File src, final File dst) {
        try {
            if (!src.exists() || !src.isDirectory()) return false;
            deleteRecursively(dst);
            if (dst.getParentFile() != null) {
                ensureDir(dst.getParentFile());
            }
            if (src.renameTo(dst)) return true;
            copyDirectory(src, dst);
            deleteRecursively(src);
            return dst.isDirectory();
        } catch (final Exception e) {
            Log.e(TAG, "moveOrReplaceDirectory failed", e);
            return false;
        }
    }

    private static void copyDirectory(final File src, final File dst) throws IOException {
        ensureDir(dst);
        final File[] items = src.listFiles();
        if (items == null) return;
        final byte[] buf = new byte[32 * 1024];
        for (final File item : items) {
            final File destItem = new File(dst, item.getName());
            if (item.isDirectory()) {
                copyDirectory(item, destItem);
            } else {
                try (final FileInputStream in = new FileInputStream(item); final FileOutputStream out = new FileOutputStream(destItem)) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                }
            }
        }
    }

    private static void cleanupOldBundlesExcept(final File parentDir, final String keepName) {
        if (!parentDir.isDirectory()) return;
        final File[] entries = parentDir.listFiles();
        if (entries == null) return;
        for (final File f : entries) {
            if (!f.getName().equals(keepName)) {
                deleteRecursively(f);
            }
        }
    }

    private static void cleanupDirectoryContents(final File dir) {
        if (!dir.isDirectory()) return;
        final File[] entries = dir.listFiles();
        if (entries == null) return;
        for (final File f : entries) {
            deleteRecursively(f);
        }
    }

    private static void deleteRecursively(final File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            final File[] children = file.listFiles();
            if (children != null) {
                for (final File child : children) {
                    deleteRecursively(child);
                }
            }
        }
        file.delete();
    }

    private static void safeDeleteFile(final File file) {
        if (file != null && file.exists()) {
            file.delete();
        }
    }

    private static void ensureDir(final File dir) throws IOException {
        if (dir != null && !dir.exists() && !dir.mkdirs() && !dir.isDirectory()) {
            throw new IOException("Cannot create directory: " + dir.getAbsolutePath());
        }
    }

    private static String toHex(final byte[] bytes) {
        final StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (final byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return sb.toString();
    }
}
