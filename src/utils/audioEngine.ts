import type { EqualizerBandFreq } from '../types/velora';

export const EQ_BANDS: { freqLabel: EqualizerBandFreq; hz: number }[] = [
  { freqLabel: '31 Hz', hz: 31 },
  { freqLabel: '62 Hz', hz: 62 },
  { freqLabel: '125 Hz', hz: 125 },
  { freqLabel: '250 Hz', hz: 250 },
  { freqLabel: '500 Hz', hz: 500 },
  { freqLabel: '1 kHz', hz: 1000 },
  { freqLabel: '2 kHz', hz: 2000 },
  { freqLabel: '4 kHz', hz: 4000 },
  { freqLabel: '8 kHz', hz: 8000 },
  { freqLabel: '16 kHz', hz: 16000 },
];

class VeloraAudioEngine {
  private ctx: AudioContext | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private synthGain: GainNode | null = null;
  private synthOscs: OscillatorNode[] = [];
  private synthSupported = false;
  private currentMode: 'idle' | 'local' | 'demo-synth' = 'idle';

  private ensureContext(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return false;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;

      // Build 10-band peaking EQ chain
      this.eqFilters = EQ_BANDS.map((band, index) => {
        const filter = this.ctx!.createBiquadFilter();
        filter.type = index === 0 ? 'lowshelf' : index === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = band.hz;
        filter.Q.value = 1.1;
        filter.gain.value = 0;
        return filter;
      });

      for (let i = 0; i < this.eqFilters.length - 1; i++) {
        this.eqFilters[i].connect(this.eqFilters[i + 1]);
      }
      this.eqFilters[this.eqFilters.length - 1].connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.synthSupported = true;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return true;
  }

  public getAudioElement(): HTMLAudioElement | null {
    if (typeof document === 'undefined') return null;
    if (!this.audioEl) {
      this.audioEl = document.createElement('audio');
      this.audioEl.preload = 'metadata';
    }
    return this.audioEl;
  }

  public startLocalAudio(url: string, volume: number, muted: boolean, positionSec = 0): HTMLAudioElement | null {
    this.stopSynth();
    const el = this.getAudioElement();
    if (!el) return null;

    if (this.ensureContext() && this.ctx && !this.mediaSource && this.eqFilters.length > 0) {
      try {
        this.mediaSource = this.ctx.createMediaElementSource(el);
        this.mediaSource.connect(this.eqFilters[0]);
      } catch {
        // Fallback to direct element playback if source already attached
      }
    }

    if (el.src !== url) {
      el.src = url;
      el.currentTime = positionSec;
    }
    this.setVolume(volume, muted);
    this.currentMode = 'local';
    void el.play().catch(() => {});
    return el;
  }

  public startDemoSynth(
    chordHz: number[] | undefined,
    volume: number,
    muted: boolean,
    synthEnabled: boolean
  ): boolean {
    this.pauseLocalAudio();
    this.stopSynth();

    if (!synthEnabled) {
      this.currentMode = 'demo-synth';
      return false;
    }
    if (!this.ensureContext() || !this.ctx || !this.synthSupported || this.eqFilters.length === 0) {
      return false;
    }

    const freqs = chordHz && chordHz.length > 0 ? chordHz : [196, 246.94, 293.66];
    const synthOut = this.ctx.createGain();
    synthOut.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    synthOut.gain.exponentialRampToValueAtTime(0.09, this.ctx.currentTime + 0.35);

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 1100;

    synthOut.connect(lowpass);
    lowpass.connect(this.eqFilters[0]);

    const oscs: OscillatorNode[] = [];
    freqs.forEach((hz, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = hz;
      const voiceGain = this.ctx!.createGain();
      voiceGain.gain.value = idx === 0 ? 0.5 : 0.22;
      osc.connect(voiceGain);
      voiceGain.connect(synthOut);
      osc.start();
      oscs.push(osc);
    });

    this.synthGain = synthOut;
    this.synthOscs = oscs;
    this.setVolume(volume, muted);
    this.currentMode = 'demo-synth';
    return true;
  }

  public pause(): void {
    this.pauseLocalAudio();
    this.stopSynth();
    this.currentMode = 'idle';
  }

  private pauseLocalAudio(): void {
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
  }

  private stopSynth(): void {
    if (this.synthGain && this.ctx) {
      try {
        const now = this.ctx.currentTime;
        this.synthGain.gain.cancelScheduledValues(now);
        this.synthGain.gain.setTargetAtTime(0.0001, now, 0.05);
      } catch {
        // Ignore cleanup errors
      }
    }
    const oscsToStop = this.synthOscs;
    this.synthOscs = [];
    this.synthGain = null;
    if (oscsToStop.length > 0) {
      setTimeout(() => {
        oscsToStop.forEach((osc) => {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // Already stopped
          }
        });
      }, 90);
    }
  }

  public seekLocal(seconds: number): void {
    if (this.audioEl && this.currentMode === 'local') {
      this.audioEl.currentTime = Math.max(0, seconds);
    }
  }

  public setVolume(volume: number, muted: boolean): void {
    const clamped = muted ? 0 : Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    if (this.audioEl) {
      this.audioEl.volume = clamped;
      this.audioEl.muted = muted;
    }
  }

  public applyEqualizer(enabled: boolean, gains: number[]): void {
    if (!this.ctx || this.eqFilters.length === 0) return;
    this.eqFilters.forEach((filter, i) => {
      const targetGain = enabled ? (gains[i] ?? 0) : 0;
      filter.gain.setTargetAtTime(targetGain, this.ctx!.currentTime, 0.03);
    });
  }

  public getEnergyLevel(): number {
    if (!this.analyser || this.currentMode === 'idle') return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    return sum / (data.length * 255);
  }
}

export const audioEngine = new VeloraAudioEngine();
