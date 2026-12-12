package music.velora.android;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import androidx.media3.common.C;

import android.media.AudioDeviceInfo;

import org.junit.Test;

public class VeloraAudioDiagnosticsTest {
    @Test
    public void reportsCodecNamesFromMedia3MimeTypes() {
        assertEquals("FLAC", VeloraAudioDiagnostics.codecName("audio/flac"));
        assertEquals("ALAC", VeloraAudioDiagnostics.codecName("audio/alac"));
        assertEquals("PCM", VeloraAudioDiagnostics.codecName("audio/raw"));
        assertEquals("MP3", VeloraAudioDiagnostics.codecName("audio/mpeg"));
        assertEquals("AAC", VeloraAudioDiagnostics.codecName("audio/mp4a-latm"));
        assertEquals("Vorbis", VeloraAudioDiagnostics.codecName("audio/vorbis"));
        assertEquals("Opus", VeloraAudioDiagnostics.codecName("audio/opus"));
        assertEquals("audio/unknown", VeloraAudioDiagnostics.codecName("audio/unknown"));
    }

    @Test
    public void doesNotInferCompressedSourceBitDepth() {
        assertEquals(16, VeloraAudioDiagnostics.pcmBitDepth(C.ENCODING_PCM_16BIT));
        assertEquals(24, VeloraAudioDiagnostics.pcmBitDepth(C.ENCODING_PCM_24BIT));
        assertEquals(32, VeloraAudioDiagnostics.pcmBitDepth(C.ENCODING_PCM_FLOAT));
        assertEquals(0, VeloraAudioDiagnostics.pcmBitDepth(C.ENCODING_INVALID));
    }

    @Test
    public void separatesMedia3ContainerExtractorsFromPlatformCodecs() {
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("FLAC"));
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("ALAC"));
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("PCM (WAV)"));
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("MP3"));
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("AAC"));
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("Vorbis"));
        assertTrue(VeloraAudioDiagnostics.media3ExtractorAvailable("Opus"));
        assertFalse(VeloraAudioDiagnostics.media3ExtractorAvailable("PCM (AIFF)"));
        assertFalse(VeloraAudioDiagnostics.media3ExtractorAvailable("Unknown"));
    }

    @Test
    public void detectsUsbRoutesAndForcesNeutralPuristPlaybackRate() {
        assertTrue(VeloraAudioDiagnostics.isUsbDeviceType(AudioDeviceInfo.TYPE_USB_DEVICE));
        assertTrue(VeloraAudioDiagnostics.isUsbDeviceType(AudioDeviceInfo.TYPE_USB_HEADSET));
        assertFalse(VeloraAudioDiagnostics.isUsbDeviceType(AudioDeviceInfo.TYPE_BUILTIN_SPEAKER));
        assertEquals(1f, VeloraAudioDiagnostics.playbackRateForPuristMode(true, 1.5f), 0f);
        assertEquals(1.5f, VeloraAudioDiagnostics.playbackRateForPuristMode(false, 1.5f), 0f);
    }
}
