package music.velora.android;

import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.FileNotFoundException;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "VeloraLocalLibrary")
public class VeloraLocalLibraryPlugin extends Plugin {
    private static final String PREFERENCES = "velora_local_library";
    private static final String TREE_URIS = "tree_uris";
    private static final String FILE_URIS = "file_uris";
    private static final String HIDDEN_URIS = "hidden_uris";
    private static final String CACHED_TRACKS = "cached_tracks";
    private static final int MAX_TRACKS_PER_SCAN = 10000;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void chooseFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "folderResult");
    }

    @ActivityCallback
    private void folderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            call.resolve(response(new JSONArray(), true, 0));
            return;
        }

        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            call.reject("Android did not return a folder URI.");
            return;
        }

        try {
            int flags = result.getData().getFlags()
                    & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
            SharedPreferences preferences = preferences();
            Set<String> treeUris = new HashSet<>(preferences.getStringSet(TREE_URIS, new HashSet<>()));
            treeUris.add(treeUri.toString());
            preferences.edit().putStringSet(TREE_URIS, treeUris).apply();
            scanAndResolve(call);
        } catch (SecurityException error) {
            call.reject("Android did not grant persistent access to the selected folder.", error);
        }
    }

    @PluginMethod
    public void chooseFiles(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.setType("audio/*");
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "filesResult");
    }

    @ActivityCallback
    private void filesResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            call.resolve(response(new JSONArray(), true, 0));
            return;
        }

        Intent data = result.getData();
        List<Uri> selected = new ArrayList<>();
        if (data.getClipData() != null) {
            for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                Uri uri = data.getClipData().getItemAt(i).getUri();
                if (uri != null) selected.add(uri);
            }
        } else if (data.getData() != null) {
            selected.add(data.getData());
        }

        try {
            int flags = data.getFlags()
                    & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            SharedPreferences preferences = preferences();
            Set<String> uris = new HashSet<>(preferences.getStringSet(FILE_URIS, new HashSet<>()));
            Set<String> hidden = new HashSet<>(preferences.getStringSet(HIDDEN_URIS, new HashSet<>()));
            for (Uri uri : selected) {
                getContext().getContentResolver().takePersistableUriPermission(uri, flags);
                uris.add(uri.toString());
                hidden.remove(uri.toString());
            }
            preferences.edit()
                    .putStringSet(FILE_URIS, uris)
                    .putStringSet(HIDDEN_URIS, hidden)
                    .apply();
            scanAndResolve(call);
        } catch (SecurityException error) {
            call.reject("Android did not grant persistent access to the selected audio file.", error);
        }
    }

    @PluginMethod
    public void getLibrary(PluginCall call) {
        scanAndResolve(call);
    }

    @PluginMethod
    public void forgetTrack(PluginCall call) {
        String trackId = call.getString("trackId");
        if (trackId == null || trackId.trim().isEmpty()) {
            call.reject("A local track ID is required.");
            return;
        }
        try {
            SharedPreferences preferences = preferences();
            JSONArray cached = new JSONArray(preferences.getString(CACHED_TRACKS, "[]"));
            Set<String> hidden = new HashSet<>(preferences.getStringSet(HIDDEN_URIS, new HashSet<>()));
            for (int i = 0; i < cached.length(); i++) {
                JSONObject item = cached.optJSONObject(i);
                if (item != null && trackId.equals(item.optString("id"))) {
                    hidden.add(item.optString("uri"));
                }
            }
            preferences.edit().putStringSet(HIDDEN_URIS, hidden).apply();
            call.resolve(new JSObject().put("ok", true));
        } catch (JSONException error) {
            call.reject("Could not update the local library index.", error);
        }
    }

    private void scanAndResolve(PluginCall call) {
        EXECUTOR.execute(() -> {
            try {
                ScanResult result = scanLibrary();
                call.resolve(response(result.tracks, false, result.skippedUnsupported));
            } catch (Exception error) {
                call.reject("Could not scan the Android local music library.", error);
            }
        });
    }

    private ScanResult scanLibrary() throws Exception {
        SharedPreferences preferences = preferences();
        Set<String> hidden = new HashSet<>(preferences.getStringSet(HIDDEN_URIS, new HashSet<>()));
        Set<String> fileUris = new HashSet<>(preferences.getStringSet(FILE_URIS, new HashSet<>()));
        Map<String, Uri> discovered = new LinkedHashMap<>();
        Map<String, JSONObject> indexed = new LinkedHashMap<>();
        JSONArray cached = new JSONArray(preferences.getString(CACHED_TRACKS, "[]"));
        for (int i = 0; i < cached.length(); i++) {
            JSONObject item = cached.optJSONObject(i);
            if (item != null) indexed.put(item.optString("id"), item);
        }

        boolean permissionRevoked = false;
        int skippedUnsupported = 0;
        Set<String> treeUris = new HashSet<>(preferences.getStringSet(TREE_URIS, new HashSet<>()));
        String oldTreeUri = preferences.getString("tree_uri", null);
        if (oldTreeUri != null) treeUris.add(oldTreeUri);
        for (String treeValue : treeUris) {
            try {
                Uri treeUri = Uri.parse(treeValue);
                collectTree(
                        treeUri,
                        DocumentsContract.getTreeDocumentId(treeUri),
                        discovered,
                        hidden,
                        new HashSet<>(),
                        0
                );
            } catch (SecurityException error) {
                permissionRevoked = true;
            } catch (LibraryAccessException error) {
                if (error.getCause() instanceof SecurityException) permissionRevoked = true;
                else throw error;
            } catch (RuntimeException error) {
                throw error;
            }
        }
        for (String value : fileUris) {
            Uri uri = Uri.parse(value);
            if (!hidden.contains(value)) discovered.put(value, uri);
        }

        Map<String, JSONObject> current = new LinkedHashMap<>();
        Set<String> inaccessibleUris = new HashSet<>();
        Set<String> missingUris = new HashSet<>();
        Set<String> unsupportedUris = new HashSet<>();
        for (Map.Entry<String, Uri> entry : discovered.entrySet()) {
            if (current.size() >= MAX_TRACKS_PER_SCAN) break;
            try {
                JSONObject track = extractTrack(entry.getValue());
                if (track != null) current.put(track.getString("id"), track);
                else {
                    skippedUnsupported++;
                    unsupportedUris.add(entry.getKey());
                }
            } catch (SecurityException error) {
                permissionRevoked = true;
                inaccessibleUris.add(entry.getKey());
            } catch (FileNotFoundException error) {
                missingUris.add(entry.getKey());
            } catch (Exception error) {
                skippedUnsupported++;
                unsupportedUris.add(entry.getKey());
            }
        }

        for (Map.Entry<String, JSONObject> entry : indexed.entrySet()) {
            String uri = entry.getValue().optString("uri");
            if (current.containsKey(entry.getKey()) || hidden.contains(uri)) continue;
            JSONObject missing = new JSONObject(entry.getValue().toString());
            String status = inaccessibleUris.contains(uri)
                    ? "permission-revoked"
                    : missingUris.contains(uri)
                            ? "missing"
                            : unsupportedUris.contains(uri) || discovered.containsKey(uri)
                            ? "unsupported"
                            : permissionRevoked ? "permission-revoked" : "missing";
            missing.put("accessStatus", status);
            current.put(entry.getKey(), missing);
        }

        JSONArray tracks = new JSONArray();
        JSONArray cachedIndex = new JSONArray();
        for (JSONObject track : current.values()) {
            tracks.put(track);
            JSONObject cachedTrack = new JSONObject(track.toString());
            cachedTrack.put("artworkUrl", "");
            cachedIndex.put(cachedTrack);
        }
        preferences.edit().putString(CACHED_TRACKS, cachedIndex.toString()).apply();
        return new ScanResult(tracks, skippedUnsupported);
    }

    private void collectTree(
            Uri treeUri,
            String documentId,
            Map<String, Uri> discovered,
            Set<String> hidden,
            Set<String> visited,
            int depth
    ) {
        if (depth > 64 || discovered.size() >= MAX_TRACKS_PER_SCAN || !visited.add(documentId)) return;
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, documentId);
        String[] projection = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_MIME_TYPE
        };
        try (Cursor cursor = getContext().getContentResolver().query(childrenUri, projection, null, null, null)) {
            if (cursor == null) return;
            while (cursor.moveToNext() && discovered.size() < MAX_TRACKS_PER_SCAN) {
                String childId = cursor.getString(0);
                String mimeType = cursor.getString(1);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType)) {
                    collectTree(treeUri, childId, discovered, hidden, visited, depth + 1);
                } else {
                    Uri documentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId);
                    String value = documentUri.toString();
                    if (!hidden.contains(value)) discovered.put(value, documentUri);
                }
            }
        } catch (Exception error) {
            throw new LibraryAccessException(error);
        }
    }

    private JSONObject extractTrack(Uri uri) throws Exception {
        MediaExtractor extractor = new MediaExtractor();
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        JSONObject track = new JSONObject();
        MediaFormat audioFormat = null;
        String codecMime = null;
        String providerMime = null;
        String displayName = uri.getLastPathSegment() == null ? "Audio file" : uri.getLastPathSegment();
        long fileSize = 0;

        try {
            String[] projection = {
                    android.provider.OpenableColumns.DISPLAY_NAME,
                    android.provider.OpenableColumns.SIZE
            };
            try (Cursor cursor = getContext().getContentResolver().query(uri, projection, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameColumn = cursor.getColumnIndex(android.provider.OpenableColumns.DISPLAY_NAME);
                    int sizeColumn = cursor.getColumnIndex(android.provider.OpenableColumns.SIZE);
                    if (nameColumn >= 0) displayName = cursor.getString(nameColumn);
                    if (sizeColumn >= 0 && !cursor.isNull(sizeColumn)) fileSize = cursor.getLong(sizeColumn);
                }
            }
            providerMime = getContext().getContentResolver().getType(uri);
            extractor.setDataSource(getContext(), uri, null);
            for (int i = 0; i < extractor.getTrackCount(); i++) {
                MediaFormat format = extractor.getTrackFormat(i);
                String mime = format.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    codecMime = mime;
                    audioFormat = format;
                    break;
                }
            }
            if (audioFormat == null || codecMime == null) return null;

            boolean tagsAvailable = false;
            try {
                retriever.setDataSource(getContext(), uri);
                tagsAvailable = true;
            } catch (RuntimeException ignored) {
                // MediaExtractor can still identify/play tracks whose tags are not supported here.
            }
            String title = tagsAvailable ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_TITLE) : null;
            String artist = tagsAvailable ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_ARTIST) : null;
            String album = tagsAvailable ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_ALBUM) : null;
            String genre = tagsAvailable ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_GENRE) : null;
            String date = tagsAvailable ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_DATE) : null;
            String trackNumberValue = tagsAvailable
                    ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER)
                    : null;
            String durationValue = tagsAvailable
                    ? metadata(retriever, MediaMetadataRetriever.METADATA_KEY_DURATION)
                    : null;
            long durationMs = parseLong(durationValue);
            if (durationMs <= 0 && audioFormat.containsKey(MediaFormat.KEY_DURATION)) {
                durationMs = audioFormat.getLong(MediaFormat.KEY_DURATION) / 1000;
            }
            if (title == null || title.trim().isEmpty()) title = displayName;
            if (artist == null || artist.trim().isEmpty()) artist = "Unknown Artist";
            if (album == null || album.trim().isEmpty()) album = "Unknown Album";
            int releaseYear = parseYear(date);
            int trackNumber = parseTrackNumber(trackNumberValue);

            int sampleRate = intValue(audioFormat, MediaFormat.KEY_SAMPLE_RATE);
            int channels = intValue(audioFormat, MediaFormat.KEY_CHANNEL_COUNT);
            int bitrate = intValue(audioFormat, MediaFormat.KEY_BIT_RATE);
            int bitDepth = pcmBitDepth(audioFormat);
            String id = "android-local:" + sha256(uri.toString());

            track.put("id", id);
            track.put("uri", uri.toString());
            track.put("title", title);
            track.put("artist", artist);
            track.put("album", album);
            track.put("genre", genre == null ? JSONObject.NULL : genre);
            track.put("releaseYear", releaseYear > 0 ? releaseYear : JSONObject.NULL);
            track.put("trackNumber", trackNumber > 0 ? trackNumber : JSONObject.NULL);
            track.put("durationSec", durationMs > 0 ? durationMs / 1000.0 : JSONObject.NULL);
            track.put("codecMimeType", codecMime);
            track.put("codec", codecName(codecMime));
            track.put("sourceMimeType", providerMime == null ? JSONObject.NULL : providerMime);
            track.put("sampleRateHz", sampleRate > 0 ? sampleRate : JSONObject.NULL);
            track.put("channels", channels > 0 ? channels : JSONObject.NULL);
            track.put("bitrateBps", bitrate > 0 ? bitrate : JSONObject.NULL);
            track.put("bitDepth", bitDepth > 0 ? bitDepth : JSONObject.NULL);
            track.put("fileSizeBytes", fileSize > 0 ? fileSize : JSONObject.NULL);
            track.put("isLossless", "audio/flac".equals(codecMime)
                    || "audio/alac".equals(codecMime)
                    || "audio/raw".equals(codecMime));
            track.put("accessStatus", "available");
            track.put("metadataReaderAvailable", tagsAvailable);
            track.put("artworkUrl", tagsAvailable ? embeddedArtwork(retriever) : "");
            return track;
        } finally {
            extractor.release();
            retriever.release();
        }
    }

    private String embeddedArtwork(MediaMetadataRetriever retriever) {
        byte[] image;
        try {
            image = retriever.getEmbeddedPicture();
        } catch (RuntimeException error) {
            return "";
        }
        if (image == null || image.length == 0 || image.length > 256 * 1024) return "";
        String mime = "image/jpeg";
        if (image.length >= 8 && (image[0] & 0xff) == 0x89 && image[1] == 'P' && image[2] == 'N' && image[3] == 'G') {
            mime = "image/png";
        } else if (image.length >= 3 && (image[0] & 0xff) == 0xff && (image[1] & 0xff) == 0xd8) {
            mime = "image/jpeg";
        } else if (image.length >= 12 && image[0] == 'R' && image[1] == 'I' && image[2] == 'F' && image[3] == 'F') {
            mime = "image/webp";
        } else {
            return "";
        }
        return "data:" + mime + ";base64," + Base64.encodeToString(image, Base64.NO_WRAP);
    }

    private static String metadata(MediaMetadataRetriever retriever, int key) {
        try {
            return retriever.extractMetadata(key);
        } catch (RuntimeException error) {
            return null;
        }
    }

    private static long parseLong(String value) {
        if (value == null) return 0;
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException error) {
            return 0;
        }
    }

    private static int parseYear(String value) {
        if (value == null || value.length() < 4) return 0;
        try {
            return Integer.parseInt(value.substring(0, 4));
        } catch (NumberFormatException error) {
            return 0;
        }
    }

    private static int parseTrackNumber(String value) {
        if (value == null) return 0;
        int separator = value.indexOf('/');
        String number = separator >= 0 ? value.substring(0, separator) : value;
        try {
            return Integer.parseInt(number.trim());
        } catch (NumberFormatException error) {
            return 0;
        }
    }

    private static int intValue(MediaFormat format, String key) {
        return format.containsKey(key) ? format.getInteger(key) : 0;
    }

    private static int pcmBitDepth(MediaFormat format) {
        if (!"audio/raw".equals(format.getString(MediaFormat.KEY_MIME))) return 0;
        int encoding = format.containsKey("pcm-encoding") ? format.getInteger("pcm-encoding") : 0;
        if (encoding == 3) return 8;
        if (encoding == 2) return 16;
        if (encoding == 21) return 24;
        if (encoding == 22 || encoding == 4) return 32;
        return 0;
    }

    private static String codecName(String mime) {
        if ("audio/flac".equals(mime)) return "FLAC";
        if ("audio/alac".equals(mime)) return "ALAC";
        if ("audio/raw".equals(mime)) return "PCM";
        if ("audio/mpeg".equals(mime)) return "MP3";
        if ("audio/mp4a-latm".equals(mime)) return "AAC";
        if ("audio/vorbis".equals(mime)) return "Vorbis";
        if ("audio/opus".equals(mime)) return "Opus";
        return mime;
    }

    private static String sha256(String value) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes("UTF-8"));
        StringBuilder result = new StringBuilder(digest.length * 2);
        for (byte item : digest) result.append(String.format("%02x", item));
        return result.toString();
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(PREFERENCES, android.content.Context.MODE_PRIVATE);
    }

    private static JSObject response(JSONArray tracks, boolean cancelled, int skippedUnsupported) {
        JSObject result = new JSObject();
        result.put("tracks", JSArray.from(tracks));
        result.put("cancelled", cancelled);
        result.put("skippedUnsupported", skippedUnsupported);
        return result;
    }

    private static final class ScanResult {
        final JSONArray tracks;
        final int skippedUnsupported;

        ScanResult(JSONArray tracks, int skippedUnsupported) {
            this.tracks = tracks;
            this.skippedUnsupported = skippedUnsupported;
        }
    }

    private static final class LibraryAccessException extends RuntimeException {
        LibraryAccessException(Exception cause) {
            super(cause);
        }
    }
}
