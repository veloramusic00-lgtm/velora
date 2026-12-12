import type { PlaybackQueue, RepeatMode } from '../../types/velora';

export interface QueueStateSnapshot {
  queue: PlaybackQueue;
  shuffle: boolean;
  repeat: RepeatMode;
}

const MAX_HISTORY_ENTRIES = 100;

export class QueueManager {
  private currentTrackId: string | null;
  private upNextIds: string[];
  private historyIds: string[];
  private shuffle: boolean;
  private repeat: RepeatMode;
  private playedInCycle: Set<string>;
  private pendingShuffleNextId: string | null = null;
  private readonly rng: () => number;

  constructor(
    initial?: Partial<QueueStateSnapshot>,
    rng: () => number = Math.random
  ) {
    this.currentTrackId = initial?.queue?.currentTrackId ?? null;
    this.upNextIds = [...(initial?.queue?.upNextIds ?? [])];
    this.historyIds = [...(initial?.queue?.historyIds ?? [])];
    this.shuffle = Boolean(initial?.shuffle);
    this.repeat = initial?.repeat ?? 'off';
    this.playedInCycle = new Set(this.currentTrackId ? [this.currentTrackId] : []);
    this.rng = rng;
  }

  public getSnapshot(): QueueStateSnapshot {
    return {
      queue: {
        currentTrackId: this.currentTrackId,
        upNextIds: [...this.upNextIds],
        historyIds: [...this.historyIds],
      },
      shuffle: this.shuffle,
      repeat: this.repeat,
    };
  }

  public setState(state: QueueStateSnapshot): void {
    this.currentTrackId = state.queue.currentTrackId;
    this.upNextIds = [...state.queue.upNextIds];
    this.historyIds = [...state.queue.historyIds];
    this.shuffle = state.shuffle;
    this.repeat = state.repeat;
    this.playedInCycle = new Set(this.currentTrackId ? [this.currentTrackId] : []);
    this.pendingShuffleNextId = null;
  }

  public playTrack(trackId: string, newQueueIds?: string[]): QueueStateSnapshot {
    this.pendingShuffleNextId = null;
    if (this.currentTrackId && this.currentTrackId !== trackId) {
      this.pushHistory(this.currentTrackId);
    }

    if (newQueueIds) {
      const idx = newQueueIds.indexOf(trackId);
      const after = idx >= 0 ? newQueueIds.slice(idx + 1) : newQueueIds.filter((id) => id !== trackId);
      const before = idx > 0 ? newQueueIds.slice(0, idx) : [];
      this.upNextIds = [...after, ...before];
      this.playedInCycle = new Set([trackId]);
    } else {
      const existingIdx = this.upNextIds.indexOf(trackId);
      if (existingIdx >= 0) {
        this.upNextIds.splice(existingIdx, 1);
      }
      this.playedInCycle.add(trackId);
    }

    this.currentTrackId = trackId;
    return this.getSnapshot();
  }

  public addToQueue(trackId: string): QueueStateSnapshot {
    if (!this.currentTrackId) {
      this.currentTrackId = trackId;
      this.playedInCycle = new Set([trackId]);
    } else {
      this.upNextIds.push(trackId);
    }
    return this.getSnapshot();
  }

  public addNext(trackId: string): QueueStateSnapshot {
    this.pendingShuffleNextId = null;
    if (!this.currentTrackId) {
      this.currentTrackId = trackId;
      this.playedInCycle = new Set([trackId]);
    } else {
      this.upNextIds = [trackId, ...this.upNextIds.filter((id) => id !== trackId)];
    }
    return this.getSnapshot();
  }

  public removeAt(index: number): QueueStateSnapshot {
    if (index >= 0 && index < this.upNextIds.length) {
      this.upNextIds.splice(index, 1);
      this.pendingShuffleNextId = null;
    }
    return this.getSnapshot();
  }

