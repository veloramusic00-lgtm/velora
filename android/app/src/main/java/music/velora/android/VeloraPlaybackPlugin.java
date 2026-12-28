package music.velora.android;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(name = "VeloraPlayback")
public class VeloraPlaybackPlugin extends Plugin {
    private final VeloraPlaybackManager.StateListener stateListener =
            new VeloraPlaybackManager.StateListener() {
                @Override
                public void onStateChanged(Map<String, Object> state) {
                    JSObject event = new JSObject();
                    for (Map.Entry<String, Object> entry : state.entrySet()) {
                        event.put(entry.getKey(), entry.getValue());
                    }
                    notifyListeners("veloraState", event);
                }

                @Override
                public void onError(String code, String message, boolean recoverable) {
                    JSObject event = new JSObject();
                    event.put("code", code);
                    event.put("message", message);
                    event.put("recoverable", recoverable);
                    notifyListeners("veloraError", event);
                }

                @Override
                public void onNext() {
                    notifyListeners("veloraNext", new JSObject());
                }

                @Override
                public void onPrevious() {
                    notifyListeners("veloraPrevious", new JSObject());
                }

                @Override
                public void onOutputDevicesChanged() {
                    notifyListeners("veloraOutputChanged", new JSObject());
                }
            };

    private VeloraPlaybackManager manager;

    @Override
    public void load() {
        manager = VeloraPlaybackManager.getInstance();
        manager.addListener(stateListener);
    }

    @Override
    protected void handleOnDestroy() {
        if (manager != null) manager.removeListener(stateListener);
        super.handleOnDestroy();
    }

    private void startPlaybackService() {
        Context context = getContext();
        Intent intent = new Intent(context, VeloraPlaybackService.class);
        context.startService(intent);
    }

    private VeloraPlaybackManager ensureManager() {
        if (manager == null) manager = VeloraPlaybackManager.getInstance();
        manager.initialize(getContext());
        return manager;
    }

