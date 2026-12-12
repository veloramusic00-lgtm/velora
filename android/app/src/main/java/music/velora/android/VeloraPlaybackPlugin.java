package music.velora.android;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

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
            };

    private VeloraPlaybackManager manager;

    @Override
    public void load() {
        manager = VeloraPlaybackManager.getInstance();
        manager.initialize(getContext());
        manager.addListener(stateListener);
        startPlaybackService();
        if (Build.VERSION.SDK_INT >= 33 &&
                getActivity() != null &&
                ContextCompat.checkSelfPermission(getContext(), "android.permission.POST_NOTIFICATIONS")
                        != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                    getActivity(),
                    new String[]{"android.permission.POST_NOTIFICATIONS"},
                    4101
            );
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (manager != null) manager.removeListener(stateListener);
        super.handleOnDestroy();
    }

    private void startPlaybackService() {
        Context context = getContext();
        Intent intent = new Intent(context, VeloraPlaybackService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    private VeloraTrack trackFromObject(JSONObject object) {
        if (object == null) return null;
        long durationMs = (long) (object.optDouble("durationSec", 0) * 1000);
        return new VeloraTrack(
                object.optString("id"),
                object.optString("title"),
                object.optString("artist"),
                object.optString("album"),
                object.optString("artworkUrl", null),
                object.optString("streamUrl"),
                durationMs,
                object.optString("mimeType", null)
        );
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        startPlaybackService();
        JSArray array = call.getArray("tracks");
        String currentTrackId = call.getString("currentTrackId");
        List<VeloraTrack> tracks = new ArrayList<>();
        try {
            if (array != null) {
                for (int i = 0; i < array.length(); i++) {
                    Object value = array.get(i);
                    if (value instanceof JSONObject) {
                        VeloraTrack track = trackFromObject((JSONObject) value);
                        if (track != null) tracks.add(track);
                    }
                }
            }
        } catch (Exception error) {
            call.reject("Invalid native playback queue.", error);
            return;
        }
        manager.setQueue(tracks, currentTrackId);
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void load(PluginCall call) {
        startPlaybackService();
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
        boolean ok = manager.loadTrack(track, true);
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
        manager.play();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        manager.pause();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        manager.stop();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void seek(PluginCall call) {
        Double position = call.getDouble("positionSec");
        manager.seekTo(position == null ? 0 : position.longValue());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void setPlaybackRate(PluginCall call) {
        Double rate = call.getDouble("rate");
        manager.setPlaybackRate(rate == null ? 1f : rate.floatValue());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        Double volume = call.getDouble("volume");
        manager.setVolume(volume == null ? 1f : volume.floatValue());
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void next(PluginCall call) {
        manager.next();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void previous(PluginCall call) {
        manager.previous();
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        JSObject state = new JSObject();
        for (Map.Entry<String, Object> entry : manager.getState().entrySet()) {
            state.put(entry.getKey(), entry.getValue());
        }
        call.resolve(state);
    }
}
