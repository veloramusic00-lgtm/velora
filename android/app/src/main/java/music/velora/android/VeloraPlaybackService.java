package music.velora.android;

import android.content.Intent;

import androidx.annotation.Nullable;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

public class VeloraPlaybackService extends MediaSessionService {
    private VeloraPlaybackManager manager;

    @Override
    public void onCreate() {
        super.onCreate();
        manager = VeloraPlaybackManager.getInstance();
        manager.initialize(this);
        setMediaNotificationProvider(
                new DefaultMediaNotificationProvider.Builder(this)
                        .build()
        );
    }

    @Nullable
    @Override
    public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        return manager == null ? null : manager.getMediaSession();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        super.onStartCommand(intent, flags, startId);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (manager != null) manager.release();
        super.onDestroy();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        if (manager != null) {
            if (manager.getPlayer() == null || !manager.getPlayer().isPlaying()) {
                stopSelf();
            }
        }
        super.onTaskRemoved(rootIntent);
    }
}
