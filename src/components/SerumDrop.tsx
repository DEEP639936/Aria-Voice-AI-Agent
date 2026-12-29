import { useEffect, useRef, type RefObject } from 'react';
import type { CallPhase } from '../types';

interface SerumDropProps {
  phase: CallPhase;
  callerLevelRef: RefObject<number>;
  ariaLevelRef: RefObject<number>;
}

interface Ripple {
  radius: number;
  alpha: number;
}

function drawDropPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  baseR: number,
  time: number,
  wobbleAmt: number,
  stretchY: number
): void {
  const steps = 100;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    // Smooth teardrop silhouette: pinched apex above, balanced apothecary bulb below.
    const up = Math.max(0, -sinT);
    const pinch = Math.pow(up, 1.55) * 0.78;
    const bulb = Math.max(0, sinT) * 0.14;
    const harmonic =
      Math.sin(theta * 3 + time * 1.9) * 0.02 +
      Math.cos(theta * 2 - time * 1.3) * 0.014;
    const r = baseR * (1 + harmonic * wobbleAmt * (1 - up * 0.6));

    const x = cx + cosT * r * (1 - pinch + bulb);
    const yOffset = sinT < 0 ? sinT * (1.38 + stretchY * 0.1) : sinT * 0.94;
    const y = cy + yOffset * r;

    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function SerumDrop({ phase, callerLevelRef, ariaLevelRef }: SerumDropProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<CallPhase>(phase);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;
    let isDark = document.documentElement.classList.contains('dark');

    let rafId = 0;
    let t = 0;
    let smoothLevel = 0;
    let rippleCooldown = 0;
    const ripples: Ripple[] = [];

    const size = 320;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2 + 16;

    const drawSingleFrame = () => {
      const currentPhase = phaseRef.current;
      const callerLvl = callerLevelRef.current ?? 0;
      const ariaLvl = ariaLevelRef.current ?? 0;

      const targetLevel =
        currentPhase === 'speaking'
          ? ariaLvl
          : currentPhase === 'listening'
          ? callerLvl
          : 0;
      smoothLevel += (targetLevel - smoothLevel) * 0.16;

      if (!reducedMotion) {
        const dt =
          currentPhase === 'thinking' || currentPhase === 'connecting'
            ? 0.036
            : currentPhase === 'speaking'
            ? 0.028
            : 0.016;
        t += dt;
      }

      ctx.clearRect(0, 0, size, size);

      // Soft grounding pool shadow beneath the suspended drop.
      const shadowGrad = ctx.createRadialGradient(cx, cy + 94, 0, cx, cy + 94, 62);
      if (isDark) {
        shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
        shadowGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0.12)');
        shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        shadowGrad.addColorStop(0, 'rgba(16, 53, 43, 0.12)');
        shadowGrad.addColorStop(0.6, 'rgba(16, 53, 43, 0.04)');
        shadowGrad.addColorStop(1, 'rgba(16, 53, 43, 0)');
      }
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 94, 58, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      // Atmospheric halo — glows like backlit apothecary glass at dusk.
      const haloGrad = ctx.createRadialGradient(cx, cy + 6, 36, cx, cy + 6, 134);
      if (currentPhase === 'speaking') {
        haloGrad.addColorStop(
          0,
          `rgba(232, 163, 61, ${((isDark ? 0.28 : 0.22) + smoothLevel * 0.24).toFixed(3)})`
        );
        haloGrad.addColorStop(1, 'rgba(232, 163, 61, 0)');
      } else if (currentPhase === 'thinking' || currentPhase === 'connecting') {
        haloGrad.addColorStop(
          0,
          isDark ? 'rgba(232, 163, 61, 0.18)' : 'rgba(157, 184, 166, 0.22)'
        );
        haloGrad.addColorStop(1, 'rgba(157, 184, 166, 0)');
      } else if (currentPhase === 'error') {
        haloGrad.addColorStop(0, isDark ? 'rgba(169, 63, 52, 0.24)' : 'rgba(169, 63, 52, 0.12)');
        haloGrad.addColorStop(1, 'rgba(169, 63, 52, 0)');
      } else {
        haloGrad.addColorStop(
          0,
          isDark ? 'rgba(157, 184, 166, 0.14)' : 'rgba(157, 184, 166, 0.18)'
        );
        haloGrad.addColorStop(1, 'rgba(157, 184, 166, 0)');
      }
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy + 6, 134, 0, Math.PI * 2);
      ctx.fill();

      // Concentric caller-voice ripples during Listening phase.
      if (!reducedMotion && currentPhase === 'listening') {
        rippleCooldown -= 1;
        if (smoothLevel > 0.1 && rippleCooldown <= 0) {
          ripples.push({ radius: 74, alpha: Math.min(0.5, 0.22 + smoothLevel * 0.34) });
          rippleCooldown = Math.max(17, Math.round(35 - smoothLevel * 18));
        }
      }

      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const r = ripples[i];
        r.radius += 1.38;
        r.alpha *= 0.962;
        if (r.alpha < 0.015 || r.radius > 148) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(cx, cy + 4, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = isDark
          ? `rgba(232, 163, 61, ${(r.alpha * 0.85).toFixed(3)})`
          : `rgba(16, 53, 43, ${r.alpha.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const breathe = reducedMotion ? 0 : Math.sin(t * 1.1) * 1.5;
      const baseR =
        68 +
        breathe +
        (currentPhase === 'speaking' ? smoothLevel * 12 : smoothLevel * 6);
      const wobble = reducedMotion
        ? 0
        : currentPhase === 'interrupted'
        ? 2.2
        : currentPhase === 'speaking'
        ? 0.8 + smoothLevel * 1.65
        : currentPhase === 'listening'
        ? 0.45 + smoothLevel * 1.55
        : currentPhase === 'thinking' || currentPhase === 'connecting'
        ? 0.7
        : 0.2;

      const stretchY =
        currentPhase === 'speaking' ? smoothLevel * 0.34 : Math.sin(t * 0.8) * 0.045;

      // Glass liquid drop body.
      ctx.save();
      drawDropPath(ctx, cx, cy, baseR, t, wobble, stretchY);
      const bodyGrad = ctx.createRadialGradient(
        cx - baseR * 0.24,
        cy - baseR * 0.2,
        baseR * 0.06,
        cx + baseR * 0.08,
        cy + baseR * 0.24,
        baseR * 1.42
      );

      if (currentPhase === 'error') {
        bodyGrad.addColorStop(0, '#E2ADA5');
        bodyGrad.addColorStop(0.45, '#A93F34');
        bodyGrad.addColorStop(1, '#4C1B16');
      } else if (currentPhase === 'speaking') {
        bodyGrad.addColorStop(0, '#FFF4DA');
        bodyGrad.addColorStop(0.32, '#E8A33D');
        bodyGrad.addColorStop(0.76, '#1E5445');
        bodyGrad.addColorStop(1, isDark ? '#071712' : '#10352B');
      } else if (currentPhase === 'thinking' || currentPhase === 'connecting') {
        bodyGrad.addColorStop(0, '#F7E3B8');
        bodyGrad.addColorStop(0.36, isDark ? '#709480' : '#9DB8A6');
        bodyGrad.addColorStop(0.78, '#174639');
        bodyGrad.addColorStop(1, isDark ? '#071712' : '#10352B');
      } else if (isDark) {
        bodyGrad.addColorStop(0, '#B8D0C1');
        bodyGrad.addColorStop(0.32, '#3E6F5B');
        bodyGrad.addColorStop(0.72, '#133A2E');
        bodyGrad.addColorStop(1, '#061510');
      } else {
        bodyGrad.addColorStop(0, '#D4E4DA');
        bodyGrad.addColorStop(0.3, '#5F8C76');
        bodyGrad.addColorStop(0.72, '#164739');
        bodyGrad.addColorStop(1, '#0A251D');
      }
      ctx.fillStyle = bodyGrad;
      ctx.fill();

      // Clip interior caustic & refraction inside the drop silhouette.
      ctx.clip();

      if (currentPhase === 'thinking' || currentPhase === 'connecting') {
        const swirlAngle = t * 1.8;
        const sx = cx + Math.cos(swirlAngle) * baseR * 0.42;
        const sy = cy + Math.sin(swirlAngle * 1.2) * baseR * 0.36;
        const swirlGrad = ctx.createRadialGradient(sx, sy, 2, sx, sy, baseR * 0.78);
        swirlGrad.addColorStop(0, 'rgba(232, 163, 61, 0.9)');
        swirlGrad.addColorStop(0.45, 'rgba(232, 163, 61, 0.3)');
        swirlGrad.addColorStop(1, 'rgba(232, 163, 61, 0)');
        ctx.fillStyle = swirlGrad;
        ctx.beginPath();
        ctx.arc(sx, sy, baseR * 0.78, 0, Math.PI * 2);
        ctx.fill();

        // Counter-rotating pale amber filament for layered liquid motion.
        const sx2 = cx + Math.cos(-swirlAngle * 0.85 + Math.PI) * baseR * 0.3;
        const sy2 = cy + Math.sin(-swirlAngle * 0.95) * baseR * 0.28;
        const swirl2 = ctx.createRadialGradient(sx2, sy2, 2, sx2, sy2, baseR * 0.46);
        swirl2.addColorStop(0, 'rgba(255, 241, 210, 0.48)');
        swirl2.addColorStop(1, 'rgba(255, 241, 210, 0)');
        ctx.fillStyle = swirl2;
        ctx.beginPath();
        ctx.arc(sx2, sy2, baseR * 0.46, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Warm serum amber internal refraction echoing botanical oil.
        const amberX = cx + baseR * 0.14 + Math.cos(t * 0.7) * 5;
        const amberY = cy + baseR * 0.36 + Math.sin(t * 0.9) * 4;
        const amberIntensity =
          currentPhase === 'speaking'
            ? 0.7 + smoothLevel * 0.28
            : currentPhase === 'error'
            ? 0.1
            : isDark
            ? 0.56
            : 0.46;
        const innerAmber = ctx.createRadialGradient(
          amberX,
          amberY,
          4,
          amberX,
          amberY,
          baseR * 0.74
        );
        innerAmber.addColorStop(0, `rgba(232, 163, 61, ${amberIntensity.toFixed(3)})`);
        innerAmber.addColorStop(0.58, `rgba(232, 163, 61, ${(amberIntensity * 0.24).toFixed(3)})`);
        innerAmber.addColorStop(1, 'rgba(232, 163, 61, 0)');
        ctx.fillStyle = innerAmber;
        ctx.beginPath();
        ctx.arc(amberX, amberY, baseR * 0.74, 0, Math.PI * 2);
        ctx.fill();
      }

      // Layered translucent glass meniscus highlight.
      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - baseR * 0.22, cy - baseR * 0.58);
      ctx.quadraticCurveTo(
        cx - baseR * 0.58,
        cy - baseR * 0.04,
        cx - baseR * 0.42,
        cy + baseR * 0.34
      );
      ctx.strokeStyle = isDark ? 'rgba(238, 243, 239, 0.2)' : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 8.5;
      ctx.stroke();
      ctx.strokeStyle = isDark ? 'rgba(238, 243, 239, 0.44)' : 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      ctx.restore();

      // Secondary right-side cool glass edge reflection.
      ctx.strokeStyle = isDark ? 'rgba(157, 184, 166, 0.22)' : 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx - 2, cy + 2, baseR * 0.78, -Math.PI * 0.28, Math.PI * 0.08);
      ctx.stroke();

      // Crisp upper glint bead.
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.ellipse(cx - baseR * 0.18, cy - baseR * 0.44, 3.1, 6.1, 0.36, 0, Math.PI * 2);
      ctx.fill();

      // Lower rim bounce light.
      ctx.strokeStyle = 'rgba(255, 244, 214, 0.38)';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx + 2, cy + 12, baseR * 0.76, Math.PI * 0.14, Math.PI * 0.64);
      ctx.stroke();

      ctx.restore();

      // Hairline outer contour.
      drawDropPath(ctx, cx, cy, baseR, t, wobble, stretchY);
      ctx.strokeStyle =
        currentPhase === 'error'
          ? isDark
            ? 'rgba(234, 147, 136, 0.55)'
            : 'rgba(169, 63, 52, 0.45)'
          : currentPhase === 'speaking'
          ? 'rgba(232, 163, 61, 0.62)'
          : isDark
          ? 'rgba(157, 184, 166, 0.34)'
          : 'rgba(16, 53, 43, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();

      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawSingleFrame);
      }
    };

    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      if (reducedMotion) {
        cancelAnimationFrame(rafId);
        drawSingleFrame();
      } else {
        rafId = requestAnimationFrame(drawSingleFrame);
      }
    };
    motionQuery.addEventListener('change', onMotionChange);

    // Observe theme class changes so the canvas drop updates immediately on Mist <-> Dusk flip.
    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.classList.contains('dark');
      if (reducedMotion) drawSingleFrame();
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    drawSingleFrame();

    return () => {
      cancelAnimationFrame(rafId);
      motionQuery.removeEventListener('change', onMotionChange);
      themeObserver.disconnect();
    };
  }, [ariaLevelRef, callerLevelRef, phase]);

  return (
    <div
      className="relative flex items-center justify-center w-[264px] h-[264px] sm:w-[320px] sm:h-[320px]"
      data-testid="serum-drop"
      data-phase={phase}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
