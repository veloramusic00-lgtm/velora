package music.velora.android;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(VeloraPlaybackPlugin.class);
        registerPlugin(VeloraLocalLibraryPlugin.class);
        registerPlugin(VeloraDownloadPlugin.class);
        registerPlugin(VeloraDevicePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
