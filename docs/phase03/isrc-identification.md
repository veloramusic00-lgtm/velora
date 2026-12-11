# VELORA Phase 03 — ISRC & Music Identification

## ISO 3901 Validation & Lookup (`ISRCResolver.ts` & `metadataValidator.ts`)
- Validates strict `CC-XXX-YY-NNNNN` (`^[A-Z]{2}[A-Z0-9]{3}\d{7}$`) format and normalizes dashes/prefixes (`ISRC IN-VLR-26-00123` -> `INVLR2600123`).
- Queries MusicBrainz `/isrc/{code}?inc=artists+releases+release-groups+isrcs&fmt=json` and surfaces multiple editions without merging distinct pressings into a single asset.
- `detectDuplicateByIsrc` detects cross-edition matches cleanly while preserving distinct container files.

## Track Identification Workflow (`TrackIdentifier.ts`)
1. User selects a local audio file on `/local-music`.
2. VELORA inspects binary headers (`audioMetadata.ts`) and parses clean artist/title filename hints (`extractFilenameHints`).
3. When the user clicks **Identify Metadata** (explicit user initiation), `TrackIdentifier.identifyLocalFile` queries `MetadataResolver` + `ArtworkResolver`.
4. Matches display calculated confidence (`verified`, `high_confidence`, `probable`, `needs_review`) and await explicit **Apply Match** confirmation before updating display tags.

## AcoustID & Chromaprint Investigation (`AcoustIDProvider.ts`)
- Acoustic fingerprinting requires Chromaprint (`fpcalc`) C/WASM binary (~2 MB+) plus an application `client` API key (`ACOUSTID_CLIENT_KEY`) capped at `3 req/s` for non-commercial use.
- Implemented explicit consent guard (`userConsentGranted === true` mandatory) and server-side/env-gated adapter without bundling heavy `fpcalc.wasm` or auto-uploading user audio files.