    private static boolean isAllowedStreamUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if ("file".equalsIgnoreCase(scheme) || "content".equalsIgnoreCase(scheme)) {
            return uri.getPath() != null && !uri.getPath().trim().isEmpty();
        }
        String host = uri.getHost();
        if (host == null || host.trim().isEmpty()) return false;
        if (uri.getUserInfo() != null && !uri.getUserInfo().isEmpty()) return false;
        if ("https".equalsIgnoreCase(scheme)) return true;
        if ("http".equalsIgnoreCase(scheme)) {
            String normalizedHost = host.toLowerCase();
            return "localhost".equals(normalizedHost)
                    || "127.0.0.1".equals(normalizedHost)
                    || "10.0.2.2".equals(normalizedHost);
        }
        return false;
    }

    private static Map<String, String> extractRequestHeaders(JSONObject object) {
        JSONObject rawHeaders = object.optJSONObject("requestHeaders");
        if (rawHeaders == null) return null;
        Map<String, String> headers = new HashMap<>();
        Iterator<String> keys = rawHeaders.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (key == null) continue;
            String trimmedKey = key.trim();
            if (!("Authorization".equalsIgnoreCase(trimmedKey) || trimmedKey.regionMatches(true, 0, "X-", 0, 2))) {
                continue;
            }
            String value = rawHeaders.optString(key, "");
            if (value.isEmpty() || value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0) {
                continue;
            }
            headers.put(trimmedKey, value);
        }
        return headers.isEmpty() ? null : headers;
    }

    private VeloraTrack trackFromObject(JSONObject object) {
        if (object == null || !object.has("id") || object.isNull("id")) return null;
        String id = object.optString("id");
        if (id.trim().isEmpty()) return null;
        double durationSec = object.optDouble("durationSec", 0);
        long durationMs = Double.isFinite(durationSec) && durationSec > 0
                ? (long) (durationSec * 1000)
                : 0;
        String streamUrl = object.optString("streamUrl", null);
        if (streamUrl == null || streamUrl.trim().isEmpty()) return null;
        Uri uri = Uri.parse(streamUrl);
        if (!isAllowedStreamUri(uri)) {
            return null;
        }
        return new VeloraTrack(
                id,
                object.optString("title"),
                object.optString("artist"),
                object.optString("album"),
                object.optString("artworkUrl", null),
                streamUrl,
                durationMs,
                object.optString("mimeType", null),
                extractRequestHeaders(object)
        );
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        JSArray array = call.getArray("tracks");
        if (array == null) {
            call.reject("Native playback queue is missing.");
            return;
        }
        String currentTrackId = call.getString("currentTrackId");
        List<VeloraTrack> tracks = new ArrayList<>();
        try {
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    Object value = array.get(i);
                    if (value instanceof JSONObject) {
                        VeloraTrack track = trackFromObject((JSONObject) value);
                        if (track == null) {
                            call.reject("Native playback queue contains an invalid track.");
                            return;
                        }
                        tracks.add(track);
                    } else {
                        call.reject("Native playback queue contains an invalid item.");
                        return;
                    }
                }
            }
        } catch (Exception error) {
            call.reject("Invalid native playback queue.", error);
            return;
        }
        playbackManager.setQueue(tracks, currentTrackId);
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void appendQueue(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        JSArray array = call.getArray("tracks");
        String currentTrackId = call.getString("currentTrackId");
        List<VeloraTrack> tracks = new ArrayList<>();
        try {
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    Object value = array.get(i);
                    if (!(value instanceof JSONObject)) {
                        call.reject("Native playback queue contains an invalid item.");
                        return;
                    }
                    VeloraTrack track = trackFromObject((JSONObject) value);
                    if (track == null) {
                        call.reject("Native playback queue contains an invalid track.");
                        return;
                    }
                    tracks.add(track);
                }
            }
        } catch (Exception error) {
            call.reject("Invalid native playback queue.", error);
            return;
        }
        boolean accepted = playbackManager.appendQueue(tracks, currentTrackId);
        JSObject result = new JSObject();
        result.put("ok", accepted);
        call.resolve(result);
    }

    @PluginMethod
    public void load(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        JSObject trackObject = call.getObject("track");
        if (trackObject == null) {
            call.reject("Native playback track is missing.");
            return;
        }
        VeloraTrack track = trackFromObject(trackObject);
        if (track == null || track.streamUrl == null || track.streamUrl.trim().isEmpty()) {
            call.reject("Native playback URL is missing.");
            return;
        }
        startPlaybackService();
        Double position = call.getDouble("positionSec");
        Boolean autoplay = call.getBoolean("autoplay", true);
        long startPositionMs = position == null || !Double.isFinite(position)
                ? 0
                : Math.max(0, (long) (position * 1000));
        boolean ok = playbackManager.loadTrack(track, autoplay, startPositionMs);
        JSObject result = new JSObject();
        result.put("ok", ok);
        if (!ok) {
            call.reject("Native playback rejected the stream URL.");
            return;
        }
        call.resolve(result);
    }

    @PluginMethod
    public void play(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        startPlaybackService();
        playbackManager.play();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        ensureManager().pause();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        ensureManager().stop();
        getContext().stopService(new Intent(getContext(), VeloraPlaybackService.class));
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void seek(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        Double position = call.getDouble("positionSec");
        playbackManager.seekTo(position == null || !Double.isFinite(position)
                ? 0
                : (long) position.doubleValue());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void setPlaybackRate(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        Double rate = call.getDouble("rate");
        playbackManager.setPlaybackRate(rate == null || !Double.isFinite(rate) ? 1f : rate.floatValue());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        Double volume = call.getDouble("volume");
        playbackManager.setVolume(volume == null || !Double.isFinite(volume) ? 1f : volume.floatValue());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void setShuffle(PluginCall call) {
        ensureManager().setShuffleMode(Boolean.TRUE.equals(call.getBoolean("enabled")));
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void setRepeat(PluginCall call) {
        ensureManager().setRepeatMode(call.getString("mode", "off"));
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void next(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        startPlaybackService();
        playbackManager.next();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void previous(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        startPlaybackService();
        playbackManager.previous();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        VeloraPlaybackManager playbackManager = ensureManager();
        JSObject state = new JSObject();
        for (Map.Entry<String, Object> entry : playbackManager.getState().entrySet()) {
            state.put(entry.getKey(), entry.getValue());
        }
        call.resolve(state);
    }

    @PluginMethod
    public void setPuristMode(PluginCall call) {
        ensureManager().setPuristMode(Boolean.TRUE.equals(call.getBoolean("enabled")));
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getAudioDiagnostics(PluginCall call) {
        try {
            JSObject diagnostics = JSObject.fromJSONObject(
                    ensureManager().getAudioDiagnostics(getContext())
            );
            call.resolve(diagnostics);
        } catch (org.json.JSONException error) {
            call.reject("Could not serialize native audio diagnostics.", error);
        }
    }
}
