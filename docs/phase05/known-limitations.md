# Phase 05: Known Browser & Hardware Limitations

1. **Bit-Perfect & Hardware Clock Switching**: Web browsers mix audio at 32-bit float and resample through OS audio mixers (Windows WASAPI Shared / macOS CoreAudio / PipeWire). True WASAPI Exclusive or ASIO bit-perfect passthrough requires a native Tauri/Rust desktop host (`wasapi` + `symphonia`) outside the browser sandbox.
2. **Sample-Accurate Gapless Across Lossy Encodings**: Browser `<audio>` elements strip some container encoder delay metadata inconsistently across browsers; dual-deck `preload='auto'` handoff minimizes gaps cleanly within Web API constraints.
3. **Cross-Origin FFT Analysis**: Third-party streams lacking `Access-Control-Allow-Origin` headers fall back cleanly without `MediaElementAudioSource` crashes, though spectrum/EQ processing requires CORS-permitted or local/offline assets.
4. **ReplayGain Without Decoded File Access**: Remote streams without downloadable bytes or range headers cannot scan ID3v2/FLAC ReplayGain tags ahead of playback.
