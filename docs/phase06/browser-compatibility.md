# Browser Compatibility Matrix (`Stage 13`)

| Feature / API | Chrome / Edge (Chromium) | Firefox | Safari (macOS / iOS) | VELORA Graceful Fallback |
|---|---|---|---|---|
| **Web Audio EQ / Parametric / Preamp / Spectrum** | Full support (`AudioContext`, 32-bit float) | Full support | Requires user-gesture `resume()` on first play | `AudioEngine` calls `ctx.resume()` on playback interaction; falls back cleanly to element volume if blocked. |
| **`HTMLAudioElement.setSinkId()` Device Routing** | Full support (HTTPS / localhost) | Limited / behind pref | Unsupported | `OutputCapabilities.ts` probes `setSinkId` support dynamically; falls back to OS default route + clear notice. |
| **Native Lossless Codecs (`FLAC`, `WAV`, `MP3`, `AAC`, `Opus`)** | Full (`ALAC` unsupported natively) | `FLAC`/`WAV`/`Opus`/`MP3`/`OGG` supported | `ALAC`/`AAC`/`FLAC`/`WAV`/`MP3` supported | `CodecSupport.ts` (`AudioCapabilities`) exposes real runtime `canPlayType()` results per codec. |
| **Directory Import (`webkitdirectory`)** | Full support | Full support | Partial on iOS | Standard multi-file `<input multiple>` picker remains primary alongside folder selection. |
| **IndexedDB Offline & Download Store** | Full support + `navigator.storage.estimate()` | Full support + estimate | Eviction-prone under low free space | Memory fallback for headless test contexts + explicit quota card on `/downloads` Storage Dashboard. |
| **MediaSession Controls** | Full support | Full support | Full support | Synced cleanly without throwing if unsupported in headless WebViews. |
