import { isNotAllowedError } from '../../audio/playback/playbackStateMachine';
import type { AudioPlaybackError } from '../../audio/types/audio.types';
import type { Track } from '../../types/velora';
import type { QualityPreferenceMode } from '../quality/qualitySelection';
import {
  classifyPlaybackError,
  recordPlaybackEvent,
} from './playbackTelemetry';
import {
  sourceHealthTracker,
  type SourceHealthTracker,
} from './sourceHealthTracker';
import { rankSourceCandidatesForTrack } from './sourceRankingEngine';
import type { AudioSourceCandidate } from './types/source.types';

export interface FallbackOrchestratorParams {
  track: Track;
  error: AudioPlaybackError;
  failedProviderId?: string;
  failedUrl?: string | null;
  positionSec: number;
  attemptedUrls: Set<string>;
  qualityPreference: QualityPreferenceMode;
  collectCandidates: (excludedUrls: ReadonlySet<string>) => Promise<AudioSourceCandidate[]>;
  attemptPlayback: (candidate: AudioSourceCandidate, startPositionSec: number) => Promise<boolean>;
  isPositionSeekable?: (candidate: AudioSourceCandidate, positionSec: number) => boolean;
  restorePosition?: (candidate: AudioSourceCandidate, positionSec: number) => Promise<boolean>;
  isTrackStillActive: () => boolean;
  maxAttempts?: number;
  healthTracker?: SourceHealthTracker;
}

export interface FallbackOutcome {
  status: 'recovered' | 'exhausted' | 'skipped-in-flight' | 'cancelled' | 'non-recoverable';
  selectedCandidate?: AudioSourceCandidate;
  attemptsMade: number;
  restoredPositionSec: number;
  positionRestored: boolean;
}

const DEFAULT_MAX_ATTEMPTS = 6;
const NON_RECOVERABLE_CODES = new Set(['AUTOPLAY_BLOCKED', 'SEEK_UNSUPPORTED']);

export class FallbackOrchestrator {
  private readonly inFlightTrackIds = new Set<string>();

  public isFallbackInFlight(trackId: string): boolean {
    return this.inFlightTrackIds.has(trackId);
  }

  public async runFallback(params: FallbackOrchestratorParams): Promise<FallbackOutcome> {
    const {
      track,
      error,
      failedProviderId,
      failedUrl,
      attemptedUrls,
      qualityPreference,
      collectCandidates,
      attemptPlayback,
      isTrackStillActive,
    } = params;
    const tracker = params.healthTracker ?? sourceHealthTracker;
    const maxAttempts = Math.max(1, params.maxAttempts ?? DEFAULT_MAX_ATTEMPTS);
    const restoredPositionSec = Math.max(0, Number.isFinite(params.positionSec) ? params.positionSec : 0);

    if (NON_RECOVERABLE_CODES.has(error.code) || isNotAllowedError(error)) {
      return { status: 'non-recoverable', attemptsMade: 0, restoredPositionSec, positionRestored: false };
    }

    if (this.inFlightTrackIds.has(track.id)) {
      return { status: 'skipped-in-flight', attemptsMade: 0, restoredPositionSec, positionRestored: false };
    }

    this.inFlightTrackIds.add(track.id);
    const failureCategory = classifyPlaybackError(error);

    try {
      if (failedUrl) attemptedUrls.add(failedUrl);
      if (failedProviderId && failedProviderId !== 'local-device') {
        const isRateLimited = /\b429\b|rate[- ]?limit/i.test(`${error.message} ${error.detail ?? ''}`);
        tracker.recordFailure(
          failedProviderId,
          isRateLimited ? 'rate-limited (429): backoff applied' : `${failureCategory}: ${error.message}`
        );
      }

      recordPlaybackEvent({
        type: 'fallback-started',
        trackId: track.id,
        providerId: failedProviderId,
        failureCategory,
        positionSec: restoredPositionSec,
        detail: error.message,
      });

      const collected = await collectCandidates(attemptedUrls);
      if (!isTrackStillActive()) {
        return { status: 'cancelled', attemptsMade: 0, restoredPositionSec, positionRestored: false };
      }

      const ranked = rankSourceCandidatesForTrack(track, collected, {
        preference: qualityPreference,
        healthTracker: tracker,
        excludedUrls: attemptedUrls,
      });

      let attemptsMade = 0;
      for (const entry of ranked) {
        if (attemptsMade >= maxAttempts) break;
        if (!isTrackStillActive()) {
          return { status: 'cancelled', attemptsMade, restoredPositionSec, positionRestored: false };
        }
        const candidate = entry.candidate;
        if (!candidate.streamUrl || attemptedUrls.has(candidate.streamUrl)) continue;

        attemptedUrls.add(candidate.streamUrl);
        attemptsMade += 1;

        recordPlaybackEvent({
          type: 'fallback-attempt',
          trackId: track.id,
          providerId: candidate.providerId,
          attemptNumber: attemptsMade,
          positionSec: restoredPositionSec,
          detail: entry.quality.honestLabel,
        });

        const canSeek =
          restoredPositionSec > 0 &&
          (!params.isPositionSeekable || params.isPositionSeekable(candidate, restoredPositionSec));
        const targetPos = canSeek ? restoredPositionSec : 0;

        const startedAt = Date.now();
        const ok = await attemptPlayback(candidate, targetPos);
        if (!isTrackStillActive()) {
          return { status: 'cancelled', attemptsMade, restoredPositionSec, positionRestored: false };
        }

        if (ok) {
          let positionRestored = restoredPositionSec === 0 ? true : canSeek;
          if (canSeek && params.restorePosition) {
            positionRestored = await params.restorePosition(candidate, restoredPositionSec).catch(() => false);
            if (!isTrackStillActive()) {
              return { status: 'cancelled', attemptsMade, restoredPositionSec, positionRestored: false };
            }
          }
          tracker.recordSuccess(candidate.providerId, Date.now() - startedAt);
          recordPlaybackEvent({
            type: 'fallback-succeeded',
            trackId: track.id,
            providerId: candidate.providerId,
            attemptNumber: attemptsMade,
            latencyMs: Date.now() - startedAt,
            positionSec: positionRestored ? restoredPositionSec : 0,
            detail: positionRestored ? undefined : 'Source could not seek to previous position.',
          });
          return {
            status: 'recovered',
            selectedCandidate: candidate,
            attemptsMade,
            restoredPositionSec: positionRestored ? restoredPositionSec : 0,
            positionRestored,
          };
        }

        tracker.recordFailure(candidate.providerId, 'Fallback playback attempt failed.');
        recordPlaybackEvent({
          type: 'source-failure',
          trackId: track.id,
          providerId: candidate.providerId,
          attemptNumber: attemptsMade,
          failureCategory: 'network',
        });
      }

      recordPlaybackEvent({
        type: 'fallback-exhausted',
        trackId: track.id,
        attemptNumber: attemptsMade,
        positionSec: restoredPositionSec,
      });
      return { status: 'exhausted', attemptsMade, restoredPositionSec, positionRestored: false };
    } finally {
      this.inFlightTrackIds.delete(track.id);
    }
  }
}

export const fallbackOrchestrator = new FallbackOrchestrator();
