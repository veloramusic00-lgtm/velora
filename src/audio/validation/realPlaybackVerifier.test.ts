import { describe, expect, it } from 'vitest';
import {
  applyMediaVerificationEvent,
  createInitialVerificationStages,
  isFullPlaybackVerified,
  PlaybackStallMonitor,
} from './realPlaybackVerifier';

describe('realPlaybackVerifier', () => {
  it('never treats HTTP 200/206 reachability alone as verified playback', () => {
    const stages = createInitialVerificationStages({
      urlReachable: true,
      httpResponseValid: true,
    });
    expect(isFullPlaybackVerified(stages)).toBe(false);
    expect(stages.playbackInitiated).toBe(false);
    expect(stages.decodingSuccessful).toBe(false);
    expect(stages.playbackProgressing).toBe(false);
    expect(stages.outputPathStatus).toBe('unknown');
  });

  it('advances stages strictly from media events and requires currentTime progression', () => {
    let stages = createInitialVerificationStages({ urlReachable: true, httpResponseValid: true });
    stages = applyMediaVerificationEvent(stages, { event: 'loadedmetadata', currentTimeSec: 0, recordedAtMs: 1 });
    expect(stages.metadataLoaded).toBe(true);
    expect(isFullPlaybackVerified(stages)).toBe(false);

    stages = applyMediaVerificationEvent(stages, { event: 'canplay', currentTimeSec: 0, recordedAtMs: 2 });
    expect(stages.browserCodecAccepted).toBe(true);

    stages = applyMediaVerificationEvent(stages, { event: 'playing', currentTimeSec: 0, recordedAtMs: 3 });
    expect(stages.decodingSuccessful).toBe(true);
    expect(isFullPlaybackVerified(stages)).toBe(false);

    stages = applyMediaVerificationEvent(stages, { event: 'timeupdate', currentTimeSec: 0.5, recordedAtMs: 4 }, 0);
    expect(stages.playbackProgressing).toBe(true);
    expect(isFullPlaybackVerified(stages)).toBe(true);
  });

  it('detects stalls when currentTime does not advance while playing', () => {
    const monitor = new PlaybackStallMonitor(5_000);
    monitor.reset(10, 1_000);
    expect(monitor.recordTick(10, true, 4_000).stalled).toBe(false);
    expect(monitor.recordTick(10, true, 6_500).stalled).toBe(true);
    expect(monitor.recordTick(11, true, 7_000).stalled).toBe(false);
    expect(monitor.recordTick(11, false, 20_000).stalled).toBe(false);
  });
});
