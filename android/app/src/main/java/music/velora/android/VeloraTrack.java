package music.velora.android;

import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

public class VeloraTrack {
    public final String id;
    public final String title;
    public final String artist;
    public final String album;
    public final String artworkUrl;
    public final String streamUrl;
    public final long durationMs;
    public final String mimeType;
    public final Map<String, String> requestHeaders;

    public VeloraTrack(
            String id,
            String title,
            String artist,
            String album,
            String artworkUrl,
            String streamUrl,
            long durationMs,
            String mimeType
    ) {
        this(id, title, artist, album, artworkUrl, streamUrl, durationMs, mimeType, null);
    }

    public VeloraTrack(
            String id,
            String title,
            String artist,
            String album,
            String artworkUrl,
            String streamUrl,
            long durationMs,
            String mimeType,
            Map<String, String> requestHeaders
    ) {
        this.id = id;
        this.title = title == null ? "Unknown Track" : title;
        this.artist = artist == null ? "VELORA" : artist;
        this.album = album == null ? "" : album;
        this.artworkUrl = artworkUrl;
        this.streamUrl = streamUrl;
        this.durationMs = durationMs;
        this.mimeType = mimeType;
        this.requestHeaders = requestHeaders == null || requestHeaders.isEmpty()
                ? Collections.emptyMap()
                : Collections.unmodifiableMap(new HashMap<>(requestHeaders));
    }
}
