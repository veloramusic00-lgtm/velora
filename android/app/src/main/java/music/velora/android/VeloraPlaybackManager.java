package music.velora.android;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.analytics.AnalyticsListener;
import androidx.media3.session.MediaSession;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

public class VeloraPlaybackManager {
    public interface StateListener {
        void onStateChanged(Map<String, Object> state);
        void onError(String code, String message, boolean recoverable);
        void onNext();
        void onPrevious();
        void onOutputDevicesChanged();
    }

    private static VeloraPlaybackManager instance;

    public static synchronized VeloraPlaybackManager getInstance() {
        if (instance == null) instance = new VeloraPlaybackManager();
        return instance;
    }

    private ExoPlayer player;
    private MediaSession mediaSession;
    private final List<VeloraTrack> queue = new ArrayList<>();
    private final Map<String, VeloraTrack> tracksById = new HashMap<>();
    private final List<StateListener> listeners = new CopyOnWriteArrayList<>();
    private AudioManager audioManager;
    private AudioDeviceCallback audioDeviceCallback;
    private String sourceContainer;
    private String sourceCodec;
    private String sourceCodecMime;
    private String decoderName;
    private int sourceSampleRateHz;
    private int sourceBitDepthBits;
    private int sourceChannelCount;
    private int sourceBitrateBps;
    private long releasedPositionMs;
    private int releasedMediaItemIndex;
    private boolean resumeAfterRelease;
    private boolean puristMode;
    private float requestedPlaybackRate = 1f;
    private String lastErrorCode;
    private String lastErrorMessage;
    private boolean lastErrorRecoverable = true;
    private boolean handledEndOfQueue;
    private int lastMediaItemIndex = -1;

    private VeloraPlaybackManager() {}

    public synchronized void initialize(Context context) {
        if (player != null) return;
        Context appContext = context.getApplicationContext();
        audioManager = (AudioManager) appContext.getSystemService(Context.AUDIO_SERVICE);

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.CONTENT_TYPE_MUSIC)
                .build();

        player = new ExoPlayer.Builder(appContext)
                .setAudioAttributes(audioAttributes, true)
                .setHandleAudioBecomingNoisy(true)
                .build();

        mediaSession = new MediaSession.Builder(appContext, player)
                .setId("VeloraMediaSession")
                .build();

        player.addAnalyticsListener(new AnalyticsListener() {
            @Override
            public void onAudioInputFormatChanged(
                    EventTime eventTime,
                    Format format,
                    @Nullable androidx.media3.exoplayer.DecoderReuseEvaluation decoderReuseEvaluation
            ) {
                synchronized (VeloraPlaybackManager.this) {
                    sourceContainer = format.containerMimeType;
                    sourceCodecMime = format.sampleMimeType;
                    sourceCodec = VeloraAudioDiagnostics.codecName(format.sampleMimeType);
                    sourceSampleRateHz = format.sampleRate;
                    sourceChannelCount = format.channelCount;
                    sourceBitrateBps = format.averageBitrate;
                    sourceBitDepthBits = VeloraAudioDiagnostics.pcmBitDepth(format.pcmEncoding);
                }
                publishState();
            }

            @Override
            public void onAudioDecoderInitialized(
                    EventTime eventTime,
                    String decoder,
                    long initializedTimestampMs,
                    long initializationDurationMs
            ) {
                synchronized (VeloraPlaybackManager.this) {
                    decoderName = decoder;
                }
                publishState();
            }
        });

