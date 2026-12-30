import type { Track } from '../types/music';

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Self-contained Web Audio API music engine supporting both:
 *  1. Original royalty-free synthesized tracks (including Carnatic/Tamil raga fusion)
 *  2. User-uploaded local audio files (.mp3, .m4a, .wav, .ogg, .flac) routed through
 *     the exact same master gain & live AnalyserNode for real-time canvas visualization.
 */
class IKtunesSynthEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private delayFeedback: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // HTML5 Audio element for user-uploaded personal music files (CORS-safe blob URLs -> AnalyserNode)
  private mediaEl: HTMLAudioElement | null = null;
  private mediaSource: MediaElementAudioSourceNode | null = null;
  private usingLocalAudio = false;

  // Separate plain HTML5 Audio element for official external 30s previews (no crossOrigin so CDN never silences)
  private externalEl: HTMLAudioElement | null = null;
  private usingExternalAudio = false;

  private activeTrack: Track | null = null;
  private isPlaying = false;
  private userPaused = false;
  private liveReconnectTimer: number | null = null;
  private liveReconnectAttempts = 0;
  private volume = 0.78;
  private muted = false;

  // Timeline tracking (for synth mode)
  private elapsedAtAnchor = 0;
  private anchorCtxTime = 0;
  private nextStepIndex = 0;
  private nextStepTime = 0;
  private schedulerId: number | null = null;
  private activeVoices = new Set<AudioNode>();

  // Callbacks
  private onTimeUpdate: ((currentTime: number) => void) | null = null;
  private onEnded: (() => void) | null = null;
  private onExternalStatus:
    | ((status: 'idle' | 'loading' | 'playing' | 'paused' | 'unavailable') => void)
    | null = null;
  private lastReportedSec = -1;

  public setCallbacks(opts: {
    onTimeUpdate: (currentTime: number) => void;
    onEnded: () => void;
    onExternalStatus?: (
      status: 'idle' | 'loading' | 'playing' | 'paused' | 'unavailable'
    ) => void;
  }): void {
    this.onTimeUpdate = opts.onTimeUpdate;
    this.onEnded = opts.onEnded;
    this.onExternalStatus = opts.onExternalStatus ?? null;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.5;
      compressor.attack.value = 0.01;
      compressor.release.value = 0.22;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.8;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;

      this.dryGain = this.ctx.createGain();
      this.dryGain.gain.value = 0.9;

      // Algorithmic lush stereo reverb
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this.createReverbImpulse(this.ctx, 2.8, 2.6);
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.36;

      // Soft ambient echo delay
      this.delayNode = this.ctx.createDelay(1.2);
      this.delayNode.delayTime.value = 0.375;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.32;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2100;
      this.delaySend = this.ctx.createGain();
      this.delaySend.gain.value = 0.28;

      this.dryGain.connect(compressor);
      this.reverbSend.connect(this.reverbNode);
      this.reverbNode.connect(compressor);

      this.delaySend.connect(this.delayNode);
      this.delayNode.connect(delayFilter);
      delayFilter.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      delayFilter.connect(compressor);

      compressor.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      // White noise buffer for hi-hats & snares
      const length = this.ctx.sampleRate * 1.5;
      this.noiseBuffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return this.ctx;
  }

  private ensureMediaElement(ctx: AudioContext): HTMLAudioElement {
    if (!this.mediaEl) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.addEventListener('timeupdate', () => {
        if (!this.usingLocalAudio) return;
        this.elapsedAtAnchor = el.currentTime;
        this.onTimeUpdate?.(el.currentTime);
      });
      el.addEventListener('ended', () => {
        if (!this.usingLocalAudio) return;
        this.isPlaying = false;
        this.onEnded?.();
      });
      this.mediaEl = el;

      if (this.masterGain) {
        this.mediaSource = ctx.createMediaElementSource(el);
        this.mediaSource.connect(this.masterGain);
      }
    }
    return this.mediaEl;
  }

  private scheduleLiveReconnect(): void {
    if (
      this.userPaused ||
      !this.usingExternalAudio ||
      !this.activeTrack?.isLiveStream ||
      !this.activeTrack.externalPreviewUrl ||
      this.liveReconnectAttempts >= 4
    ) {
      return;
    }
    if (this.liveReconnectTimer !== null) return;
    const delayMs = Math.min(8000, 1500 * Math.pow(1.6, this.liveReconnectAttempts));
    this.liveReconnectAttempts += 1;
    this.liveReconnectTimer = window.setTimeout(() => {
      this.liveReconnectTimer = null;
      if (this.userPaused || !this.usingExternalAudio || !this.activeTrack?.isLiveStream) return;
      const el = this.externalEl;
      const url = this.activeTrack.externalPreviewUrl;
      if (!el || !url) return;
      el.src = url;
      el.load();
      void el.play().then(
        () => {
          this.liveReconnectAttempts = 0;
          this.isPlaying = true;
          this.onExternalStatus?.('playing');
        },
        () => {
          this.scheduleLiveReconnect();
        }
      );
    }, delayMs);
  }

  private clearLiveReconnect(): void {
    if (this.liveReconnectTimer !== null) {
      window.clearTimeout(this.liveReconnectTimer);
      this.liveReconnectTimer = null;
    }
  }

  private ensureExternalElement(): HTMLAudioElement {
    if (!this.externalEl) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.volume = this.muted ? 0 : this.volume;
      el.muted = this.muted;
      el.addEventListener('timeupdate', () => {
        if (!this.usingExternalAudio) return;
        this.elapsedAtAnchor = el.currentTime;
        this.onTimeUpdate?.(el.currentTime);
      });
      el.addEventListener('playing', () => {
        if (!this.usingExternalAudio) return;
        this.clearLiveReconnect();
        this.liveReconnectAttempts = 0;
        this.isPlaying = true;
        this.onExternalStatus?.('playing');
      });
      el.addEventListener('waiting', () => {
        if (!this.usingExternalAudio) return;
        this.onExternalStatus?.('loading');
      });
      el.addEventListener('stalled', () => {
        if (!this.usingExternalAudio) return;
        if (this.activeTrack?.isLiveStream && !this.userPaused) {
          this.scheduleLiveReconnect();
        }
      });
      el.addEventListener('pause', () => {
        if (!this.usingExternalAudio) return;
        if (!el.ended) {
          this.isPlaying = false;
          this.onExternalStatus?.('paused');
        }
      });
      el.addEventListener('error', () => {
        if (!this.usingExternalAudio) return;
        if (this.activeTrack?.isLiveStream && !this.userPaused && this.liveReconnectAttempts < 4) {
          this.onExternalStatus?.('loading');
          this.scheduleLiveReconnect();
          return;
        }
        this.isPlaying = false;
        this.onExternalStatus?.('unavailable');
      });
      el.addEventListener('ended', () => {
        if (!this.usingExternalAudio) return;
        if (this.activeTrack?.isLiveStream && !this.userPaused) {
          this.scheduleLiveReconnect();
          return;
        }
        this.isPlaying = false;
        this.onExternalStatus?.('paused');
        this.onEnded?.();
      });
      this.externalEl = el;
    }
    return this.externalEl;
  }

  private createReverbImpulse(
    ctx: AudioContext,
    duration: number,
    decay: number
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        channel[i] = (Math.random() * 2 - 1) * env * 0.55;
      }
    }
    return impulse;
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.isPlaying || this.usingExternalAudio) {
      target.fill(0);
      return false;
    }
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  public setVolume(nextVolume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume * 0.8;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    }
    if (this.externalEl) {
      this.externalEl.volume = this.muted ? 0 : this.volume;
      this.externalEl.muted = this.muted;
    }
  }

  public getCurrentTime(): number {
    if (!this.activeTrack) return 0;
    if (this.usingExternalAudio && this.externalEl) {
      if (this.activeTrack.isLiveStream) {
        return Math.max(0, this.externalEl.currentTime || 0);
      }
      return Math.min(
        this.activeTrack.durationSec || this.externalEl.duration || 30,
        Math.max(0, this.externalEl.currentTime || 0)
      );
    }
    if (this.usingLocalAudio && this.mediaEl) {
      return Math.min(
        this.activeTrack.durationSec || this.mediaEl.duration || 0,
        Math.max(0, this.mediaEl.currentTime || 0)
      );
    }
    if (!this.isPlaying || !this.ctx) {
      return Math.min(this.activeTrack.durationSec, Math.max(0, this.elapsedAtAnchor));
    }
    const elapsed = this.elapsedAtAnchor + (this.ctx.currentTime - this.anchorCtxTime);
    return Math.min(this.activeTrack.durationSec, Math.max(0, elapsed));
  }

  public async play(track: Track, startSec = 0): Promise<boolean> {
    this.userPaused = false;
    this.clearLiveReconnect();
    this.liveReconnectAttempts = 0;
    this.stopSchedulerOnly();
    this.killVoices();
    this.activeTrack = track;

    // Mode C: Official external 30-second preview (e.g. Apple Music / iTunes Search API)
    if (track.isExternal) {
      if (this.mediaEl) this.mediaEl.pause();
      this.usingLocalAudio = false;
      this.usingExternalAudio = true;

      if (!track.externalPreviewUrl) {
        if (this.externalEl) this.externalEl.pause();
        this.isPlaying = false;
        this.elapsedAtAnchor = 0;
        this.onTimeUpdate?.(0);
        this.onExternalStatus?.('unavailable');
        return false;
      }

      const el = this.ensureExternalElement();
      el.volume = this.muted ? 0 : this.volume;
      el.muted = this.muted;
      this.onExternalStatus?.('loading');

      if (el.src !== track.externalPreviewUrl) {
        el.src = track.externalPreviewUrl;
      }
      if (!track.isLiveStream) {
        try {
          el.currentTime = Math.max(0, startSec);
        } catch {
          // Ignore seek before metadata ready
        }
      }

      try {
        await el.play();
        this.isPlaying = true;
        this.onExternalStatus?.('playing');
        return true;
      } catch {
        this.isPlaying = false;
        this.onExternalStatus?.('unavailable');
        return false;
      }
    }

    // Switching back from external preview
    if (this.externalEl) {
      this.externalEl.pause();
    }
    this.usingExternalAudio = false;
    this.onExternalStatus?.('idle');

    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore autoplay rejection gracefully
      }
    }

    // Mode A: User-uploaded personal audio file
    if (track.isLocal && track.localAudioUrl) {
      this.usingLocalAudio = true;
      const el = this.ensureMediaElement(ctx);
      if (el.src !== track.localAudioUrl) {
        el.src = track.localAudioUrl;
      }
      el.currentTime = Math.max(0, startSec);
      this.isPlaying = true;
      try {
        await el.play();
        return true;
      } catch {
        this.isPlaying = false;
        return false;
      }
    }

    // Mode B: Original synthesized soundtrack
    if (this.mediaEl) {
      this.mediaEl.pause();
    }
    this.usingLocalAudio = false;
    this.isPlaying = true;

    const clampedStart = Math.max(0, Math.min(track.durationSec - 0.1, startSec));
    this.elapsedAtAnchor = clampedStart;
    this.anchorCtxTime = ctx.currentTime;
    this.lastReportedSec = -1;

    const secondsPerStep = 60 / track.synth.bpm / 4;
    this.nextStepIndex = Math.floor(clampedStart / secondsPerStep);
    this.nextStepTime = ctx.currentTime + 0.04;

    if (this.delayNode) {
      const dottedEighth = (60 / track.synth.bpm) * 0.75;
      this.delayNode.delayTime.setTargetAtTime(
        Math.min(1.1, dottedEighth),
        ctx.currentTime,
        0.08
      );
    }

    const stepInBar = this.nextStepIndex % 16;
    if (stepInBar > 2) {
      const barIdx = Math.floor(this.nextStepIndex / 16);
      const chord = track.synth.chords[barIdx % track.synth.chords.length];
      this.triggerPadChord(chord, ctx.currentTime + 0.01, secondsPerStep * 12, track);
    }

    this.schedulerId = window.setInterval(() => this.tick(), 40);
    this.tick();
    return true;
  }

  public pause(): void {
    this.userPaused = true;
    this.clearLiveReconnect();
    if (!this.isPlaying) return;
    if (this.usingExternalAudio && this.externalEl) {
      this.elapsedAtAnchor = this.externalEl.currentTime;
      this.externalEl.pause();
      this.isPlaying = false;
      this.onExternalStatus?.('paused');
      return;
    }
    if (this.usingLocalAudio && this.mediaEl) {
      this.elapsedAtAnchor = this.mediaEl.currentTime;
      this.mediaEl.pause();
      this.isPlaying = false;
      return;
    }
    this.elapsedAtAnchor = this.getCurrentTime();
    this.isPlaying = false;
    this.stopSchedulerOnly();
    this.killVoices();
  }

  public seek(seconds: number): void {
    if (!this.activeTrack) return;
    const clamped = Math.max(0, Math.min(this.activeTrack.durationSec, seconds));
    if (this.usingExternalAudio && this.externalEl) {
      try {
        this.externalEl.currentTime = clamped;
      } catch {
        // Ignore seek error before ready
      }
      this.elapsedAtAnchor = clamped;
      this.onTimeUpdate?.(clamped);
      return;
    }
    if (this.usingLocalAudio && this.mediaEl) {
      this.mediaEl.currentTime = clamped;
      this.elapsedAtAnchor = clamped;
      this.onTimeUpdate?.(clamped);
      return;
    }
    if (this.isPlaying) {
      void this.play(this.activeTrack, clamped);
    } else {
      this.elapsedAtAnchor = clamped;
      this.onTimeUpdate?.(clamped);
    }
  }

  public stop(): void {
    this.userPaused = true;
    this.clearLiveReconnect();
    this.liveReconnectAttempts = 0;
    this.isPlaying = false;
    this.elapsedAtAnchor = 0;
    this.stopSchedulerOnly();
    this.killVoices();
    if (this.mediaEl) {
      this.mediaEl.pause();
    }
    if (this.externalEl) {
      this.externalEl.pause();
    }
    this.usingExternalAudio = false;
    this.onExternalStatus?.('idle');
  }

  public destroy(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private stopSchedulerOnly(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private killVoices(): void {
    this.activeVoices.forEach((node) => {
      try {
        if ('stop' in node && typeof (node as OscillatorNode).stop === 'function') {
          (node as OscillatorNode).stop();
        }
        node.disconnect();
      } catch {
        // Already stopped
      }
    });
    this.activeVoices.clear();
  }

  private trackVoice(node: AudioNode, endTime: number): void {
    this.activeVoices.add(node);
    const delayMs = Math.max(50, (endTime - (this.ctx?.currentTime ?? 0)) * 1000 + 250);
    window.setTimeout(() => {
      this.activeVoices.delete(node);
    }, delayMs);
  }

  private tick(): void {
    if (!this.isPlaying || !this.ctx || !this.activeTrack || this.usingLocalAudio) {
      return;
    }

    const currentTime = this.getCurrentTime();
    if (currentTime >= this.activeTrack.durationSec) {
      this.stopSchedulerOnly();
      this.isPlaying = false;
      this.elapsedAtAnchor = this.activeTrack.durationSec;
      this.onTimeUpdate?.(this.activeTrack.durationSec);
      this.onEnded?.();
      return;
    }

    if (Math.abs(currentTime - this.lastReportedSec) >= 0.12) {
      this.lastReportedSec = currentTime;
      this.onTimeUpdate?.(currentTime);
    }

    const track = this.activeTrack;
    const secondsPerStep = 60 / track.synth.bpm / 4;
    const lookahead = 0.16;

    while (this.nextStepTime < this.ctx.currentTime + lookahead) {
      const swingOffset =
        this.nextStepIndex % 2 === 1 ? secondsPerStep * track.synth.swing : 0;
      const playAt = this.nextStepTime + swingOffset;
      this.scheduleStep(track, this.nextStepIndex, playAt, secondsPerStep);
      this.nextStepTime += secondsPerStep;
      this.nextStepIndex += 1;
    }
  }

  private scheduleStep(
    track: Track,
    stepIndex: number,
    time: number,
    stepDur: number
  ): void {
    const { synth } = track;
    const stepInBar = stepIndex % 16;
    const barIndex = Math.floor(stepIndex / 16);
    const chord = synth.chords[barIndex % synth.chords.length];
    const section = Math.floor(barIndex / 4) % 4;

    const elapsedApprox = stepIndex * stepDur;
    let envelopeMul = 1;
    if (elapsedApprox < 2.2) {
      envelopeMul = 0.45 + 0.55 * (elapsedApprox / 2.2);
    } else if (track.durationSec - elapsedApprox < 6) {
      envelopeMul = Math.max(0.12, (track.durationSec - elapsedApprox) / 6);
    }

    // 1. Lush pad chords or warm tanpura drone for Carnatic/Tamil tracks
    if (stepInBar === 0) {
      if (synth.style === 'carnatic') {
        const root = synth.chords[0][0];
        this.triggerTanpuraDrone(root, time, stepDur * 17, envelopeMul);
      }
      this.triggerPadChord(chord, time, stepDur * 16.5, track, envelopeMul);
    }

    // 2. Keys / rhythmic chord layer
    if (synth.style === 'lofi' || synth.style === 'downtempo' || synth.style === 'piano') {
      if (stepInBar === 0 || (stepInBar === 10 && section !== 3)) {
        this.triggerKeysChord(chord, time, stepDur * 7.5, track, envelopeMul);
      }
    } else if (synth.style === 'deephouse') {
      if (stepInBar === 2 || stepInBar === 6 || stepInBar === 10 || stepInBar === 14) {
        if (section !== 3 || stepInBar === 6) {
          this.triggerKeysChord(chord, time, stepDur * 1.8, track, envelopeMul * 0.72);
        }
      }
    } else if (synth.style === 'carnatic') {
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 12) {
        this.triggerKeysChord(chord, time, stepDur * 5.2, track, envelopeMul * 0.7);
      }
    }

    // 3. Bassline
    const bassRoot = chord[0] - 12;
    if (synth.style === 'deephouse') {
      if (stepInBar % 4 === 2 || stepInBar === 15) {
        this.triggerBass(bassRoot, time, stepDur * 1.8, track, 0.36 * envelopeMul);
      }
    } else if (synth.style === 'synthwave') {
      if (stepInBar % 2 === 0 && section !== 3) {
        const octaveBump = stepInBar % 4 === 2 ? 12 : 0;
        this.triggerBass(bassRoot + octaveBump, time, stepDur * 1.5, track, 0.26 * envelopeMul);
      } else if (stepInBar === 0) {
        this.triggerBass(bassRoot, time, stepDur * 12, track, 0.25 * envelopeMul);
      }
    } else if (synth.style === 'carnatic') {
      if (stepInBar === 0 || stepInBar === 8) {
        this.triggerBass(bassRoot, time, stepDur * 6.5, track, 0.24 * envelopeMul);
      }
    } else if (synth.style === 'lofi' || synth.style === 'downtempo') {
      if (stepInBar === 0 || stepInBar === 6 || stepInBar === 11) {
        const note = stepInBar === 11 ? chord[2] - 12 : bassRoot;
        this.triggerBass(note, time, stepDur * 3.8, track, 0.28 * envelopeMul);
      }
    } else if (stepInBar === 0) {
      this.triggerBass(bassRoot, time, stepDur * 15, track, 0.2 * envelopeMul);
    }

    // 4. Melodic lead / bansuri-like glide for Carnatic tracks
    const r = seededRandom(synth.seed * 17 + stepIndex * 31);
    if (synth.style === 'carnatic') {
      // Flowing South Indian raga phrase with gentle gamaka pitch bend
      if ((stepInBar % 2 === 0 && r > 0.28) || stepInBar === 0) {
        const idx =
          Math.floor(
            seededRandom(synth.seed * 11 + barIndex * 5 + stepInBar * 3) *
              synth.melodyScale.length
          ) % synth.melodyScale.length;
        const prevIdx = Math.max(0, idx - (r > 0.5 ? 1 : 0));
        this.triggerBansuriLead(
          synth.melodyScale[prevIdx],
          synth.melodyScale[idx],
          time,
          stepDur * (r > 0.65 ? 4.5 : 2.6),
          0.16 * synth.arpLevel * envelopeMul
        );
      }
    } else {
      const arpActive =
        (synth.style === 'ambient' && stepInBar % 4 === 0) ||
        (synth.style === 'piano' && stepInBar % 2 === 0 && r > 0.34) ||
        (synth.style === 'synthwave' && stepInBar % 2 === 0 && section >= 1) ||
        (synth.style === 'deephouse' && stepInBar % 2 === 0 && section >= 1 && section !== 3) ||
        ((synth.style === 'lofi' || synth.style === 'downtempo') &&
          stepInBar % 2 === 0 &&
          r > 0.42);

      if (arpActive && synth.arpLevel > 0.05) {
        const idx =
          Math.floor(
            seededRandom(synth.seed * 13 + barIndex * 7 + stepInBar * 3) *
              synth.melodyScale.length
          ) % synth.melodyScale.length;
        const midi = synth.melodyScale[idx];
        this.triggerLeadPluck(
          midi,
          time,
          synth.style === 'ambient' || synth.style === 'piano'
            ? stepDur * 5.2
            : stepDur * 2.2,
          track,
          synth.arpLevel * 0.2 * envelopeMul
        );
      }
    }

    // 5. Percussion (Adi-tala inspired 8-beat groove for Carnatic tracks)
    const drumAmt = synth.drumLevel * envelopeMul * (section === 3 ? 0.35 : 1);
    if (drumAmt > 0.05) {
      if (synth.style === 'carnatic') {
        if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
          this.triggerTablaThump(time, 0.3 * drumAmt, stepInBar === 0 ? 110 : 138);
        }
        if (stepInBar === 4 || stepInBar === 12 || stepInBar === 14) {
          this.triggerTablaRim(time, 0.14 * drumAmt);
        }
        if (stepInBar % 2 === 0) {
          this.triggerHat(time, 0.045 * drumAmt, 0.035);
        }
      } else if (synth.style === 'deephouse') {
        if (stepInBar % 4 === 0) this.triggerKick(time, 0.38 * drumAmt);
        if (stepInBar === 4 || stepInBar === 12) this.triggerClap(time, 0.16 * drumAmt);
        if (stepInBar % 4 === 2) this.triggerHat(time, 0.12 * drumAmt, 0.11);
        if (stepInBar % 2 === 1) this.triggerHat(time, 0.045 * drumAmt, 0.035);
      } else if (synth.style === 'synthwave') {
        if (stepInBar === 0 || stepInBar === 8 || stepInBar === 10)
          this.triggerKick(time, 0.34 * drumAmt);
        if (stepInBar === 4 || stepInBar === 12) this.triggerClap(time, 0.18 * drumAmt);
        if (stepInBar % 2 === 0) this.triggerHat(time, 0.075 * drumAmt, 0.05);
      } else if (synth.style === 'lofi' || synth.style === 'downtempo') {
        if (stepInBar === 0 || stepInBar === 7 || stepInBar === 10)
          this.triggerKick(time, 0.3 * drumAmt);
        if (stepInBar === 4 || stepInBar === 12) this.triggerClap(time, 0.13 * drumAmt);
        if (stepInBar % 2 === 0) this.triggerHat(time, 0.06 * drumAmt, 0.045);
      } else if (synth.style === 'ambient' && stepInBar === 0 && barIndex % 2 === 0) {
        this.triggerKick(time, 0.14 * drumAmt);
      }
    }
  }

  private triggerTanpuraDrone(
    rootMidi: number,
    time: number,
    duration: number,
    gainMul: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;

    const env = ctx.createGain();
    const peak = 0.028 * gainMul;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.8);
    env.gain.setValueAtTime(peak * 0.82, time + duration * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.5);

    filter.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);

    [rootMidi - 12, rootMidi - 5].forEach((midi, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), time);
      osc.detune.setValueAtTime(idx === 0 ? -3 : 4, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.55);
      this.trackVoice(osc, time + duration + 0.55);
    });
  }

  private triggerBansuriLead(
    fromMidi: number,
    toMidi: number,
    time: number,
    duration: number,
    level: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend || !this.delaySend) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(fromMidi), time);
    // Gentle South Indian gamaka glide into target note
    osc.frequency.exponentialRampToValueAtTime(
      midiToFreq(toMidi),
      time + Math.min(0.09, duration * 0.25)
    );

    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.value = 5.2;
    vibGain.gain.value = 3.2;
    vib.connect(vibGain);
    vibGain.connect(osc.detune);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1850;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.06);
    env.gain.setValueAtTime(level * 0.8, time + duration * 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.22);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);
    env.connect(this.delaySend);

    osc.start(time);
    vib.start(time);
    osc.stop(time + duration + 0.25);
    vib.stop(time + duration + 0.25);
    this.trackVoice(osc, time + duration + 0.25);
    this.trackVoice(vib, time + duration + 0.25);
  }

  private triggerTablaThump(time: number, level: number, startHz: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(64, time + 0.19);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    osc.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);
    osc.start(time);
    osc.stop(time + 0.3);
    this.trackVoice(osc, time + 0.3);
  }

  private triggerTablaRim(time: number, level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend) return;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, time);
    osc.frequency.exponentialRampToValueAtTime(280, time + 0.08);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.11);

    osc.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);
    osc.start(time);
    osc.stop(time + 0.13);
    this.trackVoice(osc, time + 0.13);
  }

  private triggerPadChord(
    chord: number[],
    time: number,
    duration: number,
    track: Track,
    gainMul = 1
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track.synth.brightness * 0.45, time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(220, track.synth.brightness * 0.9),
      time + duration * 0.45
    );
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(180, track.synth.brightness * 0.4),
      time + duration
    );

    const env = ctx.createGain();
    const peak = 0.055 * gainMul;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + Math.min(1.1, duration * 0.25));
    env.gain.setValueAtTime(peak * 0.88, time + duration * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.4);

    filter.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);

    chord.forEach((midi, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), time);
      osc.detune.setValueAtTime((i - 1.5) * 6, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.45);
      this.trackVoice(osc, time + duration + 0.45);
    });
  }

  private triggerKeysChord(
    chord: number[],
    time: number,
    duration: number,
    track: Track,
    gainMul = 1
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend) return;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track.synth.brightness * 1.15, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + duration);

    const env = ctx.createGain();
    const peak = 0.068 * gainMul;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.25);

    filter.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);

    chord.forEach((midi, idx) => {
      const osc = ctx.createOscillator();
      osc.type = track.synth.style === 'piano' ? 'triangle' : 'sine';
      const strum = idx * 0.014;
      osc.frequency.setValueAtTime(midiToFreq(midi + (idx === 0 ? 0 : 12)), time + strum);
      osc.connect(filter);
      osc.start(time + strum);
      osc.stop(time + duration + 0.3);
      this.trackVoice(osc, time + duration + 0.3);
    });
  }

  private triggerBass(
    midi: number,
    time: number,
    duration: number,
    track: Track,
    level: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain) return;

    const osc = ctx.createOscillator();
    osc.type = track.synth.style === 'synthwave' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track.synth.style === 'synthwave' ? 420 : 210, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.08);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.dryGain);

    osc.start(time);
    osc.stop(time + duration + 0.12);
    this.trackVoice(osc, time + duration + 0.12);
  }

  private triggerLeadPluck(
    midi: number,
    time: number,
    duration: number,
    track: Track,
    level: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain || !this.reverbSend || !this.delaySend) return;

    const osc = ctx.createOscillator();
    osc.type = track.synth.style === 'piano' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), time);

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(midiToFreq(midi) * 2, time);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.22;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track.synth.brightness * 1.4, time);
    filter.frequency.exponentialRampToValueAtTime(480, time + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.18);

    osc.connect(filter);
    subOsc.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);
    env.connect(this.delaySend);

    osc.start(time);
    subOsc.start(time);
    osc.stop(time + duration + 0.22);
    subOsc.stop(time + duration + 0.22);
    this.trackVoice(osc, time + duration + 0.22);
    this.trackVoice(subOsc, time + duration + 0.22);
  }

  private triggerKick(time: number, level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.dryGain) return;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.14);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.26);

    osc.connect(env);
    env.connect(this.dryGain);
    osc.start(time);
    osc.stop(time + 0.28);
    this.trackVoice(osc, time + 0.28);
  }

  private triggerClap(time: number, level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || !this.dryGain || !this.reverbSend) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 0.85;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.dryGain);
    env.connect(this.reverbSend);
    src.start(time);
    src.stop(time + 0.16);
    this.trackVoice(src, time + 0.16);
  }

  private triggerHat(time: number, level: number, duration: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer || !this.dryGain) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 7200;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(level, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.dryGain);
    src.start(time);
    src.stop(time + duration + 0.03);
    this.trackVoice(src, time + duration + 0.03);
  }
}

export const synthEngine = new IKtunesSynthEngine();
