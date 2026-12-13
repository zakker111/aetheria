/**
 * Procedural WebAudio Sound Synthesizer
 * Zero external audio files required. Uses Web Audio API oscillator nodes,
 * gain envelopes, and biquad filters to generate rich, atmospheric sound effects.
 */

class SoundManager {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private ambientEnabled: boolean = true;
  private lastCueAt: Map<string, number> = new Map();
  private ambientNodes: {
    masterGain: GainNode;
    filter: BiquadFilterNode;
    noise: AudioBufferSourceNode;
    droneA: OscillatorNode;
    droneB: OscillatorNode;
    droneGain: GainNode;
  } | null = null;

  constructor() {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        const saved = window.localStorage.getItem('aetheria_muted');
        this.muted = saved === 'true';
        const savedAmbient = window.localStorage.getItem('aetheria_ambient');
        this.ambientEnabled = savedAmbient === 'false' ? false : true;
      }
    } catch {
      this.muted = false;
      this.ambientEnabled = true;
    }
  }

  private canPlay(cue: string, cooldownMs: number): boolean {
    if (this.muted) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.lastCueAt.get(cue) ?? -Infinity;
    if (now - prev < cooldownMs) return false;
    this.lastCueAt.set(cue, now);
    return true;
  }

  private fillNoiseBuffer(data: Float32Array, seedOffset = 1) {
    let s = (0x9e3779b9 ^ seedOffset) >>> 0;
    for (let i = 0; i < data.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      data[i] = (s / 2147483648) - 1;
    }
  }

  private initCtx() {
    if (typeof window === 'undefined') return null;
    if (typeof document !== 'undefined' && document.body?.dataset?.screen === 'title') {
      return null;
    }
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        this.ctx = new AudioContextClass();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isAmbientEnabled(): boolean {
    return this.ambientEnabled;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        window.localStorage.setItem('aetheria_muted', String(this.muted));
      }
    } catch {
      // Ignore storage restrictions in private/sandboxed iframes
    }
    if (this.muted) {
      this.stopAmbient();
    } else {
      this.playClick();
    }
    return this.muted;
  }

  public toggleAmbient(): boolean {
    this.ambientEnabled = !this.ambientEnabled;
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
        window.localStorage.setItem('aetheria_ambient', String(this.ambientEnabled));
      }
    } catch {
      // Ignore storage restrictions
    }
    if (!this.ambientEnabled) {
      this.stopAmbient();
    } else if (!this.muted) {
      this.playClick();
    }
    return this.ambientEnabled;
  }

  public stopAmbient() {
    if (!this.ambientNodes) return;
    try {
      const { masterGain, noise, droneA, droneB } = this.ambientNodes;
      if (this.ctx) {
        masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      noise.stop();
      droneA.stop();
      droneB.stop();
      noise.disconnect();
      droneA.disconnect();
      droneB.disconnect();
      masterGain.disconnect();
    } catch {
      // Safe cleanup even if nodes already stopped
    } finally {
      this.ambientNodes = null;
    }
  }

  public updateAmbientState(opts: {
    isPlaying: boolean;
    isPaused?: boolean;
    hasWar?: boolean;
    totalPop?: number;
    avgEra?: number;
    zoom?: number;
  }) {
    if (
      this.muted ||
      !this.ambientEnabled ||
      !opts.isPlaying ||
      (typeof document !== 'undefined' && document.body?.dataset?.screen === 'title')
    ) {
      this.stopAmbient();
      return;
    }

    try {
      if (!this.ctx) return; // Wait for first user gesture to unlock AudioContext
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.ctx.state !== 'running') return;

      const ctx = this.ctx;
      const now = ctx.currentTime;

      if (!this.ambientNodes) {
        const bufferLen = Math.max(ctx.sampleRate * 3, 44100);
        const buffer = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
        const raw = buffer.getChannelData(0);
        this.fillNoiseBuffer(raw, 409);
        // Smooth white noise into warm pink/brown horizon wind
        let lastOut = 0;
        for (let i = 0; i < raw.length; i++) {
          lastOut = (lastOut + 0.03 * raw[i]) / 1.03;
          raw[i] = lastOut * 2.2;
        }

        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(340, now);
        filter.Q.setValueAtTime(0.6, now);

        const masterGain = ctx.createGain();
        masterGain.gain.setValueAtTime(0.0001, now);

        const droneA = ctx.createOscillator();
        droneA.type = 'sine';
        droneA.frequency.setValueAtTime(110, now);

        const droneB = ctx.createOscillator();
        droneB.type = 'sine';
        droneB.frequency.setValueAtTime(164.81, now);

        const droneGain = ctx.createGain();
        droneGain.gain.setValueAtTime(0.18, now);

        noise.connect(filter);
        filter.connect(masterGain);
        droneA.connect(droneGain);
        droneB.connect(droneGain);
        droneGain.connect(masterGain);
        masterGain.connect(ctx.destination);

        noise.start(now);
        droneA.start(now);
        droneB.start(now);

        this.ambientNodes = { masterGain, filter, noise, droneA, droneB, droneGain };
      }

      const nodes = this.ambientNodes;
      const zoom = Number(opts.zoom ?? 14);
      const zoomFactor = Math.max(0.55, Math.min(1.25, 18 / Math.max(5, zoom)));
      const popFactor = Math.min(1.0, (Number(opts.totalPop ?? 20)) / 90);
      const era = Math.max(1, Math.min(10, Number(opts.avgEra ?? 1)));
      const pauseScale = opts.isPaused ? 0.35 : 1.0;

      const targetMaster = Math.min(0.036, (0.012 + popFactor * 0.014) * zoomFactor * pauseScale);
      const targetFilterFreq = opts.hasWar ? 240 + era * 18 : 300 + era * 24;
      const targetToneB = opts.hasWar ? 155.56 : 164.81; // subtle minor vs fifth harmonic shift

      nodes.masterGain.gain.setTargetAtTime(targetMaster, now, 0.35);
      nodes.filter.frequency.setTargetAtTime(targetFilterFreq, now, 0.45);
      nodes.droneB.frequency.setTargetAtTime(targetToneB, now, 0.6);
      nodes.droneGain.gain.setTargetAtTime(opts.hasWar ? 0.14 : 0.2, now, 0.45);
    } catch {
      // Audio fails gracefully without throwing
    }
  }

  /**
   * Divine Blessing / Miracle: shimmering ethereal arpeggio chords
   */
  public playBless() {
    if (!this.canPlay('bless', 240)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);

        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.08 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.6);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.65);
      });
    } catch {
      // Audio fails gracefully without throwing
    }
  }

  /**
   * Lightning / Smite: explosive low boom with crackle
   */
  public playThunder() {
    if (!this.canPlay('thunder', 320)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      // 1. Low frequency rumble
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.5);

      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.75);

      // 2. Filtered noise burst (lightning crack)
      const bufferSize = Math.floor(ctx.sampleRate * 0.35);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      this.fillNoiseBuffer(data, 17);

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1200, now);
      filter.Q.setValueAtTime(1.5, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.2, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);

      noise.start(now);
      noise.stop(now + 0.36);
    } catch {}
  }

  /**
   * Rain / Douse: rushing water wave
   */
  public playRain() {
    if (!this.canPlay('rain', 420)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const bufferSize = Math.floor(ctx.sampleRate * 0.8);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      this.fillNoiseBuffer(data, 31);

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(400, now);
      filter.frequency.linearRampToValueAtTime(800, now + 0.4);
      filter.frequency.exponentialRampToValueAtTime(250, now + 0.8);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.3);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      noise.start(now);
      noise.stop(now + 0.85);
    } catch {}
  }

  /**
   * War Horn: deep imperial brass rally call
   */
  public playWarHorn() {
    if (!this.canPlay('warHorn', 850)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const playTone = (freq: number, start: number, dur: number) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(450, start);
        filter.frequency.linearRampToValueAtTime(800, start + dur * 0.4);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.14, start + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc.start(start);
        osc.stop(start + dur + 0.05);
      };

      playTone(196.0, now, 0.35); // G3
      playTone(261.63, now + 0.32, 0.55); // C4
    } catch {}
  }

  /**
   * Peace Bell: pristine resonant temple chime
   */
  public playPeaceBell() {
    if (!this.canPlay('peaceBell', 850)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const freqs = [440, 880, 1320]; // fundamental + harmonics
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        const amp = 0.12 / (idx + 1);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(amp, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 1.25);
      });
    } catch {}
  }

  /**
   * Era Dawn / Wonder / Great Figure: luminous harmonic fanfare
   */
  public playEraDawn() {
    if (!this.canPlay('eraDawn', 1200)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [293.66, 440.0, 587.33, 880.0]; // D4 A4 D5 A5

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = idx < 2 ? 'triangle' : 'sine';
        const start = now + idx * 0.09;
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.09, start + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.95);
      });
    } catch {}
  }

  /**
   * Royal Coronation / Dynasty Founded: warm ceremonial chord
   */
  public playCoronation() {
    if (!this.canPlay('coronation', 900)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [349.23, 440.0, 523.25]; // F4 A4 C5

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'sawtooth';
        const start = now + idx * 0.07;
        osc.frequency.setValueAtTime(freq, start);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(720, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.06, start + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.7);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.75);
      });
    } catch {}
  }

  /**
   * Nuclear Strike: deep sub-bass drop + filtered blast wave
   */
  public playNuke() {
    if (!this.canPlay('nuke', 1000)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(110, now);
      sub.frequency.exponentialRampToValueAtTime(24, now + 1.1);

      subGain.gain.setValueAtTime(0.28, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);

      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 1.3);

      const bufferSize = Math.floor(ctx.sampleRate * 0.9);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      this.fillNoiseBuffer(buffer.getChannelData(0), 79);

      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);
      filter.frequency.exponentialRampToValueAtTime(110, now + 0.9);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.2, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.95);
    } catch {}
  }

  /**
   * Covert Espionage / Breach / Uprising stinger
   */
  public playSabotage() {
    if (!this.canPlay('sabotage', 600)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [246.94, 233.08]; // B3 -> Bb3 tense descent

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * 0.11;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0005, start + 0.25);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.28);
      });
    } catch {}
  }

  /**
   * Naval Broadside / Vessel Sunk: resonant cannon thump + sea spray tail
   */
  public playBroadside() {
    if (!this.canPlay('broadside', 900)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.35);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);

      const bufferSize = Math.floor(ctx.sampleRate * 0.28);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      this.fillNoiseBuffer(buffer.getChannelData(0), 53);
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(700, now);
      filter.frequency.exponentialRampToValueAtTime(220, now + 0.28);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.11, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.3);
    } catch {}
  }

  /**
   * Civic Upgrade / Wall Fortification chime
   */
  public playUpgrade() {
    if (!this.canPlay('upgrade', 220)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;
      const freqs = [440, 659.25];

      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * 0.06;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.09, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch {}
  }

  /**
   * Construction Blueprint / Carpentry click
   */
  public playBuild() {
    if (!this.canPlay('build', 160)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.09);

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.11);
    } catch {}
  }

  /**
   * UI Click / Select
   */
  public playClick() {
    if (!this.canPlay('click', 40)) return;
    try {
      const ctx = this.initCtx();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.exponentialRampToValueAtTime(400, now + 0.04);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.05);
    } catch {}
  }
}

export const soundManager = new SoundManager();
