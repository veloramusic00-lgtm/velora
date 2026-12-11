# Phase 04: Known Limitations & Environment Constraints

## Browser Architecture Limitations
1. **Background Downloads After Process Termination**: Browsers suspend regular `fetch()` streams once all tabs/processes close unless a dedicated native wrapper or OS Background Fetch service handles transfers; `DownloadRecovery` converts interrupted transfers safely to `paused` on relaunch rather than losing partial state silently.
2. **No Unrestricted Local Filesystem Watch**: Web browsers expose user-selected files (`<input type="file">`) and directories (`webkitdirectory`) cleanly without silent background filesystem scanning outside user grants.
3. **Web Audio Output Sample Rate**: Browser `AudioContext` mixes in 32-bit float and may resample to the OS mixer rate rather than bypassing OS audio via WASAPI Exclusive / ASIO.
4. **Client Memory Envelope for Hashing**: `computeFileSha256Hex` hashes complete blobs via Web Crypto `crypto.subtle.digest` because Chrome Web Crypto lacks incremental streaming digest APIs; single Supabase uploads are capped at `50 MB`.

## External Credential Gates
- **Jamendo**: Requires `VITE_JAMENDO_CLIENT_ID`.
- **SoundCloud**: Requires `VITE_SOUNDCLOUD_ACCESS_TOKEN`.
- **Bandcamp**: Requires approved OAuth partner backend proxy (`VITE_BANDCAMP_PROXY_URL`).
- **Qobuz**: Requires licensed partner proxy (`VITE_QOBUZ_PROXY_URL`).
