import { EQ_PRESETS } from '../data/tracks';
import type { AudioMetrics, EqPresetId, Track } from '../types/audio';

interface ActiveDeck {
  track: Track;
  deckGain: GainNode;
  cleanup: () => void;
  audioElement?: HTMLAudioElement;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private lowFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private highFilter: BiquadFilterNode | null = null;
  private adaptiveFilter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private bins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(64));

  private activeDeck: ActiveDeck | null = null;
  private outgoingDeck: ActiveDeck | null = null;
  private crossfadeTimer: number | null = null;

  private isPlaying = false;
  private volume = 0.78;
  private eqPreset: EqPresetId = 'warm-spatial';
  private adaptiveBalance = 0.65; // 0 (bright studio) .. 1 (warm immersive room)

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();

    const lowFilter = ctx.createBiquadFilter();
    lowFilter.type = 'lowshelf';
    lowFilter.frequency.value = 140;

    const midFilter = ctx.createBiquadFilter();
    midFilter.type = 'peaking';
    midFilter.frequency.value = 1000;
    midFilter.Q.value = 0.9;

    const highFilter = ctx.createBiquadFilter();
    highFilter.type = 'highshelf';
    highFilter.frequency.value = 4800;

    const adaptiveFilter = ctx.createBiquadFilter();
    adaptiveFilter.type = 'lowpass';
    adaptiveFilter.frequency.value = 14000;
    adaptiveFilter.Q.value = 0.5;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.volume;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.82;

    lowFilter.connect(midFilter);
    midFilter.connect(highFilter);
    highFilter.connect(adaptiveFilter);
    adaptiveFilter.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.ctx = ctx;
    this.lowFilter = lowFilter;
    this.midFilter = midFilter;
    this.highFilter = highFilter;
    this.adaptiveFilter = adaptiveFilter;
    this.masterGain = masterGain;
    this.analyser = analyser;
    this.bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    this.applyEqPreset(this.eqPreset);
    this.applyAdaptiveBalance(this.adaptiveBalance);

    return ctx;
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  /** The audio element of the deck now playing, when that deck is a real stream. */
  public activeAudioElement(): HTMLAudioElement | null {
    return this.activeDeck?.audioElement ?? null;
  }

  public applyEqPreset(presetId: EqPresetId): void {
    this.eqPreset = presetId;
    if (!this.ctx || !this.lowFilter || !this.midFilter || !this.highFilter) return;
    const preset = EQ_PRESETS.find((p) => p.id === presetId) ?? EQ_PRESETS[0];
    const now = this.ctx.currentTime;
    this.lowFilter.gain.setTargetAtTime(preset.lowGainDb, now, 0.06);
    this.midFilter.gain.setTargetAtTime(preset.midGainDb, now, 0.06);
    this.highFilter.gain.setTargetAtTime(preset.highGainDb, now, 0.06);
  }

  public applyAdaptiveBalance(balance: number): void {
    this.adaptiveBalance = Math.max(0, Math.min(1, balance));
    if (!this.ctx || !this.adaptiveFilter) return;
    // Map 0..1 to 18kHz (open air) down to 5.5kHz (intimate warm room)
    const cutoff = 18000 - this.adaptiveBalance * 10500;
    this.adaptiveFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.08);
  }

  private createDeck(track: Track, initialGain: number, startOffsetSec = 0): ActiveDeck {
    const ctx = this.ensureContext();
    const deckGain = ctx.createGain();
    deckGain.gain.setValueAtTime(initialGain, ctx.currentTime);
    deckGain.connect(this.lowFilter!);

    if (track.streamUrl) {
      // A stream handed over by PETROS -ART: the real recording runs through
      // the graph, so the EQ, the visualiser and the aura follow it too.
      const audioEl = new Audio(track.streamUrl);
      audioEl.crossOrigin = 'anonymous';
      audioEl.preload = 'auto';
      try {
        audioEl.currentTime = startOffsetSec;
      } catch {
        /* not seekable yet: it starts from the beginning */
      }
      const source = ctx.createMediaElementSource(audioEl);
      source.connect(deckGain);
      void audioEl.play().catch(() => {});
      return {
        track,
        deckGain,
        audioElement: audioEl,
        cleanup: () => {
          audioEl.pause();
          audioEl.removeAttribute('src');
          source.disconnect();
          deckGain.disconnect();
        },
      };
    }

    if (track.isCustomUpload && track.objectUrl) {
      const audioEl = new Audio(track.objectUrl);
      audioEl.crossOrigin = 'anonymous';
      audioEl.currentTime = startOffsetSec;
      const source = ctx.createMediaElementSource(audioEl);
      source.connect(deckGain);
      void audioEl.play().catch(() => {});
      return {
        track,
        deckGain,
        audioElement: audioEl,
        cleanup: () => {
          audioEl.pause();
          audioEl.src = '';
          source.disconnect();
          deckGain.disconnect();
        },
      };
    }

    // Synthesize lush spatial ambient-electronic arrangement in real time
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = track.synth.filterCutoffHz;
    padFilter.Q.value = 0.7;

    // Gentle stereo-feeling delay echo
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = (60 / track.bpm) * 0.75;
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.28;
    const delayWet = ctx.createGain();
    delayWet.gain.value = 0.22;

    padFilter.connect(deckGain);
    padFilter.connect(delay);
    delay.connect(delayFeedback);
    delayFeedback.connect(delay);
    delay.connect(delayWet);
    delayWet.connect(deckGain);

    // Dual detuned warm pad oscillators (root + fifth)
    const rootFreq = track.synth.rootHz * 2;
    const fifthFreq = rootFreq * Math.pow(2, 7 / 12);

    const padOsc1 = ctx.createOscillator();
    padOsc1.type = track.synth.padWaveform;
    padOsc1.frequency.value = rootFreq;
    padOsc1.detune.value = -6;

    const padOsc2 = ctx.createOscillator();
    padOsc2.type = 'sine';
    padOsc2.frequency.value = fifthFreq;
    padOsc2.detune.value = 6;

    const padOsc3 = ctx.createOscillator();
    padOsc3.type = 'sine';
    padOsc3.frequency.value = rootFreq * 0.5; // sub foundation

    const padGain = ctx.createGain();
    padGain.gain.value = 0.16;

    padOsc1.connect(padGain);
    padOsc2.connect(padGain);
    padOsc3.connect(padGain);
    padGain.connect(padFilter);

    padOsc1.start();
    padOsc2.start();
    padOsc3.start();

    // Slow LFO breathing on the pad filter cutoff
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.18;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 320;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();

    // BPM-synced rhythmic pulse + melodic spatial arpeggio
    const stepMs = ((60 / track.bpm) / 2) * 1000; // eighth-note steps
    let stepIndex = Math.floor((startOffsetSec * 1000) / stepMs);

    const triggerStep = () => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const scale = track.synth.scaleIntervals;
      const noteSemitones = scale[stepIndex % scale.length];
      const octaveBoost = stepIndex % 4 === 2 ? 12 : 0;
      const freq =
        track.synth.rootHz *
        2 *
        Math.pow(2, (noteSemitones + octaveBoost) / 12);

      // Melodic pluck
      const pluckOsc = ctx.createOscillator();
      pluckOsc.type = track.synth.arpWaveform;
      pluckOsc.frequency.setValueAtTime(freq, now);

      const pluckEnv = ctx.createGain();
      pluckEnv.gain.setValueAtTime(0.0001, now);
      pluckEnv.gain.exponentialRampToValueAtTime(0.11, now + 0.025);
      pluckEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

      pluckOsc.connect(pluckEnv);
      pluckEnv.connect(padFilter);
      pluckOsc.start(now);
      pluckOsc.stop(now + 0.45);

      // Beat-locked sub-bass thump every quarter note (even steps)
      if (stepIndex % 2 === 0) {
        const kickOsc = ctx.createOscillator();
        kickOsc.type = 'sine';
        kickOsc.frequency.setValueAtTime(98, now);
        kickOsc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

        const kickEnv = ctx.createGain();
        const peak = 0.24 * track.synth.pulseIntensity;
        kickEnv.gain.setValueAtTime(0.0001, now);
        kickEnv.gain.exponentialRampToValueAtTime(peak, now + 0.012);
        kickEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

        kickOsc.connect(kickEnv);
        kickEnv.connect(deckGain);
        kickOsc.start(now);
        kickOsc.stop(now + 0.3);
      }

      stepIndex += 1;
    };

    triggerStep();
    const intervalId = window.setInterval(triggerStep, stepMs);

    return {
      track,
      deckGain,
      cleanup: () => {
        window.clearInterval(intervalId);
        try {
          padOsc1.stop();
          padOsc2.stop();
          padOsc3.stop();
          lfo.stop();
        } catch {
          // Ignore already stopped oscillators
        }
        padOsc1.disconnect();
        padOsc2.disconnect();
        padOsc3.disconnect();
        lfo.disconnect();
        lfoGain.disconnect();
        padGain.disconnect();
        padFilter.disconnect();
        delay.disconnect();
        delayFeedback.disconnect();
        delayWet.disconnect();
        deckGain.disconnect();
      },
    };
  }

  public startTrack(track: Track, offsetSec = 0): void {
    this.stopAllDecks();
    const ctx = this.ensureContext();
    this.activeDeck = this.createDeck(track, 0.001, offsetSec);
    this.activeDeck.deckGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.08);
    this.isPlaying = true;
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.activeDeck && this.ctx) {
      const now = this.ctx.currentTime;
      this.activeDeck.deckGain.gain.setTargetAtTime(0.0001, now, 0.05);
      if (this.activeDeck.audioElement) {
        this.activeDeck.audioElement.pause();
      }
    }
    this.stopDeckRef(this.outgoingDeck);
    this.outgoingDeck = null;
  }

  public resume(track: Track, offsetSec: number): void {
    const ctx = this.ensureContext();
    if (this.activeDeck && this.activeDeck.track.id === track.id) {
      this.activeDeck.deckGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.06);
      if (this.activeDeck.audioElement) {
        this.activeDeck.audioElement.currentTime = offsetSec;
        void this.activeDeck.audioElement.play().catch(() => {});
      }
      this.isPlaying = true;
      return;
    }
    this.startTrack(track, offsetSec);
  }

  public seek(offsetSec: number): void {
    if (this.activeDeck?.audioElement) {
      this.activeDeck.audioElement.currentTime = offsetSec;
    }
  }

  public triggerBeatAlignedCrossfade(nextTrack: Track, durationSec: number): void {
    const ctx = this.ensureContext();
    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }
    this.stopDeckRef(this.outgoingDeck);

    this.outgoingDeck = this.activeDeck;
    const incoming = this.createDeck(nextTrack, 0.001, 0);
    this.activeDeck = incoming;
    this.isPlaying = true;

    const now = ctx.currentTime;
    const safeDur = Math.max(1.2, durationSec);

    if (this.outgoingDeck) {
      this.outgoingDeck.deckGain.gain.cancelScheduledValues(now);
      this.outgoingDeck.deckGain.gain.setValueAtTime(
        Math.max(0.001, this.outgoingDeck.deckGain.gain.value),
        now
      );
      this.outgoingDeck.deckGain.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);
    }

    incoming.deckGain.gain.cancelScheduledValues(now);
    incoming.deckGain.gain.setValueAtTime(0.001, now);
    incoming.deckGain.gain.exponentialRampToValueAtTime(1.0, now + safeDur);

    const retiring = this.outgoingDeck;
    this.crossfadeTimer = window.setTimeout(() => {
      this.stopDeckRef(retiring);
      if (this.outgoingDeck === retiring) {
        this.outgoingDeck = null;
      }
      this.crossfadeTimer = null;
    }, safeDur * 1000 + 80);
  }

  public getMetrics(): AudioMetrics {
    if (!this.analyser || !this.isPlaying) {
      this.bins.fill(0);
      return { bass: 0, mid: 0, treble: 0, energy: 0, bins: this.bins };
    }

    this.analyser.getByteFrequencyData(this.bins);
    const len = this.bins.length || 1;
    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;

    const bassEnd = Math.max(1, Math.floor(len * 0.18));
    const midEnd = Math.max(bassEnd + 1, Math.floor(len * 0.55));

    for (let i = 0; i < len; i++) {
      const val = this.bins[i] / 255;
      if (i < bassEnd) bassSum += val;
      else if (i < midEnd) midSum += val;
      else trebleSum += val;
    }

    const bass = bassSum / bassEnd;
    const mid = midSum / Math.max(1, midEnd - bassEnd);
    const treble = trebleSum / Math.max(1, len - midEnd);
    const energy = bass * 0.5 + mid * 0.32 + treble * 0.18;

    return { bass, mid, treble, energy, bins: this.bins };
  }

  private stopDeckRef(deck: ActiveDeck | null): void {
    if (!deck) return;
    try {
      deck.cleanup();
    } catch {
      // Ignore cleanup errors
    }
  }

  private stopAllDecks(): void {
    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }
    this.stopDeckRef(this.activeDeck);
    this.stopDeckRef(this.outgoingDeck);
    this.activeDeck = null;
    this.outgoingDeck = null;
  }

  public dispose(): void {
    this.stopAllDecks();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
