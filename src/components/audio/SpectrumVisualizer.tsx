import { useEffect, useRef } from 'react';
import type { VisualizationConfig } from '../../audio/types/dsp.types';
import { audioEngine } from '../../audio/core/AudioEngine';

interface SpectrumVisualizerProps {
  config: VisualizationConfig;
  isPlaying: boolean;
  height?: number;
  barCount?: number;
}

export function SpectrumVisualizer({
  config,
  isPlaying,
  height = 88,
  barCount = 40,
}: SpectrumVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const readAccentColors = () => {
      const rootStyles = getComputedStyle(document.documentElement);
      return {
        accent: rootStyles.getPropertyValue('--v-accent').trim() || '#e6645a',
        accentSoft: rootStyles.getPropertyValue('--v-accent-soft').trim() || '#f2a488',
      };
    };
    let { accent, accentSoft } = readAccentColors();
    const themeObserver = new MutationObserver(() => {
      const next = readAccentColors();
      accent = next.accent;
      accentSoft = next.accentSoft;
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'style'],
    });

    const renderFrame = () => {
      const width = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, width, h);

      const frame = audioEngine.getSpectrumFrame(config, barCount);

      if (config.mode === 'minimal') {
        const y = h - Math.max(4, frame.energy * (h - 8));
        ctx.fillStyle = accent;
        ctx.fillRect(0, y, width, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(0, h - 4, width * frame.energy, 4);
      } else if (config.mode === 'circular') {
        const cx = width / 2;
        const cy = h / 2;
        const radius = Math.min(cx, cy) * 0.48;
        const n = frame.bins.length;
        for (let i = 0; i < n; i += 1) {
          const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
          const amp = (frame.bins[i] ?? 0) * (Math.min(cx, cy) * 0.44);
          const x1 = cx + Math.cos(angle) * radius;
          const y1 = cy + Math.sin(angle) * radius;
          const x2 = cx + Math.cos(angle) * (radius + amp + 2);
          const y2 = cy + Math.sin(angle) * (radius + amp + 2);
          ctx.strokeStyle = i % 2 === 0 ? accent : accentSoft;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      } else if (config.mode === 'smooth') {
        ctx.beginPath();
        const n = frame.bins.length;
        for (let i = 0; i < n; i += 1) {
          const x = (i / Math.max(1, n - 1)) * width;
          const y = h - 4 - (frame.bins[i] ?? 0) * (h - 12);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = accentSoft;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      } else {
        const n = frame.bins.length;
        const gap = 2;
        const barW = Math.max(2, (width - gap * (n - 1)) / n);

        for (let i = 0; i < n; i += 1) {
          const amp = frame.bins[i] ?? 0;
          const peak = frame.peaks[i] ?? amp;
          const x = i * (barW + gap);

          if (config.mode === 'mirrored') {
            const halfH = Math.max(2, amp * (h * 0.46));
            ctx.fillStyle = accent;
            ctx.fillRect(x, h / 2 - halfH, barW, halfH * 2);
          } else {
            const barH = Math.max(2, amp * (h - 8));
            ctx.fillStyle = accent;
            ctx.fillRect(x, h - barH, barW, barH);
            if (config.showPeakHold && peak > 0.02) {
              const peakY = Math.max(2, h - peak * (h - 8) - 2);
              ctx.fillStyle = accentSoft;
              ctx.fillRect(x, peakY, barW, 2);
            }
          }
        }
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      themeObserver.disconnect();
    };
  }, [barCount, config, isPlaying]);

  return (
    <canvas
      ref={canvasRef}
      width={360}
      height={height}
      aria-label={`Live audio spectrum visualization (${config.mode})`}
      style={{
        width: '100%',
        height,
        borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.03)',
        border: '1px solid var(--v-border)',
        display: 'block',
      }}
    />
  );
}
