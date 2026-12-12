package music.velora.android;

public class VeloraTrack {
    public final String id;
    public final String title;
    public final String artist;
    public final String album;
    public final String artworkUrl;
    public final String streamUrl;
    public final long durationMs;
    public final String mimeType;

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
        this.id = id;
        this.title = title == null ? "Unknown Track" : title;
        this.artist = artist == null ? "VELORA" : artist;
        this.album = album == null ? "" : album;
        this.artworkUrl = artworkUrl;
        this.streamUrl = streamUrl;
        this.durationMs = durationMs;
        this.mimeType = mimeType;
    }
}
