import { useState, type PointerEvent } from 'react';
import type { ThemeMode } from '../theme/themeStorage';

interface ThemeToggle3DProps {
  theme: ThemeMode;
  onToggle: () => void;
}

/**
 * Tactile 3D apothecary brass-and-glass seal toggle.
 * Uses compositor-only transforms (translateX, rotateX/Y, scale) with a gentle
 * perspective tilt on pointer hover and a 3D coin-flip medallion between
 * Morning Mist (amber sunburst) and Dusk (frosted crescent moon).
 */
export function ThemeToggle3D({ theme, onToggle }: ThemeToggle3DProps) {
  const isDark = theme === 'dark';
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const [pressed, setPressed] = useState(false);

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 16).toFixed(2)),
      ry: Number((px * 18).toFixed(2)),
    });
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0 });
    setPressed(false);
  };

  const trackTransform = `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${pressed ? 0.96 : 1})`;
  const knobTransform = `translateX(${isDark ? 24 : 0}px) translateZ(6px) rotateY(${isDark ? 180 : 0}deg)`;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light Mist theme' : 'Switch to dark Dusk theme'}
      title={isDark ? 'Mist (Light)' : 'Dusk (Dark)'}
      data-testid="theme-toggle"
      onClick={onToggle}
      onPointerMove={handlePointerMove}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={resetTilt}
      className="aura-seal-stage inline-flex items-center justify-center min-w-[58px] min-h-[44px] rounded-full cursor-pointer shrink-0 select-none"
    >
      <span
        className="aura-seal-track relative flex items-center w-[56px] h-[30px] rounded-full p-[3px]"
        style={{ transform: trackTransform }}
      >
        {/* Recessed horizon cue icons etched faintly into opposite ends of the glass track */}
        <span
          className={`absolute left-[8px] transition-opacity duration-300 pointer-events-none ${
            isDark ? 'opacity-45' : 'opacity-0'
          }`}
          aria-hidden="true"
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
            <circle cx="8" cy="8" r="2.6" stroke="var(--accent-amber)" strokeWidth="1.2" />
            <path
              d="M8 2V3.4M8 12.6V14M2 8H3.4M12.6 8H14M3.8 3.8L4.8 4.8M11.2 11.2L12.2 12.2M12.2 3.8L11.2 4.8M4.8 11.2L3.8 12.2"
              stroke="var(--accent-amber)"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
          </svg>
        </span>

        <span
          className={`absolute right-[8px] transition-opacity duration-300 pointer-events-none ${
            isDark ? 'opacity-0' : 'opacity-35'
          }`}
          aria-hidden="true"
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
            <path
              d="M12.6 9.8A5.2 5.2 0 0 1 6.2 3.4a5.2 5.2 0 1 0 6.4 6.4Z"
              stroke="var(--ink-primary)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </svg>
        </span>

        {/* Raised 3D flipping medallion seal */}
        <span
          className="aura-seal-knob relative w-[24px] h-[24px] rounded-full flex items-center justify-center"
          style={{ transform: knobTransform }}
          aria-hidden="true"
        >
          <span className="aura-seal-sheen absolute inset-0 rounded-full" />

          {/* Front face — Morning Mist amber sunburst */}
          <span className="aura-seal-face absolute inset-0 flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="2.75" fill="#E8A33D" fillOpacity="0.24" stroke="#B67617" strokeWidth="1.2" />
              <path
                d="M8 1.8V3.2M8 12.8V14.2M1.8 8H3.2M12.8 8H14.2M3.6 3.6L4.6 4.6M11.4 11.4L12.4 12.4M12.4 3.6L11.4 4.6M4.6 11.4L3.6 12.4"
                stroke="#B67617"
                strokeWidth="1.15"
                strokeLinecap="round"
              />
            </svg>
          </span>

          {/* Back face — Dusk Apothecary frosted crescent & pinpoint star */}
          <span className="aura-seal-face aura-seal-face-back absolute inset-0 flex items-center justify-center">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path
                d="M12.6 9.8A5 5 0 0 1 6.2 3.4a5.1 5.1 0 1 0 6.4 6.4Z"
                fill="#EEF3EF"
                fillOpacity="0.16"
                stroke="#F2BE68"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              <circle cx="11.6" cy="4.4" r="0.9" fill="#EEF3EF" />
            </svg>
          </span>
        </span>
      </span>
    </button>
  );
}
