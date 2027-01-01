import { useEffect, useRef } from 'react';
import type { AudioEngine } from '../audio/AudioEngine';
import type { AmbientPalette } from '../types/audio';

interface AdaptiveAuraVisualizerProps {
  audioEngine: AudioEngine;
  palette: AmbientPalette;
  isPlaying: boolean;
  lowSpecMode: boolean;
  hapticsEnabled: boolean;
  onHapticTransient: (intensity: number) => void;
}

export function AdaptiveAuraVisualizer({
  audioEngine,
  palette,
  isPlaying,
  lowSpecMode,
  hapticsEnabled,
  onHapticTransient,
}: AdaptiveAuraVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    palette,
    isPlaying,
    lowSpecMode,
    hapticsEnabled,
    onHapticTransient,
  });

  propsRef.current = {
    palette,
    isPlaying,
    lowSpecMode,
    hapticsEnabled,
    onHapticTransient,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastDrawTime = 0;
    let lastHapticTime = 0;
    let prevBass = 0;
    let smoothEnergy = 0;
    let phase = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = propsRef.current.lowSpecMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(240, Math.floor(rect.width * dpr));
      const h = Math.max(240, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);

      const {
        palette: curPalette,
        isPlaying: playing,
        lowSpecMode: lowSpec,
        hapticsEnabled: hapticsOn,
        onHapticTransient: emitHaptic,
      } = propsRef.current;

      // Frame rate throttling: 20fps in battery-saver mode, 60fps normal, 12fps when paused
      const minInterval = lowSpec ? 50 : playing ? 16 : 80;
      if (now - lastDrawTime < minInterval) return;
      const dt = Math.min(0.1, (now - lastDrawTime) / 1000 || 0.016);
      lastDrawTime = now;

      resize();
      const w = canvas.width;
      const h = canvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const minDim = Math.min(w, h);

      const metrics = audioEngine.getMetrics();
      const targetEnergy = playing ? metrics.energy : 0.06;
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.16;

      // Detect sub-bass transient for frequency-synced haptics
      if (
        playing &&
        hapticsOn &&
        metrics.bass - prevBass > 0.09 &&
        metrics.bass > 0.34 &&
        now - lastHapticTime > 260
      ) {
        lastHapticTime = now;
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(14);
          } catch {
            // Ignore unsupported vibration calls
          }
        }
        emitHaptic(Math.min(1, metrics.bass));
      }
      prevBass = metrics.bass;

      if (!prefersReducedMotion) {
        phase += dt * (playing ? 0.9 + smoothEnergy * 1.4 : 0.25);
      }

      ctx.clearRect(0, 0, w, h);

      // Base soft ambient aura behind album cover
      const baseRadius = minDim * (0.34 + smoothEnergy * 0.14);
      const grad = ctx.createRadialGradient(cx, cy, minDim * 0.12, cx, cy, baseRadius * 1.45);
      grad.addColorStop(0, curPalette.glow);
      grad.addColorStop(0.55, curPalette.primary);
      grad.addColorStop(1, 'rgba(6, 7, 10, 0)');

      ctx.save();
      ctx.globalAlpha = playing ? 0.68 + smoothEnergy * 0.25 : 0.38;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // In low-spec or reduced-motion mode, keep to a single clean breathing halo
      if (lowSpec || prefersReducedMotion) {
        ctx.save();
        ctx.strokeStyle = curPalette.accent;
        ctx.globalAlpha = 0.24 + smoothEnergy * 0.35;
        ctx.lineWidth = Math.max(1.5, minDim * 0.004);
        ctx.beginPath();
        ctx.arc(cx, cy, minDim * (0.33 + smoothEnergy * 0.06), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Harmonic radial spectrum wave ring behind artwork (symmetrically mirrored for seamless loop)
      const binCount = metrics.bins.length || 64;
      const maxUsableBin = Math.max(8, Math.floor(binCount * 0.6));
      const samplePoints = 96;
      const innerRing = minDim * 0.31;

      ctx.save();
      ctx.strokeStyle = curPalette.accent;
      ctx.lineWidth = Math.max(1.5, minDim * 0.0038);
      ctx.globalAlpha = playing ? 0.52 + smoothEnergy * 0.38 : 0.2;

      ctx.beginPath();
      for (let i = 0; i <= samplePoints; i++) {
        const progress = (i % samplePoints) / samplePoints;
        const t = progress * Math.PI * 2;
        const mirror = 1 - Math.abs(progress * 2 - 1); // 0 -> 1 -> 0 seamlessly
        const binIdx = Math.min(maxUsableBin - 1, Math.floor(mirror * maxUsableBin));
        const amp = playing ? metrics.bins[binIdx] / 255 : 0;
        const wave =
          Math.sin(t * 3 + phase) * minDim * 0.011 +
          Math.cos(t * 5 - phase * 0.7) * minDim * 0.007;
        const r = innerRing + wave + amp * minDim * 0.075;
        const x = cx + Math.cos(t) * r;
        const y = cy + Math.sin(t) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      // Secondary luminous fine outer filament
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = Math.max(1, minDim * 0.002);
      ctx.globalAlpha = playing ? 0.35 + metrics.treble * 0.35 : 0.12;
      ctx.beginPath();
      for (let i = 0; i <= samplePoints; i++) {
        const t = (i / samplePoints) * Math.PI * 2;
        const wave = Math.sin(t * 4 - phase * 1.1) * minDim * 0.01;
        const r = innerRing * 1.12 + wave + metrics.mid * minDim * 0.05;
        const x = cx + Math.cos(t) * r;
        const y = cy + Math.sin(t) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [audioEngine]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="aura-visualizer"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
