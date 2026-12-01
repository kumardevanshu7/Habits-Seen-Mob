package com.arigatolabs.habitsseen;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Production native Android APK OTA manager:
 * - Cache-bypassed multi-source check (GitHub Contents API, GitHub Releases, GitHub Raw, jsDelivr)
 * - Streaming verified APK downloader (HTTP/HTML/size check + PackageManager archive version verification)
 * - Unknown-sources permission check + ON_RESUME install resume + FileProvider ACTION_VIEW popup
 */
public final class OtaUpdateManager {

    private static final String TAG = "HabitSeenOtaMgr";
    private static final String GITHUB_REPO = "kumardevanshu7/Habits-Seen-Mob";
    private static final String BRANCH = "main";
    private static final String MANIFEST_PATH = "public/apk/version.json";
    private static final String REPO_APK_PATH = "public/apk/app-release.apk";
    private static final long MIN_VALID_APK_BYTES = 1_000_000L; // 1 MB sanity guard

    private static final Pattern COMMIT_REGEX = Pattern.compile("Commit[\\*:`\\s]+([a-f0-9]{7,40})", Pattern.CASE_INSENSITIVE);
    private static final Pattern CHECKSUM_REGEX = Pattern.compile("Checksum[\\*:`\\s]+([a-f0-9]{64})", Pattern.CASE_INSENSITIVE);
    private static final Pattern MESSAGE_REGEX = Pattern.compile("Message[\\*:`\\s]+([^\\n\\r]+)", Pattern.CASE_INSENSITIVE);

    private OtaUpdateManager() {}

    public interface ApkProgressListener {
        void onProgress(int percent, long downloadedBytes, long totalBytes, double downloadedMb, double totalMb, String phase);
    }

    public static final class RemoteManifest {
        public long versionCode;
        public String versionName = "";
        public String commitSha = "";
        public String apkUrl = "";
        public String bundleUrl = "";
        public String bundleChecksum = "";
        public long bundleSizeBytes;
        public String notes = "";
        public String updatedAt = "";
        public String sourceLabel = "";
    }

    public static final class CheckOutcome {
        public boolean updateAvailable;
        public long installedVersionCode;
        public String installedVersionName = "";
        public String installedCommit = "";
        public long fetchedVersionCode;
        public String fetchedVersionName = "";
        public String fetchedCommit = "";
        public String apkUrl = "";
        public String bundleUrl = "";
        public String bundleChecksum = "";
        public long bundleSizeBytes;
        public String notes = "";
        public String updatedAt = "";
        public String sourceLabel = "";
        public String checkedAtFormatted = "";
        public String error = "";
    }

    public static final class VerifiedApkResult {
        public File apkFile;
        public long archiveVersionCode;
        public String archiveVersionName = "";
        public String mirrorUsed = "";
    }

    public enum InstallTriggerStatus {
        INSTALL_LAUNCHED,
        NEEDS_PERMISSION,
        MISSING_APK,
        FAILED
    }

