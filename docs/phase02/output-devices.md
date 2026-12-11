# VELORA Phase 02 — Output Devices & Hardware Transparency

## Browser API Detection (`OutputCapabilities.ts` & `AudioCapabilities.ts`)

VELORA probes real browser capabilities at startup and on `navigator.mediaDevices` `devicechange` events:

- **`navigator.mediaDevices.enumerateDevices()`:** Enumerates `kind === 'audiooutput'` entries exposed by the browser runtime. Generic labels or single `default` device fallback are handled gracefully when media permissions have not been prompted.
- **`HTMLMediaElement.prototype.setSinkId()`:** Used to switch playback routing across enumerated output devices when supported by Chromium/Edge/Firefox configurations. Unsupported runtimes display an honest warning banner instead of failing silently.
- **`AudioContext.prototype.setSinkId()`:** Attempted in tandem with deck `<audio>` elements where exposed by the browser.

## Unsupported Capabilities (Documented Honestly)

Inside `OutputDevicesPanel` and `DacInfoPanel`:

- Standard web browsers **cannot** expose USB Audio Class 2.0 descriptors, vendor DAC chip telemetry, hardware clock locking, WASAPI Exclusive Mode, ASIO drivers, or bit-perfect DoP/PCM bypass.
- Output sample rate switching remains under operating system audio mixer control (`AudioContext.sampleRate`), and browser DSP runs in 32-bit floating point.
- No connected generic output device is mislabeled as an audiophile USB DAC without native companion drivers (deferred beyond Phase 02).
