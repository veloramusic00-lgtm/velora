# VELORA Phase 02 — Audio Formats & Binary Header Inspection

## Priority Formats Supported

| Format | Header / Signature Parsing (`audioMetadata.ts`) | Native Browser Runtime Probe | Lossless Classification |
|---|---|---|---|
| FLAC | `fLaC` + `STREAMINFO` (sample rate, bit depth, channels, total samples) | `audio/flac; codecs="flac"` | Yes |
| WAV | `RIFF` + `WAVE` + `fmt ` / `data` chunks (PCM format, channels, rate, bits, duration) | `audio/wav; codecs="1"` | Yes |
| ALAC | ISO BMFF `ftyp` + nested `alac` atom probe | `audio/mp4; codecs="alac"` | Yes (where browser decodes ALAC) |
| MP3 | `ID3` + MPEG frame sync (`0xFF 0xE0`), layer/version/bitrate/rate tables | `audio/mpeg` | No |
| AAC | ADTS sync (`0xFF 0xF0`) or MP4 `mp4a` atom | `audio/aac` | No |
| M4A | ISO BMFF (`ftyp` `M4A ` / `mp42` / `isom`), inspects `alac` vs `mp4a` atoms | `audio/mp4; codecs="mp4a.40.2"` | Depends on codec (`ALAC` vs `AAC`) |
| OGG | `OggS` page + `vorbis` / `OpusHead` packet headers | `audio/ogg; codecs="vorbis"` | No |
| Opus | `OggS` + `OpusHead` (48 kHz internal decode, pre-skip, channel count) | `audio/ogg; codecs="opus"` / `audio/webm; codecs="opus"` | No |

## Codec Probing Rules

- `CodecSupport.ts` dynamically creates a probe `<audio>` element and records `.canPlayType(...)` results (`probably`, `maybe`, `unsupported`) for the active browser engine.
- Compressed codecs (`MP3`, `AAC`, `OGG`, `Opus`) are never promoted with `Lossless` badges.
- When binary header magic cannot be matched (e.g. truncated or exotic container), VELORA marks `verifiedBySignature: false` and leaves unverified sample rate/bit depth fields as `Unknown`.
