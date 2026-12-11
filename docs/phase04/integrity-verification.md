# Phase 04: Integrity Verification Pipeline (`DownloadValidator.ts`)

## Enforcement Rules
No downloaded file may transition to `completed` or enter `OfflineDatabase` (`velora_offline_v1`) before passing all five checks in `DownloadValidator.verifyDownloadedBlob()`:
1. **Non-Empty Check**: Rejects 0-byte responses immediately.
2. **Exact Byte Size Check**: When `expectedSizeBytes` is supplied by headers or provider metadata, mismatches reject the payload as corrupted/incomplete.
3. **HTML Error Guard**: Inspects the first 64 bytes to reject `<!doctype html>` or `<html>` error pages returned with HTTP `200` by CDNs/mirrors.
4. **SHA-256 Digest Verification**: Computes SHA-256 via Web Crypto (`crypto.subtle.digest`) and rejects mismatches whenever `expectedSha256` is supplied.
5. **Binary Audio Container Verification**: Runs `AudioFormatDetector` + `LosslessValidator` + `QualityClassifier` to verify genuine audio magic bytes and record accurate codec/sample-rate metadata.

Failed verifications immediately purge partial temporary chunks from `velora_downloads_v2`, record failure diagnostics in `download_history`, and leave `velora_offline_v1` clean.