    public static CheckOutcome checkForUpdate(
        final Context context,
        final long installedVersionCode,
        final String installedVersionName,
        final String installedCommit
    ) {
        final CheckOutcome out = new CheckOutcome();
        out.installedVersionCode = installedVersionCode;
        out.installedVersionName = installedVersionName != null ? installedVersionName : "";
        out.installedCommit = installedCommit != null ? installedCommit : "";
        out.checkedAtFormatted = new SimpleDateFormat("dd MMM, hh:mm a", Locale.US).format(new Date());

        final long cb = System.currentTimeMillis();
        final List<RemoteManifest> candidates = new ArrayList<>();
        String lastError = "";

        // 1. GitHub Contents API (instant after push, zero CDN lag)
        try {
            final String apiUrl =
                "https://api.github.com/repos/" + GITHUB_REPO + "/contents/" + MANIFEST_PATH + "?ref=" + BRANCH + "&cb=" + cb;
            final String raw = fetchTextNoCache(apiUrl, "application/vnd.github.raw+json");
            final RemoteManifest m = parseVersionJson(raw, "GitHub Contents API");
            if (m != null) {
                candidates.add(m);
            }
        } catch (final Exception e) {
            lastError = e.getMessage() != null ? e.getMessage() : "GitHub Contents API error";
            Log.d(TAG, "GitHub Contents API check note: " + lastError);
        }

        // 2. GitHub Releases API (latest + timestamp-sorted releases with HabitSeen.apk)
        RemoteManifest releaseManifest = null;
        try {
            releaseManifest = fetchLatestReleaseManifest(cb);
            if (releaseManifest != null) {
                candidates.add(releaseManifest);
            }
        } catch (final Exception e) {
            if (lastError.isEmpty()) {
                lastError = e.getMessage() != null ? e.getMessage() : "GitHub Releases API error";
            }
            Log.d(TAG, "GitHub Releases API check note: " + e.getMessage());
        }

        // Fallback manifest mirrors ONLY if primary checks didn't find higher versionCode
        final boolean hasNewerCodeAlready = candidates.stream().anyMatch((c) -> c.versionCode > installedVersionCode);
        if (!hasNewerCodeAlready) {
            // 3. GitHub Raw
            try {
                final String rawUrl =
                    "https://raw.githubusercontent.com/" + GITHUB_REPO + "/" + BRANCH + "/" + MANIFEST_PATH + "?cb=" + cb;
                final RemoteManifest m = parseVersionJson(fetchTextNoCache(rawUrl, "application/json, */*"), "GitHub Raw");
                if (m != null) {
                    candidates.add(m);
                }
            } catch (final Exception e) {
                if (lastError.isEmpty()) lastError = e.getMessage() != null ? e.getMessage() : "";
            }

            // 4. jsDelivr CDN
            try {
                final String cdnUrl =
                    "https://cdn.jsdelivr.net/gh/" + GITHUB_REPO + "@" + BRANCH + "/" + MANIFEST_PATH + "?cb=" + cb;
                final RemoteManifest m = parseVersionJson(fetchTextNoCache(cdnUrl, "application/json, */*"), "jsDelivr CDN");
                if (m != null) {
                    candidates.add(m);
                }
            } catch (final Exception e) {
                if (lastError.isEmpty()) lastError = e.getMessage() != null ? e.getMessage() : "";
            }
        }

        if (candidates.isEmpty()) {
            out.error = lastError.isEmpty() ? "Unable to reach GitHub update servers." : lastError;
            return out;
        }

        // Prevent advertising an unreleased version.json build if apkUrl points to /releases/latest/
        // and the GitHub Release asset is still on an older versionCode (e.g. while CI is still building).
        final List<RemoteManifest> downloadableCandidates = new ArrayList<>();
        for (final RemoteManifest m : candidates) {
            final boolean pointsToLatestRelease =
                m.apkUrl != null && m.apkUrl.contains("/releases/latest/");
            if (pointsToLatestRelease &&
                releaseManifest != null &&
                releaseManifest.versionCode > 0 &&
                m.versionCode > releaseManifest.versionCode) {
                Log.i(
                    TAG,
                    "Manifest versionCode " + m.versionCode + " exceeds latest GitHub Release " +
                    releaseManifest.versionCode + " (CI build pending or unavailable); deferring to published release."
                );
                continue;
            }
            downloadableCandidates.add(m);
        }
        if (downloadableCandidates.isEmpty()) {
            downloadableCandidates.addAll(candidates);
        }

        // Pick highest valid versionCode; prefer direct GitHub Release immutable asset URL when versions match
        RemoteManifest best = null;
        for (final RemoteManifest m : downloadableCandidates) {
            if (best == null) {
                best = m;
                continue;
            }
            if (m.versionCode > best.versionCode) {
                best = m;
            } else if (m.versionCode == best.versionCode) {
                final long tM = parseIsoMillis(m.updatedAt);
                final long tBest = parseIsoMillis(best.updatedAt);
                if ("GitHub Releases".equals(m.sourceLabel) && !"GitHub Releases".equals(best.sourceLabel)) {
                    // Preserve notes from manifest if release notes are short, but take verified release URLs & commitSha
                    if ((m.notes == null || m.notes.isEmpty()) && best.notes != null) {
                        m.notes = best.notes;
                    }
                    best = m;
                } else if (tM > tBest || (tM == tBest && best.commitSha.isEmpty() && !m.commitSha.isEmpty())) {
                    best = m;
                } else if (best.bundleUrl.isEmpty() && !m.bundleUrl.isEmpty()) {
                    best.bundleUrl = m.bundleUrl;
                    best.bundleChecksum = m.bundleChecksum;
                    best.bundleSizeBytes = m.bundleSizeBytes;
                }
            }
        }

        // Merge any release bundle/apk info from other candidates sharing commit or latest release
        for (final RemoteManifest m : candidates) {
            if (best.apkUrl.isEmpty() && !m.apkUrl.isEmpty()) best.apkUrl = m.apkUrl;
            if (best.bundleUrl.isEmpty() && !m.bundleUrl.isEmpty() &&
                (best.commitSha.isEmpty() || best.commitSha.equalsIgnoreCase(m.commitSha))) {
                best.bundleUrl = m.bundleUrl;
                best.bundleChecksum = m.bundleChecksum;
                best.bundleSizeBytes = m.bundleSizeBytes;
            }
        }

        out.fetchedVersionCode = best.versionCode;
        out.fetchedVersionName = best.versionName;
        out.fetchedCommit = best.commitSha;
        out.apkUrl = best.apkUrl;
        out.bundleUrl = best.bundleUrl;
        out.bundleChecksum = best.bundleChecksum;
        out.bundleSizeBytes = best.bundleSizeBytes;
        out.notes = best.notes;
        out.updatedAt = best.updatedAt;
        out.sourceLabel = best.sourceLabel;

        final boolean codeIsNewer = best.versionCode > installedVersionCode;
        final boolean commitDiffersOnRelease =
            !best.commitSha.isEmpty() &&
            !out.installedCommit.isEmpty() &&
            !best.commitSha.equalsIgnoreCase(out.installedCommit) &&
            best.versionCode >= installedVersionCode;
        out.updateAvailable = codeIsNewer || commitDiffersOnRelease;
        return out;
    }

