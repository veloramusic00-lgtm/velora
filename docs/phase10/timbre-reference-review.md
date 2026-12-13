# Timbre Reference Review

Reviewed 2026-12-13: [Timbre repository](https://github.com/sksalapur/Timbre) and its [README](https://github.com/sksalapur/Timbre/blob/main/README.md).

Timbre is an Android-first player organized around native playback, shared application logic, and shared UI. Its documented workflows emphasize a local music library, queue continuity, synchronized lyrics, track inspection, and explicit reporting of the active audio route. These are useful product concepts for VELORA: keep local files and cloud tracks easy to distinguish, make queue changes and playback transitions predictable, and report only output properties the platform can actually observe.

VELORA already has a different React/Capacitor architecture, Media3 `MediaSessionService`, Android Storage Access Framework local-library bridge, browser player, and shared metadata/download services. Replacing that architecture would duplicate existing work. Continue extending those boundaries independently; do not claim USB-exclusive or bit-perfect output based on Timbre's project description. VELORA's current native diagnostics explicitly report that exclusive output and bit-perfect operation are unverified.

The repository declares **GNU GPL version 3.0** in its [license](https://github.com/sksalapur/Timbre/blob/main/LICENSE). No Timbre source code was copied or adapted. If code reuse is considered later, first assess GPLv3 source-distribution, license, and derivative-work obligations with the project's distribution model and obtain appropriate legal review. General product ideas can be implemented independently without copying source.
