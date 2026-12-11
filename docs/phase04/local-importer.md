# Phase 04: Local File & Folder Importer (`LocalImporterService`)

## Supported Containers
`LocalImporterService.ts` (`src/music/importer/LocalImporterService.ts`) handles individual multi-file uploads (`#velora-local-audio-input`) and directory tree selection (`#velora-local-folder-input`, `webkitdirectory`) for:
- Lossless: `.flac`, `.wav`, `.wave`, `.aiff`, `.aif`, `.aifc`, `.alac`
- Lossy / Web: `.mp3`, `.aac`, `.m4a`, `.ogg`, `.oga`, `.opus`, `.webm`

## Import Workflow
1. Filters empty (`0 B`) or unsupported files cleanly into `skippedUnsupported`.
2. Executes `audioQualityAnalyzer.analyzeFile(file)` and Web Crypto `computeFileSha256Hex(file)` concurrently.
3. Extracts embedded ID3v2 / Vorbis tags (`TIT2`, `TPE1`, `TALB`, `TSRC`, `TRCK`) and embedded `APIC` cover art without sending private files over the network.
4. Evaluates duplicates across `DuplicateDetector` against existing local and catalogue tracks without auto-deleting distinct masters or editions.
5. Registers `Blob` object URLs in `AudioSourceManager` and attaches full `AudioQualityReport` diagnostics (bitrate mode, suspicious upsampling flags, verified header badges) to `localImportDetails`.