    public static VerifiedApkResult downloadUpdateApk(
        final Context context,
        final String primaryApkUrl,
        final long expectedVersionCode,
        final AtomicBoolean cancelled,
        final ApkProgressListener progressListener
    ) throws Exception {
        final File otaDir = new File(context.getCacheDir(), "ota");
        deleteRecursively(otaDir);
        if (!otaDir.mkdirs() && !otaDir.isDirectory()) {
            throw new IOException("Cannot prepare cache/ota directory");
        }

        if (otaDir.getUsableSpace() < 20L * 1024L * 1024L) {
            throw new IOException("insufficient_disk_space");
        }

        final File apkFile = new File(otaDir, "update.apk");
        final long cb = System.currentTimeMillis();

        final Set<String> mirrorSet = new LinkedHashSet<>();
        if (primaryApkUrl != null && primaryApkUrl.trim().startsWith("https://")) {
            mirrorSet.add(primaryApkUrl.trim());
        }
        mirrorSet.add("https://github.com/" + GITHUB_REPO + "/releases/latest/download/HabitSeen.apk");
        mirrorSet.add("https://raw.githubusercontent.com/" + GITHUB_REPO + "/" + BRANCH + "/" + REPO_APK_PATH);
        mirrorSet.add("https://cdn.jsdelivr.net/gh/" + GITHUB_REPO + "@" + BRANCH + "/" + REPO_APK_PATH);

        final List<String> errors = new ArrayList<>();
        int mirrorIdx = 0;

        for (final String baseMirror : mirrorSet) {
            if (cancelled.get()) {
                throw new IOException("download_cancelled");
            }
            mirrorIdx++;
            final String urlWithCb = appendCacheBuster(baseMirror, cb + "_" + mirrorIdx);
            try {
                if (progressListener != null) {
                    progressListener.onProgress(2, 0L, 0L, 0.0, 0.0, "connecting");
                }
                safeDelete(apkFile);
                streamApkWithRedirects(urlWithCb, apkFile, cancelled, progressListener);

                if (!apkFile.isFile() || apkFile.length() < MIN_VALID_APK_BYTES) {
                    throw new IOException("Downloaded APK too small (" + apkFile.length() + " bytes)");
                }

                if (progressListener != null) {
                    final double mb = apkFile.length() / (1024.0 * 1024.0);
                    progressListener.onProgress(96, apkFile.length(), apkFile.length(), mb, mb, "verifying");
                }

                final PackageInfo archiveInfo = readPackageArchiveInfo(context, apkFile);
                if (archiveInfo == null) {
                    throw new IOException("PackageManager could not parse downloaded APK");
                }
                if (!context.getPackageName().equals(archiveInfo.packageName)) {
                    throw new IOException("Mismatched APK packageId: " + archiveInfo.packageName);
                }

                final long archiveCode = PackageInfoCompat.getLongVersionCode(archiveInfo);
                if (expectedVersionCode > 0 && archiveCode < expectedVersionCode) {
                    throw new IOException(
                        "Stale mirror APK rejected (got build " + archiveCode + ", expected >= " + expectedVersionCode + ")"
                    );
                }

                final VerifiedApkResult res = new VerifiedApkResult();
                res.apkFile = apkFile;
                res.archiveVersionCode = archiveCode;
                res.archiveVersionName = archiveInfo.versionName != null ? archiveInfo.versionName : "";
                res.mirrorUsed = baseMirror;

                if (progressListener != null) {
                    final double mb = apkFile.length() / (1024.0 * 1024.0);
                    progressListener.onProgress(100, apkFile.length(), apkFile.length(), mb, mb, "ready");
                }
                return res;
            } catch (final Exception e) {
                if ("download_cancelled".equals(e.getMessage())) {
                    safeDelete(apkFile);
                    throw e;
                }
                final String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                Log.w(TAG, "APK mirror failed (" + baseMirror + "): " + msg);
                errors.add(msg);
                safeDelete(apkFile);
            }
        }

        throw new IOException(errors.isEmpty() ? "All APK download mirrors failed." : errors.get(0));
    }

