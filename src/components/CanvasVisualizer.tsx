import React, { useEffect, useRef } from 'react';
import { synthEngine } from '../audio/synthEngine';

export type VisualizerMode = 'bars' | 'wave' | 'pulse';

interface CanvasVisualizerProps {
  isPlaying: boolean;
  accentHex?: string;
  mode?: VisualizerMode;
  className?: string;
  compact?: boolean;
  /** Optional playback clock (seconds) for beat-reactive fallback on external streams */
  currentTime?: number;
  /** Optional track identifier to give each song a unique visual rhythm */
  seedKey?: string;
  /** Optional volume level (0..1) scaling reactive amplitude */
  volume?: number;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % 10000;
}

/**
 * High-DPI 60fps HTML5 Canvas audio visualizer.
 * Uses true Web Audio API FFT (AnalyserNode) for built-in & uploaded local audio files,
 * and seamlessly switches to a deterministic, beat-reactive harmonic visualizer for
 * YouTube and live radio streams so every song in IKtunes comes alive.
 */
export const CanvasVisualizer: React.FC<CanvasVisualizerProps> = ({
  isPlaying,
  accentHex = '#3b82f6',
  mode = 'bars',
  className = 'h-32 w-full',
  compact = false,
  currentTime = 0,
  seedKey = 'iktunes',
  volume = 0.85,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<Float32Array>(new Float32Array(64));
  const peaksRef = useRef<Float32Array>(new Float32Array(64));
  const phaseRef = useRef(0);
  const currentTimeRef = useRef(currentTime);
  const volumeRef = useRef(volume);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const seed = hashSeed(seedKey);
    const baseBpm = 88 + (seed % 52); // 88..139 BPM feel per song
    const beatHz = baseBpm / 60;
    const freqData = new Uint8Array(new ArrayBuffer(64));
    let rafId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (width <= 0 || height <= 0) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      const hasLiveFft = synthEngine.getFrequencyData(freqData);
      phaseRef.current += isPlaying && !prefersReduced ? 0.036 : 0.008;

      const t = phaseRef.current + currentTimeRef.current * 0.25;
      const volScale = isPlaying ? Math.max(0.28, Math.min(1, volumeRef.current)) : 0;

      // Check if Web Audio FFT actually carries energy (not silent YouTube/radio iframe)
      let fftEnergy = 0;
      if (hasLiveFft) {
        for (let i = 0; i < 32; i++) fftEnergy += freqData[i];
      }
      const useFft = hasLiveFft && fftEnergy > 40;

      const smoothed = smoothedRef.current;
      const peaks = peaksRef.current;

      // Beat envelope for rhythmic external-stream visualization
      const beatCycle = Math.pow(0.5 + 0.5 * Math.sin(t * beatHz * Math.PI * 1.15 + seed * 0.1), 3);
      const phraseCycle = 0.68 + 0.32 * Math.sin(t * 0.42 + seed * 0.03);

      for (let i = 0; i < 64; i++) {
        let raw = 0;
        if (useFft) {
          raw = freqData[i] / 255;
        } else if (isPlaying) {
          const normI = i / 63;
          // Bass punch on left, vocals/melody in middle, airy shimmer on right
          const bassShape = Math.exp(-Math.pow((normI - 0.12) / 0.22, 2));
          const midShape = Math.exp(-Math.pow((normI - 0.42) / 0.28, 2));
          const hiShape = Math.exp(-Math.pow((normI - 0.78) / 0.25, 2));

          const osc1 = 0.5 + 0.5 * Math.sin(t * 3.1 + i * 0.38 + seed);
          const osc2 = 0.5 + 0.5 * Math.cos(t * 5.2 - i * 0.54 + seed * 0.3);
          const osc3 = 0.5 + 0.5 * Math.sin(t * 7.8 + i * 0.91);

          raw =
            (bassShape * (0.42 + 0.58 * beatCycle) +
              midShape * (0.28 + 0.5 * osc1 * phraseCycle) +
              hiShape * (0.16 + 0.38 * osc2 * osc3)) *
            volScale;
          raw = Math.min(0.98, Math.max(0.05, raw));
        } else {
          raw = 0.03;
        }

        const lerp = raw > smoothed[i] ? 0.34 : 0.13;
        smoothed[i] = smoothed[i] + (raw - smoothed[i]) * lerp;

        if (smoothed[i] >= peaks[i]) {
          peaks[i] = smoothed[i];
        } else {
          peaks[i] = Math.max(0, peaks[i] - 0.0085);
        }
      }

      if (mode === 'pulse') {
        const cx = width / 2;
        const cy = height / 2;
        const baseR = Math.min(width, height) * (compact ? 0.24 : 0.22);
        const maxSpike = Math.min(width, height) * 0.22;
        const ringCount = compact ? 36 : 64;

        // Average bass energy drives core breathing glow
        let bass = 0;
        for (let i = 0; i < 10; i++) bass += smoothed[i];
        bass /= 10;

        const halo = ctx.createRadialGradient(
          cx,
          cy,
          baseR * 0.4,
          cx,
          cy,
          baseR + maxSpike * (0.65 + bass * 0.9)
        );
        halo.addColorStop(0, `${accentHex}55`);
        halo.addColorStop(0.55, 'rgba(56,189,248,0.18)');
        halo.addColorStop(1, 'rgba(4,8,18,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + maxSpike * 1.4, 0, Math.PI * 2);
        ctx.fill();

        // Radial frequency spokes
        for (let i = 0; i < ringCount; i++) {
          const angle = (i / ringCount) * Math.PI * 2 - Math.PI / 2 + phaseRef.current * 0.18;
          const bin = Math.min(48, Math.floor((i / ringCount) * 44));
          const val = smoothed[bin];
          const r0 = baseR + bass * 6;
          const r1 = r0 + Math.max(4, val * maxSpike);
          const x0 = cx + Math.cos(angle) * r0;
          const y0 = cy + Math.sin(angle) * r0;
          const x1 = cx + Math.cos(angle) * r1;
          const y1 = cy + Math.sin(angle) * r1;

          const grad = ctx.createLinearGradient(x0, y0, x1, y1);
          grad.addColorStop(0, accentHex);
          grad.addColorStop(0.55, '#38bdf8');
          grad.addColorStop(1, '#e0f2fe');

          ctx.strokeStyle = grad;
          ctx.lineWidth = compact ? 2 : 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }

        // Inner glowing ring
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 0.96 + bass * 6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (mode === 'wave') {
        const midY = height * 0.54;
        const layers = [
          { amp: 0.44, freq: 1.0, phase: 0, alpha: 0.24, width: 1.5, fill: true },
          { amp: 0.36, freq: 1.38, phase: 1.7, alpha: 0.48, width: 2, fill: false },
          { amp: 0.5, freq: 0.86, phase: 3.1, alpha: 0.96, width: 2.4, fill: false },
        ];

        layers.forEach((layer) => {
          const gradient = ctx.createLinearGradient(0, 0, width, 0);
          gradient.addColorStop(0, `${accentHex}55`);
          gradient.addColorStop(0.35, '#38bdf8');
          gradient.addColorStop(0.5, '#e0f2fe');
          gradient.addColorStop(0.65, '#60a5fa');
          gradient.addColorStop(1, `${accentHex}55`);

          ctx.beginPath();
          const steps = compact ? 40 : 64;
          for (let s = 0; s <= steps; s++) {
            const p = s / steps;
            const x = p * width;
            const bin = Math.min(48, Math.floor(p * 44));
            const energy = smoothed[bin] || 0;
            const envelope = Math.sin(p * Math.PI);
            const idleWave = isPlaying ? 0.08 : 0.025;
            const yOffset =
              Math.sin(p * Math.PI * 3.4 * layer.freq + phaseRef.current * 1.15 + layer.phase) *
              (energy + idleWave) *
              height *
              layer.amp *
              envelope;
            const y = midY + yOffset;
            if (s === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }

          ctx.strokeStyle = gradient;
          ctx.lineWidth = layer.width;
          ctx.globalAlpha = layer.alpha;
          ctx.stroke();

          if (layer.fill) {
            ctx.lineTo(width, height);
            ctx.lineTo(0, height);
            ctx.closePath();
            const fillGrad = ctx.createLinearGradient(0, midY - height * 0.25, 0, height);
            fillGrad.addColorStop(0, `${accentHex}44`);
            fillGrad.addColorStop(1, 'rgba(4, 8, 18, 0)');
            ctx.fillStyle = fillGrad;
            ctx.globalAlpha = 0.55;
            ctx.fill();
          }
        });
        ctx.globalAlpha = 1;
      } else {
        // Harmonic Spectrum Bars with subtle mirror reflection & peak caps
        const barCount = compact ? 26 : 48;
        const gap = compact ? 3 : 4;
        const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
        const baseline = compact ? height * 0.92 : height * 0.78;
        const maxBarH = compact ? height * 0.8 : height * 0.68;

        for (let i = 0; i < barCount; i++) {
          const bin = Math.min(50, Math.floor((i / barCount) * 44));
          const val = smoothed[bin];
          const barH = Math.max(3, Math.pow(val, 0.88) * maxBarH);
          const x = i * (barWidth + gap);
          const y = baseline - barH;
          const radius = Math.min(barWidth / 2, 4);

          const barGrad = ctx.createLinearGradient(0, y, 0, baseline);
          barGrad.addColorStop(0, '#f0f9ff');
          barGrad.addColorStop(0.32, '#38bdf8');
          barGrad.addColorStop(0.7, '#3b82f6');
          barGrad.addColorStop(1, `${accentHex}66`);

          ctx.fillStyle = barGrad;
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barH, [radius, radius, 1, 1]);
          ctx.fill();

          if (!compact) {
            const reflH = barH * 0.28;
            const reflGrad = ctx.createLinearGradient(0, baseline + 2, 0, baseline + 2 + reflH);
            reflGrad.addColorStop(0, 'rgba(56,189,248,0.34)');
            reflGrad.addColorStop(1, 'rgba(4, 8, 18, 0)');
            ctx.fillStyle = reflGrad;
            ctx.beginPath();
            ctx.roundRect(x, baseline + 2, barWidth, reflH, [1, 1, radius, radius]);
            ctx.fill();

            const peakH = Math.pow(peaks[bin], 0.88) * maxBarH;
            if (peakH > 6) {
              ctx.fillStyle = 'rgba(224, 242, 254, 0.82)';
              ctx.fillRect(x, baseline - peakH - 3, barWidth, 1.5);
            }
          }
        }
      }

      if (!prefersReduced || isPlaying) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [isPlaying, accentHex, mode, compact, seedKey]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="Live audio visualizer"
      className={`block select-none ${className}`}
    />
  );
};
