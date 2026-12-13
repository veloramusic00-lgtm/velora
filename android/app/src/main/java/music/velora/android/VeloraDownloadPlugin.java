package music.velora.android;

import android.app.DownloadManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.LinkedHashMap;
import java.util.Map;

@CapacitorPlugin(name = "VeloraDownloads")
public class VeloraDownloadPlugin extends Plugin {
    private static final String PREFS = "velora_native_downloads";
    private static final String TASKS = "tasks";
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable progressPoller = new Runnable() {
        @Override
        public void run() {
            refreshTasks();
            handler.postDelayed(this, 1000);
        }
    };

    @Override
    public void load() {
        handler.post(progressPoller);
    }

    @Override
    protected void handleOnDestroy() {
        handler.removeCallbacks(progressPoller);
        super.handleOnDestroy();
    }

    @PluginMethod
    public void enqueue(PluginCall call) {
        String trackId = call.getString("trackId");
        String title = call.getString("title");
        String artist = call.getString("artist");
        String url = call.getString("url");
        String artworkUrl = call.getString("artworkUrl");
        if (trackId == null || title == null || url == null) {
            call.reject("Download track information is incomplete.");
            return;
        }
        Uri uri = Uri.parse(url);
        if (!"https".equalsIgnoreCase(uri.getScheme()) &&
                !"http".equalsIgnoreCase(uri.getScheme())) {
            call.reject("Only authorized HTTP or HTTPS downloads are supported.");
            return;
        }

        for (JSONObject existing : readTasks().values()) {
            if (trackId.equals(existing.optString("trackId")) &&
                    !"failed".equals(existing.optString("state")) &&
                    !"cancelled".equals(existing.optString("state"))) {
                call.resolve(taskResponse(existing));
                return;
            }
        }

        try {
            DownloadManager downloadManager =
                    (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
            if (downloadManager == null) {
                call.reject("Android downloads are unavailable on this device.");
                return;
            }

            String safeName = sanitizeFileName(artist + " - " + title);
            DownloadManager.Request request = new DownloadManager.Request(uri)
                    .setTitle(title)
                    .setDescription(artist == null ? "VELORA download" : "VELORA download - " + artist)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setAllowedOverMetered(true)
                    .setAllowedOverRoaming(false)
                    .setDestinationInExternalFilesDir(
                            getContext(),
                            Environment.DIRECTORY_MUSIC,
                            "VELORA/" + safeName + ".audio"
                    );

            long downloadId = downloadManager.enqueue(request);
            JSONObject task = new JSONObject();
            task.put("id", "android-download-" + downloadId);
            task.put("downloadId", downloadId);
            task.put("trackId", trackId);
            task.put("title", title);
            task.put("artist", artist == null ? "Unknown artist" : artist);
            task.put("artworkUrl", artworkUrl == null ? JSONObject.NULL : artworkUrl);
            task.put("state", "queued");
            task.put("progressPct", 0);
            task.put("bytesReceived", 0);
            task.put("totalBytes", JSONObject.NULL);
            task.put("createdAtMs", System.currentTimeMillis());
            task.put("updatedAtMs", System.currentTimeMillis());
            task.put("downloadUrl", url);
            writeTask(task);
            call.resolve(taskResponse(task));
        } catch (Exception error) {
            call.reject("Could not start the Android download.", error);
        }
    }

    @PluginMethod
    public void getTasks(PluginCall call) {
        refreshTasks();
        JSArray tasks = new JSArray();
        for (JSONObject task : readTasks().values()) tasks.put(task);
        JSObject result = new JSObject();
        result.put("tasks", tasks);
        call.resolve(result);
    }

    @PluginMethod
    public void retry(PluginCall call) {
        String trackId = call.getString("trackId");
        if (trackId != null) {
            for (JSONObject task : readTasks().values()) {
                if (trackId.equals(task.optString("trackId"))) {
                    try {
                        cancelByTask(task);
                        call.getData().put("url", task.optString("downloadUrl"));
                        call.getData().put("title", task.optString("title"));
                        call.getData().put("artist", task.optString("artist"));
                        call.getData().put("artworkUrl", task.optString("artworkUrl"));
                        enqueue(call);
                        return;
                    } catch (Exception error) {
                        call.reject("Could not retry the download.", error);
                        return;
                    }
                }
            }
        }
        call.reject("Download task was not found.");
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        String trackId = call.getString("trackId");
        if (trackId == null) {
            call.reject("A track ID is required.");
            return;
        }
        DownloadManager downloadManager =
                (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        LinkedHashMap<String, JSONObject> tasks = readTasks();
        boolean found = false;
        for (Map.Entry<String, JSONObject> entry : tasks.entrySet()) {
            JSONObject task = entry.getValue();
            if (trackId.equals(task.optString("trackId"))) {
                found = true;
                if (downloadManager != null) {
                    downloadManager.remove(task.optLong("downloadId", -1));
                }
                try {
                    task.put("state", "cancelled");
                    task.put("progressPct", 0);
                    task.put("updatedAtMs", System.currentTimeMillis());
                } catch (Exception ignored) {}
                writeTask(task);
            }
        }
        call.resolve(new JSObject().put("ok", found));
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String trackId = call.getString("trackId");
        if (trackId == null) {
            call.reject("A track ID is required.");
            return;
        }
        DownloadManager downloadManager =
                (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        LinkedHashMap<String, JSONObject> tasks = readTasks();
        for (Map.Entry<String, JSONObject> entry : tasks.entrySet()) {
            JSONObject task = entry.getValue();
            if (trackId.equals(task.optString("trackId"))) {
                if (downloadManager != null) {
                    downloadManager.remove(task.optLong("downloadId", -1));
                }
                tasks.remove(entry.getKey());
            }
        }
        saveTasks(tasks);
        call.resolve(new JSObject().put("ok", true));
    }

    private void refreshTasks() {
        DownloadManager downloadManager =
                (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (downloadManager == null) return;
        LinkedHashMap<String, JSONObject> tasks = readTasks();
        boolean changed = false;
        for (Map.Entry<String, JSONObject> entry : tasks.entrySet()) {
            JSONObject task = entry.getValue();
            long downloadId = task.optLong("downloadId", -1);
            if (downloadId < 0) continue;
            DownloadManager.Query query = new DownloadManager.Query().setFilterById(downloadId);
            try (Cursor cursor = downloadManager.query(query)) {
                if (cursor == null || !cursor.moveToFirst()) continue;
                int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                long downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(
                        DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                long total = cursor.getLong(cursor.getColumnIndexOrThrow(
                        DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                int progress = total > 0 ? (int) Math.min(100,
                        Math.round(downloaded * 100.0 / total)) : 0;
                String state = "downloading";
                if (status == DownloadManager.STATUS_PENDING) state = "queued";
                if (status == DownloadManager.STATUS_PAUSED) state = "paused";
                if (status == DownloadManager.STATUS_SUCCESSFUL) state = "completed";
                if (status == DownloadManager.STATUS_FAILED) state = "failed";
                if (status == DownloadManager.STATUS_SUCCESSFUL) {
                    try {
                        String localUri = cursor.getString(
                                cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI));
                        if (localUri != null) task.put("localUri", localUri);
                    } catch (Exception ignored) {}
                }
                task.put("bytesReceived", downloaded);
                task.put("totalBytes", total > 0 ? total : JSONObject.NULL);
                task.put("progressPct", progress);
                task.put("state", state);
                task.put("updatedAtMs", System.currentTimeMillis());
                changed = true;
            } catch (Exception ignored) {}
        }
        if (changed) saveTasks(tasks);
    }

    private void cancelByTask(JSONObject task) throws Exception {
        DownloadManager downloadManager =
                (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (downloadManager != null) downloadManager.remove(task.optLong("downloadId", -1));
        task.put("state", "cancelled");
        writeTask(task);
    }

    private String sanitizeFileName(String name) {
        String sanitized = name == null ? "VELORA track" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
        sanitized = sanitized.replaceAll("[\\r\\n]+", " ").trim();
        if (sanitized.isEmpty()) sanitized = "VELORA track";
        if (sanitized.length() > 120) sanitized = sanitized.substring(0, 120);
        return sanitized;
    }

    private LinkedHashMap<String, JSONObject> readTasks() {
        LinkedHashMap<String, JSONObject> result = new LinkedHashMap<>();
        try {
            SharedPreferences preferences = preferences();
            JSONArray array = new JSONArray(preferences.getString(TASKS, "[]"));
            for (int i = 0; i < array.length(); i++) {
                JSONObject task = array.optJSONObject(i);
                if (task != null) result.put(task.optString("trackId"), task);
            }
        } catch (Exception ignored) {}
        return result;
    }

    private void writeTask(JSONObject task) {
        LinkedHashMap<String, JSONObject> tasks = readTasks();
        tasks.put(task.optString("trackId"), task);
        saveTasks(tasks);
    }

    private void saveTasks(LinkedHashMap<String, JSONObject> tasks) {
        JSONArray array = new JSONArray();
        for (JSONObject task : tasks.values()) array.put(task);
        preferences().edit().putString(TASKS, array.toString()).apply();
        JSObject event = new JSObject();
        event.put("tasks", array);
        notifyListeners("veloraDownloadChanged", event);
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private JSObject taskResponse(JSONObject task) {
        try {
            return JSObject.fromJSONObject(task);
        } catch (Exception error) {
            return new JSObject();
        }
    }
}
