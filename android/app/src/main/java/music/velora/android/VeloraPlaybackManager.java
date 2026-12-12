package music.velora.android;

import android.content.Context;
import android.net.Uri;

import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class VeloraPlaybackManager {
    public interface StateListener {
        void onStateChanged(Map<String, Object> state);
        void onError(String code, String message, boolean recoverable);
        void onNext();
        void onPrevious();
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
    private final List<StateListener> listeners = new ArrayList<>();
    private long suppressTransitionUntilMs = 0;
    private boolean pendingNext = false;
    private boolean pendingPrevious = false;

    private VeloraPlaybackManager() {}

    public synchronized void initialize(Context context) {
        if (player != null) return;

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.CONTENT_TYPE_MUSIC)
                .build();

        player = new ExoPlayer.Builder(context.getApplicationContext())
                .setAudioAttributes(audioAttributes, true)
                .setHandleAudioBecomingNoisy(true)
                .build();

        mediaSession = new MediaSession.Builder(context.getApplicationContext(), player)
                .setId("VeloraMediaSession")
                .build();

        player.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                publishState();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                publishState();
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
                publishState();
                if (System.currentTimeMillis() >= suppressTransitionUntilMs) {
                    if (pendingNext) {
                        pendingNext = false;
                        publishNext();
                    } else if (pendingPrevious) {
                        pendingPrevious = false;
                        publishPrevious();
                    } else if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO ||
                            reason == Player.MEDIA_ITEM_TRANSITION_REASON_SEEK) {
                        publishNext();
                    }
                }
            }

            @Override
            public void onPlaybackParametersChanged(androidx.media3.common.PlaybackParameters playbackParameters) {
                publishState();
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                for (StateListener listener : new ArrayList<>(listeners)) {
                    listener.onError(
                            "NATIVE_PLAYBACK_" + error.errorCode,
                            error.getMessage() == null ? "Native playback failed." : error.getMessage(),
                            error.errorCode != PlaybackException.ERROR_CODE_UNSUPPORTED_FORMAT
                    );
                }
                publishState();
            }
        });
    }

    public MediaSession getMediaSession() {
        return mediaSession;
    }

    public ExoPlayer getPlayer() {
        return player;
    }

    public void addListener(StateListener listener) {
        listeners.add(listener);
        listener.onStateChanged(getState());
    }

    public void removeListener(StateListener listener) {
        listeners.remove(listener);
    }

    public synchronized void setQueue(List<VeloraTrack> tracks, String currentTrackId) {
        initializeTracks(tracks);
        if (player == null) return;
        player.clearMediaItems();
        List<MediaItem> mediaItems = new ArrayList<>();
        int currentIndex = 0;
        for (int i = 0; i < tracks.size(); i++) {
            VeloraTrack track = tracks.get(i);
            if (track.id.equals(currentTrackId)) currentIndex = i;
            mediaItems.add(buildMediaItem(track));
        }
        if (mediaItems.isEmpty()) return;
        player.setMediaItems(mediaItems, currentIndex, 0);
        player.prepare();
        publishState();
    }

    public synchronized boolean loadTrack(VeloraTrack track, boolean autoplay) {
        if (player == null) return false;
        if (!isValidStreamUrl(track.streamUrl)) return false;

        queue.add(track);
        tracksById.put(track.id, track);
        player.setMediaItem(buildMediaItem(track), 0);
        player.prepare();
        if (autoplay) player.play();
        publishState();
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
        publishState();
    }

    public void seekTo(long positionSec) {
        if (player != null) player.seekTo(Math.max(0, positionSec) * 1000L);
    }

    public void setPlaybackRate(float rate) {
        if (player == null) return;
        float clamped = Math.max(0.5f, Math.min(2.0f, rate));
        player.setPlaybackParameters(new androidx.media3.common.PlaybackParameters(clamped));
    }

    public void setVolume(float volume) {
        if (player == null) return;
        player.setVolume(Math.max(0f, Math.min(1f, volume)));
    }

    public void next() {
        pendingNext = true;
        suppressTransitionUntilMs = System.currentTimeMillis() + 1500;
        if (player != null) player.seekToNextMediaItem();
    }

    public void previous() {
        pendingPrevious = true;
        suppressTransitionUntilMs = System.currentTimeMillis() + 1500;
        if (player != null) player.seekToPreviousMediaItem();
    }

    public void release() {
        if (mediaSession != null) {
            mediaSession.release();
            mediaSession = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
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
            return "https".equalsIgnoreCase(scheme) ||
                    "http".equalsIgnoreCase(scheme) ||
                    "file".equalsIgnoreCase(scheme) ||
                    "content".equalsIgnoreCase(scheme);
        } catch (Exception ignored) {
            return false;
        }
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
        Map<String, Object> state = new HashMap<>();
        boolean hasPlayer = player != null;
        int playbackState = hasPlayer ? player.getPlaybackState() : Player.STATE_IDLE;
        boolean isPlaying = hasPlayer && player.isPlaying();
        String status = "idle";
        if (playbackState == Player.STATE_READY) status = isPlaying ? "playing" : "paused";
        if (playbackState == Player.STATE_BUFFERING) status = "buffering";
        if (playbackState == Player.STATE_ENDED) status = "ended";
        if (playbackState == Player.STATE_IDLE) status = "idle";

        MediaItem current = hasPlayer ? player.getCurrentMediaItem() : null;
        long durationMs = hasPlayer ? player.getDuration() : -1;
        long positionMs = hasPlayer ? player.getCurrentPosition() : 0;
        long bufferedMs = hasPlayer ? player.getBufferedPosition() : 0;

        state.put("status", status);
        state.put("trackId", current == null ? null : current.mediaId);
        state.put("currentTimeSec", positionMs >= 0 ? positionMs / 1000.0 : 0);
        state.put("durationSec", durationMs >= 0 ? durationMs / 1000.0 : 0);
        state.put("bufferedEndSec", bufferedMs >= 0 ? bufferedMs / 1000.0 : 0);
        state.put("playbackRate", hasPlayer ? player.getPlaybackParameters().speed : 1.0f);
        state.put("isPlaying", isPlaying);
        state.put("isLoading", playbackState == Player.STATE_BUFFERING);
        state.put("isBuffering", playbackState == Player.STATE_BUFFERING);
        state.put("errorCode", null);
        state.put("errorMessage", null);
        return state;
    }

    private void publishState() {
        Map<String, Object> state = getState();
        for (StateListener listener : new ArrayList<>(listeners)) {
            listener.onStateChanged(state);
        }
    }

    private void publishNext() {
        for (StateListener listener : new ArrayList<>(listeners)) listener.onNext();
    }

    private void publishPrevious() {
        for (StateListener listener : new ArrayList<>(listeners)) listener.onPrevious();
    }
}
