package music.velora.android;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaCodecInfo;
import android.media.MediaCodecList;
import android.os.Build;

import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.common.C;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

final class VeloraAudioDiagnostics {
    private static final CodecSpec[] CODEC_SPECS = {
            new CodecSpec("FLAC", "audio/flac", true, "FLAC"),
            new CodecSpec("ALAC", "audio/alac", true, "MP4 / M4A"),
            new CodecSpec("PCM (WAV)", "audio/raw", true, "WAV"),
            new CodecSpec("PCM (AIFF)", "audio/raw", false, "AIFF"),
            new CodecSpec("MP3", "audio/mpeg", true, "MP3"),
            new CodecSpec("AAC", "audio/mp4a-latm", true, "ADTS / MP4"),
            new CodecSpec("Vorbis", "audio/vorbis", true, "Ogg"),
            new CodecSpec("Opus", "audio/opus", true, "Ogg / WebM")
    };

    private VeloraAudioDiagnostics() {}

    static JSONObject getDiagnostics(
            Context context,
            ExoPlayer player,
            JSONObject sourceQuality,
            boolean puristMode
    ) {
        JSONObject result = new JSONObject();
        AudioManager audioManager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        JSONArray devices = new JSONArray();
        JSONArray activeRoute = new JSONArray();
        boolean usbConnected = false;

        if (audioManager != null) {
            for (AudioDeviceInfo device : audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                if (!device.isSink()) continue;
                boolean usb = isUsbDeviceType(device.getType());
                usbConnected |= usb;
                JSONObject entry = new JSONObject();
                put(entry, "id", device.getId());
                put(entry, "name", device.getProductName() == null ? "Unnamed audio device" : device.getProductName().toString());
                put(entry, "type", deviceTypeName(device.getType()));
                put(entry, "usb", usb);
                put(entry, "supportedSampleRatesHz", toJsonArray(device.getSampleRates()));
                put(entry, "supportedChannelCounts", toJsonArray(device.getChannelCounts()));
                put(entry, "supportedEncodings", encodingNames(device.getEncodings()));
                devices.put(entry);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                android.media.AudioAttributes attributes = new android.media.AudioAttributes.Builder()
                        .setUsage(android.media.AudioAttributes.USAGE_MEDIA)
                        .setContentType(android.media.AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build();
                for (AudioDeviceInfo device : audioManager.getDevicesForAttributes(attributes)) {
                    JSONObject route = new JSONObject();
                    put(route, "id", device.getId());
                    put(route, "name", device.getProductName() == null ? "Unnamed audio device" : device.getProductName().toString());
                    put(route, "type", deviceTypeName(device.getType()));
                    put(route, "usb", isUsbDeviceType(device.getType()));
                    activeRoute.put(route);
                }
            }
        }

        put(result, "sourceQuality", sourceQuality);
        put(result, "outputDevices", devices);
        put(result, "activeOutputRoute", activeRoute);
        put(result, "activeRouteKnown", Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU);
        put(result, "usbAudioDeviceConnected", usbConnected);
        put(result, "audioSessionId", player == null ? -1 : player.getAudioSessionId());
        int nativeRate = AudioTrack.getNativeOutputSampleRate(AudioManager.STREAM_MUSIC);
        put(result, "audioTrackNativeOutputSampleRateHz", nativeRate > 0 ? nativeRate : JSONObject.NULL);
        int minBufferBytes = nativeRate > 0
                ? AudioTrack.getMinBufferSize(
                        nativeRate,
                        AudioFormat.CHANNEL_OUT_STEREO,
                        AudioFormat.ENCODING_PCM_16BIT
                )
                : -1;
        put(result, "audioTrackSystemDefaultStereoPcm16MinBufferBytes",
                minBufferBytes >= 0 ? minBufferBytes : JSONObject.NULL);
        put(result, "currentOutputSampleRateHz", JSONObject.NULL);
        put(result, "currentOutputConfiguration", "Not exposed by Media3/Android AudioTrack APIs.");
        put(result, "puristMode", puristMode);
        put(result, "outputPath", "Media3 ExoPlayer -> Android AudioTrack -> Android audio policy / AudioFlinger");
        put(result, "exclusiveOutputSupported", false);
        put(result, "bitPerfectVerified", false);
        put(result, "resamplingLimitation",
                "The AudioTrack native rate is a platform capability, not the active stream output rate. Android may resample or mix this stream.");
        put(result, "usbRouting",
                "USB audio devices are observed and Android routes automatically. Media3 does not expose a reliable per-device or exclusive USB route selector.");
        put(result, "codecs", getCodecCapabilities());
        put(result, "puristLimitations", new JSONArray(Collections.singletonList(
                "Purist Mode disables VELORA DSP and forces playback speed to 1x; Android system mixing, routing and resampling remain outside application control."
        )));
        return result;
    }

    static JSONArray getCodecCapabilities() {
        JSONArray result = new JSONArray();
        MediaCodecInfo[] codecs = new MediaCodecList(MediaCodecList.ALL_CODECS).getCodecInfos();
        for (CodecSpec spec : CODEC_SPECS) {
            List<String> decoderNames = new ArrayList<>();
            for (MediaCodecInfo codec : codecs) {
                if (codec.isEncoder()) continue;
                for (String supportedType : codec.getSupportedTypes()) {
                    if (spec.mimeType.equalsIgnoreCase(supportedType)) {
                        decoderNames.add(codec.getName());
                        break;
                    }
                }
            }

            JSONObject entry = new JSONObject();
            put(entry, "format", spec.label);
            put(entry, "codecMimeType", spec.mimeType);
            put(entry, "media3ContainerExtractorAvailable", spec.extractorAvailable);
            put(entry, "container", spec.container);
            put(entry, "platformDecoderAvailable", !decoderNames.isEmpty());
            put(entry, "platformDecoderNames", new JSONArray(decoderNames));
            put(entry, "evidence", "Android MediaCodecList decoder enumeration; Media3 default extractor availability is reported separately.");
            result.put(entry);
        }
        return result;
    }

    static boolean media3ExtractorAvailable(String format) {
        for (CodecSpec spec : CODEC_SPECS) {
            if (spec.label.equalsIgnoreCase(format)) return spec.extractorAvailable;
        }
        return false;
    }

    static float playbackRateForPuristMode(boolean enabled, float requestedRate) {
        return enabled ? 1f : requestedRate;
    }

    static String codecName(String mimeType) {
        if (mimeType == null) return null;
        switch (mimeType.toLowerCase(java.util.Locale.ROOT)) {
            case "audio/flac": return "FLAC";
            case "audio/alac": return "ALAC";
            case "audio/raw": return "PCM";
            case "audio/mpeg": return "MP3";
            case "audio/mp4a-latm": return "AAC";
            case "audio/vorbis": return "Vorbis";
            case "audio/opus": return "Opus";
            default: return mimeType;
        }
    }

    static int pcmBitDepth(int pcmEncoding) {
        if (pcmEncoding == C.ENCODING_PCM_8BIT) return 8;
        if (pcmEncoding == C.ENCODING_PCM_16BIT) return 16;
        if (pcmEncoding == C.ENCODING_PCM_24BIT) return 24;
        if (pcmEncoding == C.ENCODING_PCM_32BIT || pcmEncoding == C.ENCODING_PCM_FLOAT) return 32;
        return 0;
    }

    static boolean isUsbDeviceType(int type) {
        return type == AudioDeviceInfo.TYPE_USB_DEVICE || type == AudioDeviceInfo.TYPE_USB_HEADSET;
    }

    private static JSONArray toJsonArray(int[] values) {
        JSONArray result = new JSONArray();
        if (values != null) for (int value : values) result.put(value);
        return result;
    }

    private static JSONArray encodingNames(int[] encodings) {
        JSONArray result = new JSONArray();
        if (encodings != null) {
            for (int encoding : encodings) result.put(encodingName(encoding));
        }
        return result;
    }

    private static String encodingName(int encoding) {
        if (encoding == AudioFormat.ENCODING_PCM_8BIT) return "PCM 8-bit";
        if (encoding == AudioFormat.ENCODING_PCM_16BIT) return "PCM 16-bit";
        if (encoding == AudioFormat.ENCODING_PCM_24BIT_PACKED) return "PCM 24-bit";
        if (encoding == AudioFormat.ENCODING_PCM_32BIT) return "PCM 32-bit";
        if (encoding == AudioFormat.ENCODING_PCM_FLOAT) return "PCM float";
        return "Encoding " + encoding;
    }

    private static String deviceTypeName(int type) {
        if (type == AudioDeviceInfo.TYPE_USB_DEVICE) return "USB device";
        if (type == AudioDeviceInfo.TYPE_USB_HEADSET) return "USB headset";
        if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) return "Bluetooth A2DP";
        if (type == AudioDeviceInfo.TYPE_BLE_HEADSET) return "Bluetooth LE headset";
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES) return "Wired headphones";
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET) return "Wired headset";
        if (type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) return "Built-in speaker";
        if (type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE) return "Built-in earpiece";
        return "Android audio device (" + type + ")";
    }

    private static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value == null ? JSONObject.NULL : value);
        } catch (org.json.JSONException error) {
            throw new IllegalStateException("Could not serialize Android audio diagnostics.", error);
        }
    }

    private static final class CodecSpec {
        final String label;
        final String mimeType;
        final boolean extractorAvailable;
        final String container;

        CodecSpec(String label, String mimeType, boolean extractorAvailable, String container) {
            this.label = label;
            this.mimeType = mimeType;
            this.extractorAvailable = extractorAvailable;
            this.container = container;
        }
    }
}