    public static boolean canInstallPackages(final Context context) {
        if (context == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                return context.getPackageManager().canRequestPackageInstalls();
            } catch (final Exception e) {
                return false;
            }
        }
        return true;
    }

    public static InstallTriggerStatus launchInstallOrPermission(final Activity activity, final File apkFile) {
        if (activity == null || apkFile == null || !apkFile.isFile() || apkFile.length() < MIN_VALID_APK_BYTES) {
            return InstallTriggerStatus.MISSING_APK;
        }

        if (!canInstallPackages(activity)) {
            try {
                final Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())
                );
                settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(settingsIntent);
                return InstallTriggerStatus.NEEDS_PERMISSION;
            } catch (final Exception e) {
                Log.e(TAG, "Could not open unknown app sources settings", e);
                return InstallTriggerStatus.FAILED;
            }
        }

        try {
            final Uri apkUri = FileProvider.getUriForFile(
                activity,
                activity.getPackageName() + ".fileprovider",
                apkFile
            );
            final Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivity(installIntent);
            return InstallTriggerStatus.INSTALL_LAUNCHED;
        } catch (final Exception e) {
            Log.e(TAG, "Failed starting FileProvider APK install intent", e);
            return InstallTriggerStatus.FAILED;
        }
    }

    public static File getCachedApkFile(final Context context) {
        return new File(new File(context.getCacheDir(), "ota"), "update.apk");
    }

    @SuppressWarnings("deprecation")
    private static PackageInfo readPackageArchiveInfo(final Context context, final File apkFile) {
        final PackageManager pm = context.getPackageManager();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), PackageManager.PackageInfoFlags.of(0L));
        }
        return pm.getPackageArchiveInfo(apkFile.getAbsolutePath(), 0);
    }

    private static RemoteManifest fetchLatestReleaseManifest(final long cb) throws Exception {
        final List<JSONObject> releaseObjs = new ArrayList<>();

        try {
            final String latestJson = fetchTextNoCache(
                "https://api.github.com/repos/" + GITHUB_REPO + "/releases/latest?cb=" + cb,
                "application/vnd.github.v3+json"
            );
            final JSONObject obj = new JSONObject(latestJson);
            if (!obj.optBoolean("draft", false) && !obj.optBoolean("prerelease", false)) {
                releaseObjs.add(obj);
            }
        } catch (final Exception ignored) {}

        try {
            final String listJson = fetchTextNoCache(
                "https://api.github.com/repos/" + GITHUB_REPO + "/releases?per_page=15&cb=" + cb,
                "application/vnd.github.v3+json"
            );
            final JSONArray arr = new JSONArray(listJson);
            for (int i = 0; i < arr.length(); i++) {
                final JSONObject obj = arr.optJSONObject(i);
                if (obj != null && !obj.optBoolean("draft", false) && !obj.optBoolean("prerelease", false)) {
                    releaseObjs.add(obj);
                }
            }
        } catch (final Exception ignored) {}

        if (releaseObjs.isEmpty()) return null;

        Collections.sort(
            releaseObjs,
            (a, b) -> {
                final long tb = parseIsoMillis(b.optString("published_at", b.optString("created_at", "")));
                final long ta = parseIsoMillis(a.optString("published_at", a.optString("created_at", "")));
                return Long.compare(tb, ta);
            }
        );

        JSONObject chosen = null;
        for (final JSONObject rel : releaseObjs) {
            final JSONArray assets = rel.optJSONArray("assets");
            if (assets != null && assets.length() > 0) {
                chosen = rel;
                break;
            }
        }
        if (chosen == null) {
            chosen = releaseObjs.get(0);
        }

        final RemoteManifest m = new RemoteManifest();
        final String tag = chosen.optString("tag_name", "").replaceFirst("^[vV]", "").trim();
        final String body = chosen.optString("body", "");
        m.versionName = tag.contains("-") ? tag.substring(0, tag.indexOf('-')) : tag;
        if (m.versionName.isEmpty()) m.versionName = "1.0.0";

        final Matcher cm = COMMIT_REGEX.matcher(body);
        if (cm.find()) {
            m.commitSha = cm.group(1).trim().toLowerCase(Locale.ROOT);
        } else if (tag.contains("-")) {
            m.commitSha = tag.substring(tag.indexOf('-') + 1).trim().toLowerCase(Locale.ROOT);
        }

        // Extract optional VersionCode from release body if CI publishes it ("VersionCode: 5")
        final Matcher vcMatcher = Pattern.compile("VersionCode[\\*:`\\s]+(\\d+)", Pattern.CASE_INSENSITIVE).matcher(body);
        if (vcMatcher.find()) {
            try {
                m.versionCode = Long.parseLong(vcMatcher.group(1));
            } catch (final Exception ignored) {}
        }

        final Matcher msgMatcher = MESSAGE_REGEX.matcher(body);
        if (msgMatcher.find()) {
            m.notes = msgMatcher.group(1).trim();
        } else {
            m.notes = chosen.optString("name", "HabitSeen Update");
        }
        m.updatedAt = chosen.optString("published_at", chosen.optString("created_at", ""));
        m.sourceLabel = "GitHub Releases";

        final JSONArray assets = chosen.optJSONArray("assets");
        if (assets != null) {
            for (int i = 0; i < assets.length(); i++) {
                final JSONObject asset = assets.optJSONObject(i);
                if (asset == null) continue;
                final String name = asset.optString("name", "").toLowerCase(Locale.ROOT);
                final String dlUrl = asset.optString("browser_download_url", "");
                if (name.equals("habitseen.apk")) {
                    m.apkUrl = dlUrl;
                } else if (name.endsWith(".apk") && m.apkUrl.isEmpty()) {
                    m.apkUrl = dlUrl;
                } else if (name.equals("bundle.zip")) {
                    m.bundleUrl = dlUrl;
                    m.bundleSizeBytes = asset.optLong("size", 0L);
                    final String digest = asset.optString("digest", "");
                    if (digest.startsWith("sha256:")) {
                        m.bundleChecksum = digest.substring("sha256:".length()).trim().toLowerCase(Locale.ROOT);
                    }
                }
            }
        }
        if (m.bundleChecksum.isEmpty()) {
            final Matcher sumMatcher = CHECKSUM_REGEX.matcher(body);
            if (sumMatcher.find()) {
                m.bundleChecksum = sumMatcher.group(1).trim().toLowerCase(Locale.ROOT);
            }
        }
        return m;
    }

    private static RemoteManifest parseVersionJson(final String rawJson, final String sourceLabel) {
        if (rawJson == null || rawJson.trim().isEmpty()) return null;
        try {
            final JSONObject obj = new JSONObject(rawJson);
            final long code = obj.optLong("versionCode", 0L);
            if (code <= 0L) return null;
            final RemoteManifest m = new RemoteManifest();
            m.versionCode = code;
            m.versionName = obj.optString("versionName", "1.0.0").trim();
            m.apkUrl = obj.optString("apkUrl", "").trim();
            m.notes = obj.optString("notes", "").trim();
            m.commitSha = obj.optString("commitSha", "").trim().toLowerCase(Locale.ROOT);
            if ("pending".equals(m.commitSha)) m.commitSha = "";
            m.updatedAt = obj.optString("updatedAt", "").trim();
            m.sourceLabel = sourceLabel;
            return m;
        } catch (final Exception e) {
            return null;
        }
    }

    private static String fetchTextNoCache(final String startUrl, final String acceptHeader) throws Exception {
        String currentUrl = startUrl;
        HttpURLConnection conn = null;
        try {
            for (int hop = 0; hop < 6; hop++) {
                if (!currentUrl.startsWith("https://")) {
                    throw new IOException("Blocked non-HTTPS URL");
                }
                final URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10_000);
                conn.setReadTimeout(12_000);
                conn.setUseCaches(false);
                conn.setRequestProperty("User-Agent", "HabitSeen-Android-OTA/2.0");
                conn.setRequestProperty("Accept", acceptHeader);
                conn.setRequestProperty("Cache-Control", "no-cache, no-store, max-age=0");
                conn.setRequestProperty("Pragma", "no-cache");
                conn.connect();

                final int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    final String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.isEmpty()) throw new IOException("Redirect missing Location");
                    currentUrl = new URL(url, loc).toString();
                    continue;
                }
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IOException("HTTP " + code);
                }
                break;
            }
            if (conn == null) throw new IOException("Too many redirects");
            try (final InputStream in = new BufferedInputStream(conn.getInputStream()); final ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                final byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                return new String(bos.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static void streamApkWithRedirects(
        final String startUrl,
        final File outFile,
        final AtomicBoolean cancelled,
        final ApkProgressListener progressListener
    ) throws Exception {
        String currentUrl = startUrl;
        HttpURLConnection conn = null;
        try {
            for (int hop = 0; hop < 8; hop++) {
                if (!currentUrl.startsWith("https://")) {
                    throw new IOException("Blocked non-HTTPS APK URL");
                }
                final URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15_000);
                conn.setReadTimeout(30_000);
                conn.setUseCaches(false);
                conn.setRequestProperty("User-Agent", "HabitSeen-Android-OTA/2.0");
                conn.setRequestProperty("Accept", "application/vnd.android.package-archive, application/octet-stream, */*");
                conn.setRequestProperty("Accept-Encoding", "identity");
                conn.setRequestProperty("Cache-Control", "no-cache, no-store, max-age=0");
                conn.setRequestProperty("Pragma", "no-cache");
                conn.connect();

                final int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    final String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.isEmpty()) throw new IOException("Redirect without Location");
                    currentUrl = new URL(url, loc).toString();
                    continue;
                }
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IOException("HTTP " + code + " fetching APK");
                }
                final String contentType = conn.getContentType();
                if (contentType != null && contentType.toLowerCase(Locale.ROOT).contains("text/html")) {
                    throw new IOException("Rejected HTML response instead of APK binary");
                }
                break;
            }
            if (conn == null) throw new IOException("Too many redirects fetching APK");

            final long totalBytes = conn.getContentLengthLong();
            final double totalMb = totalBytes > 0 ? totalBytes / (1024.0 * 1024.0) : 0.0;
            final byte[] buf = new byte[32 * 1024];
            long downloadedBytes = 0L;
            long lastEmitAt = 0L;
            int lastPct = -1;

            try (
                final InputStream in = new BufferedInputStream(conn.getInputStream(), 32 * 1024);
                final FileOutputStream out = new FileOutputStream(outFile)
            ) {
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (cancelled.get()) {
                        throw new IOException("download_cancelled");
                    }
                    out.write(buf, 0, n);
                    downloadedBytes += n;

                    final long now = System.currentTimeMillis();
                    final int pct = totalBytes > 0
                        ? (int) Math.min(94, Math.max(5, 5 + (downloadedBytes * 89L) / totalBytes))
                        : Math.min(92, (int) (5 + downloadedBytes / 150_000L));
                    if (pct != lastPct && (now - lastEmitAt >= 120L || pct >= 94)) {
                        lastPct = pct;
                        lastEmitAt = now;
                        if (progressListener != null) {
                            progressListener.onProgress(
                                pct,
                                downloadedBytes,
                                Math.max(0L, totalBytes),
                                downloadedBytes / (1024.0 * 1024.0),
                                totalMb,
                                "downloading"
                            );
                        }
                    }
                }
                out.flush();
            }

            if (totalBytes > 0 && downloadedBytes != totalBytes) {
                throw new IOException("Incomplete APK download: " + downloadedBytes + "/" + totalBytes);
            }
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String appendCacheBuster(final String url, final String token) {
        if (url.contains("?")) {
            return url + "&cb=" + token;
        }
        return url + "?cb=" + token;
    }

    private static long parseIsoMillis(final String iso) {
        if (iso == null || iso.trim().isEmpty()) return 0L;
        final String[] patterns = new String[] {
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ssXXX",
        };
        for (final String p : patterns) {
            try {
                final SimpleDateFormat sdf = new SimpleDateFormat(p, Locale.US);
                sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
                final Date d = sdf.parse(iso.trim());
                if (d != null) return d.getTime();
            } catch (final Exception ignored) {}
        }
        return 0L;
    }

    private static void safeDelete(final File f) {
        if (f != null && f.exists()) f.delete();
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
}
