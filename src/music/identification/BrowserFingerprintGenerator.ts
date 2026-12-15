export interface BrowserFingerprintGeneratorStatus {
  available: boolean;
  requiresUserConsent: boolean;
  reason: string;
}

export type ChromaprintGenerator = (
  file: File,
  signal?: AbortSignal
) => Promise<{ fingerprint: string; durationSec: number }>;

/**
 * Browser fingerprint generation is intentionally not simulated. VELORA can accept
 * a real Chromaprint implementation from an approved WASM/native integration,
 * while keeping raw fingerprint operations behind explicit user consent.
 */
export class BrowserFingerprintGenerator {
  private readonly generator?: ChromaprintGenerator;

  constructor(generator?: ChromaprintGenerator) {
    this.generator = generator;
  }

  public getStatus(): BrowserFingerprintGeneratorStatus {
    return this.generator
      ? {
          available: true,
          requiresUserConsent: true,
          reason: 'A real Chromaprint-compatible generator is configured.',
        }
      : {
          available: false,
          requiresUserConsent: true,
          reason:
            'Browser Chromaprint WASM is not bundled. Supply a real Chromaprint-compatible generator; a pseudo-spectral hash will not be sent to AcoustID.',
        };
  }

  public async generate(
    file: File,
    userConsentGranted: boolean,
    signal?: AbortSignal
  ): Promise<{ fingerprint: string; durationSec: number }> {
    if (!userConsentGranted) {
      throw new DOMException('Audio fingerprint identification requires explicit user consent.', 'NotAllowedError');
    }
    if (!this.generator) {
      throw new Error(this.getStatus().reason);
    }
    if (signal?.aborted) throw new DOMException('Fingerprint generation cancelled.', 'AbortError');
    return this.generator(file, signal);
  }
}