        player.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                publishState();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                publishState();
                if (playbackState == Player.STATE_ENDED && !handledEndOfQueue) {
                    handledEndOfQueue = true;
                    publishNext();
                }
            }

            @Override
            public void onPositionDiscontinuity(
                    Player.PositionInfo oldPosition,
                    Player.PositionInfo newPosition,
                    int reason
            ) {
                publishState();
            }

            @Override
            public void onMediaItemTransition(MediaItem mediaItem, int reason) {
                int currentIndex = player.getCurrentMediaItemIndex();
                int previousIndex = lastMediaItemIndex;
                lastMediaItemIndex = currentIndex;
                handledEndOfQueue = false;
                clearSourceQuality();
                publishState();
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
                    publishNext();
                } else if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK &&
                        previousIndex >= 0 && currentIndex != previousIndex) {
                    if (currentIndex > previousIndex) publishNext();
                    else publishPrevious();
                }
            }

            @Override
            public void onPlaybackParametersChanged(androidx.media3.common.PlaybackParameters playbackParameters) {
                publishState();
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                synchronized (VeloraPlaybackManager.this) {
                    lastErrorCode = "NATIVE_PLAYBACK_" + error.errorCode;
                    lastErrorMessage = error.getMessage() == null
                            ? "Native playback failed."
                            : error.getMessage();
                    lastErrorRecoverable =
                            error.errorCode != PlaybackException.ERROR_CODE_UNSUPPORTED_FORMAT;
                }
                for (StateListener listener : new ArrayList<>(listeners)) {
                    listener.onError(
                            lastErrorCode,
                            lastErrorMessage,
                            lastErrorRecoverable
                    );
                }
                publishState();
            }
        });

        if (audioManager != null) {
            audioDeviceCallback = new AudioDeviceCallback() {
                @Override
                public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
                    notifyOutputDevicesChanged();
                }

                @Override
                public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
                    notifyOutputDevicesChanged();
                }
            };
            audioManager.registerAudioDeviceCallback(audioDeviceCallback, new Handler(Looper.getMainLooper()));
        }

        if (!queue.isEmpty()) {
            List<MediaItem> mediaItems = buildMediaItems(queue);
            int currentIndex = Math.min(releasedMediaItemIndex, mediaItems.size() - 1);
            player.setMediaItems(mediaItems, currentIndex, releasedPositionMs);
            player.prepare();
            if (resumeAfterRelease) player.play();
            resumeAfterRelease = false;
            publishState();
        }
    }

    public MediaSession getMediaSession() {
        return mediaSession;
    }

    public ExoPlayer getPlayer() {
        return player;
    }

    public void addListener(StateListener listener) {
        if (!listeners.contains(listener)) listeners.add(listener);
        listener.onStateChanged(getState());
    }

    public void removeListener(StateListener listener) {
        listeners.remove(listener);
    }

    public synchronized void setQueue(List<VeloraTrack> tracks, String currentTrackId) {
        List<VeloraTrack> validTracks = new ArrayList<>();
        for (VeloraTrack track : tracks) {
            if (track != null && isValidTrack(track)) validTracks.add(track);
        }
        initializeTracks(validTracks);
        if (player == null) return;
        List<MediaItem> mediaItems = buildMediaItems(validTracks);
        int currentIndex = 0;
        for (int i = 0; i < validTracks.size(); i++) {
            if (validTracks.get(i).id.equals(currentTrackId)) currentIndex = i;
        }
        clearPlaybackError();
        clearSourceQuality();
        handledEndOfQueue = false;
        if (mediaItems.isEmpty()) {
            player.clearMediaItems();
            publishState();
            return;
        }
        player.setMediaItems(mediaItems, currentIndex, 0);
        player.prepare();
        publishState();
    }

    public synchronized boolean loadTrack(VeloraTrack track, boolean autoplay, long startPositionMs) {
        if (player == null || !isValidTrack(track)) return false;

        initializeTracks(java.util.Collections.singletonList(track));
        clearPlaybackError();
        clearSourceQuality();
        handledEndOfQueue = false;
        player.setMediaItem(buildMediaItem(track), Math.max(0, startPositionMs));
        player.prepare();
        if (autoplay) {
            player.play();
        } else {
            player.pause();
        }
        publishState();
        return true;
    }

    public synchronized boolean appendQueue(List<VeloraTrack> tracks, String expectedCurrentTrackId) {
        if (player == null || player.getCurrentMediaItem() == null ||
                !player.getCurrentMediaItem().mediaId.equals(expectedCurrentTrackId)) {
            return false;
        }
        List<MediaItem> additions = new ArrayList<>();
        for (VeloraTrack track : tracks) {
            if (!isValidTrack(track) || tracksById.containsKey(track.id)) continue;
            queue.add(track);
            tracksById.put(track.id, track);
            additions.add(buildMediaItem(track));
        }
        if (!additions.isEmpty()) {
            player.addMediaItems(player.getMediaItemCount(), additions);
            publishState();
        }
        return true;
    }

    public void play() {
        if (player != null) player.play();
    }

    public void pause() {
        if (player != null) player.pause();
    }

    public void stop() {
        if (player != null) {
            player.pause();
            player.stop();
            player.clearMediaItems();
        }
        synchronized (this) {
            queue.clear();
            tracksById.clear();
            clearPlaybackError();
            clearSourceQuality();
        }
        publishState();
    }

    public void seekTo(long positionSec) {
        if (player == null) return;
        long boundedSeconds = Math.max(0, Math.min(positionSec, Long.MAX_VALUE / 1000L));
        long positionMs = boundedSeconds * 1000L;
        long durationMs = player.getDuration();
        if (durationMs >= 0) positionMs = Math.min(positionMs, durationMs);
        player.seekTo(positionMs);
    }

    public synchronized void setPlaybackRate(float rate) {
        if (player == null) return;
        float clamped = Math.max(0.5f, Math.min(2.0f, rate));
        requestedPlaybackRate = clamped;
        player.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(
                VeloraAudioDiagnostics.playbackRateForPuristMode(puristMode, requestedPlaybackRate)
        ));
    }

    public synchronized void setPuristMode(boolean enabled) {
        puristMode = enabled;
        if (player != null) {
            player.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(
                    VeloraAudioDiagnostics.playbackRateForPuristMode(puristMode, requestedPlaybackRate)
            ));
        }
        publishState();
    }

    public void setVolume(float volume) {
        if (player == null) return;
        player.setVolume(Math.max(0f, Math.min(1f, volume)));
    }

    public void next() {
        if (player == null) return;
        if (player.hasNextMediaItem()) player.seekToNextMediaItem();
        else publishNext();
    }

    public void previous() {
        if (player == null) return;
        if (player.hasPreviousMediaItem()) player.seekToPreviousMediaItem();
        else publishPrevious();
    }

    public synchronized void release() {
        if (player != null) {
            releasedPositionMs = Math.max(0, player.getCurrentPosition());
            releasedMediaItemIndex = Math.max(0, player.getCurrentMediaItemIndex());
            resumeAfterRelease = player.isPlaying();
        }
        if (audioManager != null && audioDeviceCallback != null) {
            audioManager.unregisterAudioDeviceCallback(audioDeviceCallback);
            audioDeviceCallback = null;
        }
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
        audioManager = null;
    }

    public synchronized org.json.JSONObject getAudioDiagnostics(Context context) {
        return VeloraAudioDiagnostics.getDiagnostics(
                context,
                player,
                getSourceQuality(),
                puristMode
        );
    }

    private void initializeTracks(List<VeloraTrack> tracks) {
        queue.clear();
        tracksById.clear();
        queue.addAll(tracks);
        for (VeloraTrack track : tracks) tracksById.put(track.id, track);
    }

    private boolean isValidStreamUrl(String streamUrl) {
        if (streamUrl == null) return false;
        try {
            Uri uri = Uri.parse(streamUrl);
            String scheme = uri.getScheme();
            if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                return uri.getHost() != null && !uri.getHost().isEmpty();
            }
            return ("file".equalsIgnoreCase(scheme) || "content".equalsIgnoreCase(scheme)) &&
                    uri.getPath() != null && !uri.getPath().isEmpty();
        } catch (IllegalArgumentException ignored) {
            return false;
        }
    }

    private boolean isValidTrack(VeloraTrack track) {
        return track != null && track.id != null && !track.id.trim().isEmpty() &&
                isValidStreamUrl(track.streamUrl);
    }

    private List<MediaItem> buildMediaItems(List<VeloraTrack> tracks) {
        List<MediaItem> mediaItems = new ArrayList<>(tracks.size());
        for (VeloraTrack track : tracks) mediaItems.add(buildMediaItem(track));
        return mediaItems;
    }

    private MediaItem buildMediaItem(VeloraTrack track) {
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
                .setTitle(track.title)
                .setArtist(track.artist)
                .setAlbumTitle(track.album)
                .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC);
        if (track.artworkUrl != null) {
            try {
                metadata.setArtworkUri(Uri.parse(track.artworkUrl));
            } catch (Exception ignored) {}
        }
        return new MediaItem.Builder()
                .setMediaId(track.id)
                .setUri(Uri.parse(track.streamUrl))
                .setMediaMetadata(metadata.build())
                .setMimeType(track.mimeType)
                .build();
    }

    public Map<String, Object> getState() {
        return getStateSnapshot();
    }

    private void publishState() {
        Map<String, Object> state = getStateSnapshot();
        for (StateListener listener : listeners) listener.onStateChanged(state);
    }

    private void publishNext() {
        for (StateListener listener : listeners) listener.onNext();
    }

    private void publishPrevious() {
        for (StateListener listener : listeners) listener.onPrevious();
    }

    private synchronized Map<String, Object> getStateSnapshot() {
        Map<String, Object> state = new HashMap<>();
        boolean hasPlayer = player != null;
        int playbackState = hasPlayer ? player.getPlaybackState() : Player.STATE_IDLE;
        boolean isPlaying = hasPlayer && player.isPlaying();
        String status = "idle";
        if (lastErrorCode != null) status = "error";
        else if (playbackState == Player.STATE_READY) status = isPlaying ? "playing" : "paused";
        else if (playbackState == Player.STATE_BUFFERING) status = "buffering";
        else if (playbackState == Player.STATE_ENDED) status = "ended";
        else if (playbackState == Player.STATE_IDLE && hasPlayer &&
                player.getCurrentMediaItem() != null) status = "loading";

        MediaItem current = hasPlayer ? player.getCurrentMediaItem() : null;
        long durationMs = hasPlayer ? player.getDuration() : -1;
        long positionMs = hasPlayer ? player.getCurrentPosition() : 0;
        long bufferedMs = hasPlayer ? player.getBufferedPosition() : 0;
        state.put("status", status);
        state.put("trackId", current == null ? null : current.mediaId);
        List<String> queueIds = new ArrayList<>();
        if (hasPlayer) {
            for (int i = 0; i < player.getMediaItemCount(); i++) {
                queueIds.add(player.getMediaItemAt(i).mediaId);
            }
        }
        state.put("queueTrackIds", queueIds);
        state.put("currentTimeSec", positionMs >= 0 ? positionMs / 1000.0 : 0);
        state.put("durationSec", durationMs >= 0 ? durationMs / 1000.0 : 0);
        state.put("bufferedEndSec", bufferedMs >= 0 ? bufferedMs / 1000.0 : 0);
        state.put("playbackRate", hasPlayer ? player.getPlaybackParameters().speed : 1.0f);
        state.put("isPlaying", isPlaying);
        state.put("isLoading", playbackState == Player.STATE_BUFFERING || status.equals("loading"));
        state.put("isBuffering", playbackState == Player.STATE_BUFFERING);
        state.put("errorCode", lastErrorCode);
        state.put("errorMessage", lastErrorMessage);
        state.put("errorRecoverable", lastErrorRecoverable);
        state.put("sourceQuality", getSourceQuality());
        state.put("puristMode", puristMode);
        return state;
    }

    private synchronized Map<String, Object> getSourceQuality() {
        Map<String, Object> source = new HashMap<>();
        source.put("container", sourceContainer);
        source.put("codec", sourceCodec);
        source.put("codecMimeType", sourceCodecMime);
        source.put("decoder", decoderName);
        source.put("sampleRateHz", sourceSampleRateHz > 0 ? sourceSampleRateHz : null);
        source.put("bitDepth", sourceBitDepthBits > 0 ? sourceBitDepthBits : null);
        source.put("channels", sourceChannelCount > 0 ? sourceChannelCount : null);
        source.put("bitrateBps", sourceBitrateBps > 0 ? sourceBitrateBps : null);
        long durationMs = player == null ? -1 : player.getDuration();
        source.put("durationSec", durationMs >= 0 ? durationMs / 1000.0 : null);
        source.put("evidence", sourceCodecMime == null
                ? "Unknown until Media3 parses the active stream."
                : "Media3 input Format; container and codec values are reported only when exposed by the extractor.");
        return source;
    }

    private synchronized void clearSourceQuality() {
        sourceContainer = null;
        sourceCodec = null;
        sourceCodecMime = null;
        decoderName = null;
        sourceSampleRateHz = 0;
        sourceBitDepthBits = 0;
        sourceChannelCount = 0;
        sourceBitrateBps = 0;
    }

    private synchronized void clearPlaybackError() {
        lastErrorCode = null;
        lastErrorMessage = null;
        lastErrorRecoverable = true;
    }

    private void notifyOutputDevicesChanged() {
        for (StateListener listener : listeners) listener.onOutputDevicesChanged();
        publishState();
    }
}