  public reorder(fromIndex: number, toIndex: number): QueueStateSnapshot {
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.upNextIds.length ||
      toIndex >= this.upNextIds.length ||
      fromIndex === toIndex
    ) {
      return this.getSnapshot();
    }
    const [moved] = this.upNextIds.splice(fromIndex, 1);
    this.upNextIds.splice(toIndex, 0, moved);
    this.pendingShuffleNextId = null;
    return this.getSnapshot();
  }

  public clearUpNext(): QueueStateSnapshot {
    this.upNextIds = [];
    this.playedInCycle = new Set(this.currentTrackId ? [this.currentTrackId] : []);
    this.pendingShuffleNextId = null;
    return this.getSnapshot();
  }

  public toggleShuffle(): QueueStateSnapshot {
    this.shuffle = !this.shuffle;
    this.pendingShuffleNextId = null;
    if (this.shuffle) {
      this.playedInCycle = new Set(this.currentTrackId ? [this.currentTrackId] : []);
    }
    return this.getSnapshot();
  }

  public cycleRepeat(): QueueStateSnapshot {
    this.repeat = this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off';
    return this.getSnapshot();
  }

  public setRepeat(mode: RepeatMode): QueueStateSnapshot {
    this.repeat = mode;
    return this.getSnapshot();
  }

  public setShuffle(enabled: boolean): QueueStateSnapshot {
    this.shuffle = enabled;
    this.pendingShuffleNextId = null;
    return this.getSnapshot();
  }

  public peekNextTrackId(): string | null {
    if (!this.currentTrackId) return this.upNextIds[0] ?? null;
    if (this.repeat === 'one') return this.currentTrackId;
    if (this.upNextIds.length === 0) {
      return this.repeat === 'all' ? this.currentTrackId : null;
    }
    if (this.shuffle) {
      if (this.pendingShuffleNextId && this.upNextIds.includes(this.pendingShuffleNextId)) {
        return this.pendingShuffleNextId;
      }
      let candidates = this.upNextIds.filter(
        (id) => id !== this.currentTrackId && !this.playedInCycle.has(id)
      );
      if (candidates.length === 0) {
        candidates = this.upNextIds.filter((id) => id !== this.currentTrackId);
      }
      const pool = candidates.length > 0 ? candidates : this.upNextIds;
      const pick = Math.floor(this.rng() * pool.length);
      this.pendingShuffleNextId = pool[Math.min(pick, pool.length - 1)] ?? null;
      return this.pendingShuffleNextId;
    }
    return this.upNextIds[0];
  }

  public advanceNext(manualSkip = false): {
    nextTrackId: string | null;
    restartedCurrent: boolean;
    snapshot: QueueStateSnapshot;
  } {
    if (!this.currentTrackId) {
      return { nextTrackId: null, restartedCurrent: false, snapshot: this.getSnapshot() };
    }

    if (this.repeat === 'one' && !manualSkip) {
      return {
        nextTrackId: this.currentTrackId,
        restartedCurrent: true,
        snapshot: this.getSnapshot(),
      };
    }

    if (this.upNextIds.length === 0) {
      if (this.repeat === 'all') {
        return {
          nextTrackId: this.currentTrackId,
          restartedCurrent: true,
          snapshot: this.getSnapshot(),
        };
      }
      return { nextTrackId: null, restartedCurrent: false, snapshot: this.getSnapshot() };
    }

    const current = this.currentTrackId;
    this.pushHistory(current);

    let chosenIndex = 0;
    if (this.shuffle) {
      const preselected = this.pendingShuffleNextId;
      this.pendingShuffleNextId = null;
      const preselectedIndex = preselected ? this.upNextIds.indexOf(preselected) : -1;
      if (preselectedIndex >= 0) {
        chosenIndex = preselectedIndex;
      } else {
        let unplayedIndices = this.upNextIds
          .map((id, index) => ({ id, index }))
          .filter(({ id }) => id !== current && !this.playedInCycle.has(id))
          .map(({ index }) => index);

        if (unplayedIndices.length === 0) {
          this.playedInCycle = new Set([current]);
          unplayedIndices = this.upNextIds
            .map((id, index) => ({ id, index }))
            .filter(({ id }) => id !== current)
            .map(({ index }) => index);
        }

        if (unplayedIndices.length > 0) {
          const pick = Math.floor(this.rng() * unplayedIndices.length);
          chosenIndex = unplayedIndices[Math.min(pick, unplayedIndices.length - 1)];
        } else {
          chosenIndex = Math.floor(this.rng() * this.upNextIds.length);
        }
      }
    }

    const [nextId] = this.upNextIds.splice(chosenIndex, 1);
    if (this.repeat === 'all') {
      this.upNextIds.push(current);
    }

    this.currentTrackId = nextId;
    this.playedInCycle.add(nextId);

    return {
      nextTrackId: nextId,
      restartedCurrent: false,
      snapshot: this.getSnapshot(),
    };
  }

  public stepPrevious(): {
    previousTrackId: string | null;
    snapshot: QueueStateSnapshot;
  } {
    if (this.historyIds.length === 0) {
      return { previousTrackId: null, snapshot: this.getSnapshot() };
    }
    this.pendingShuffleNextId = null;
    const prevId = this.historyIds.pop()!;
    if (this.currentTrackId && this.currentTrackId !== prevId) {
      this.upNextIds.unshift(this.currentTrackId);
    }
    this.currentTrackId = prevId;
    this.playedInCycle.add(prevId);
    return {
      previousTrackId: prevId,
      snapshot: this.getSnapshot(),
    };
  }

  private pushHistory(trackId: string): void {
    if (this.historyIds[this.historyIds.length - 1] === trackId) return;
    this.historyIds.push(trackId);
    if (this.historyIds.length > MAX_HISTORY_ENTRIES) {
      this.historyIds.shift();
    }
  }
}
