import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useId, useState } from 'react';
import { cn } from '../lib/cn';

/** Isometric cube with a check: the VerifyFeed mark. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7 shrink-0', className)} aria-hidden>
      <defs>
        <linearGradient id={`vf-g-${id}`} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2699E6" />
          <stop offset=".55" stopColor="#1A66CC" />
          <stop offset="1" stopColor="#0D33B3" />
        </linearGradient>
      </defs>
      <path d="M16 2.5 28 9.2v13.6L16 29.5 4 22.8V9.2L16 2.5Z" fill={`url(#vf-g-${id})`} />
      <path d="M16 2.5 28 9.2 16 15.9 4 9.2 16 2.5Z" fill="#fff" fillOpacity=".22" />
      <path d="M16 15.9v13.6" stroke="#fff" strokeOpacity=".25" />
      <path d="m10.6 16.4 3.7 3.6 7.2-7.4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, withWordmark = true }: { className?: string; withWordmark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <LogoMark />
      {withWordmark ? <span className="text-[16px] font-semibold tracking-tight">VerifyFeed</span> : null}
    </span>
  );
}

function Cube({ x, y, s, opacity = 1 }: { x: number; y: number; s: number; opacity?: number }) {
  const h = s * 0.58;
  return (
    <g transform={`translate(${x} ${y})`} opacity={opacity}>
      <path d={`M0 ${-h} L${s} 0 L0 ${h} L${-s} 0Z`} fill="url(#vf-cube-top)" />
      <path d={`M${-s} 0 L0 ${h} L0 ${h + s * 1.1} L${-s} ${s * 1.1}Z`} fill="url(#vf-cube-left)" />
      <path d={`M${s} 0 L0 ${h} L0 ${h + s * 1.1} L${s} ${s * 1.1}Z`} fill="url(#vf-cube-right)" />
      <path d={`M0 ${-h} L${s} 0 L0 ${h} L${-s} 0Z M0 ${h} L0 ${h + s * 1.1}`} fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth=".8" />
    </g>
  );
}

const loop = (duration: number, delay = 0) => ({ duration, delay, repeat: Infinity, repeatType: 'mirror' as const, ease: 'easeInOut' as const });

/** Satellite cubes: independent timings so nothing moves in step. */
const SATELLITES = [
  { x: 420, y: 58, s: 30, opacity: 1, dy: 5, dx: 2, duration: 7, delay: 0.4 },
  { x: 72, y: 205, s: 34, opacity: 0.95, dy: 6, dx: -1.5, duration: 9, delay: 1.1 },
  { x: 455, y: 300, s: 26, opacity: 1, dy: 4, dx: -2, duration: 8, delay: 2.3 },
  { x: 150, y: 338, s: 18, opacity: 0.85, dy: 3, dx: 1, duration: 10, delay: 0.8 },
];

/** Connections that carry a travelling light. `mobile: false` hides it on small screens. */
const SIGNALS = [
  { path: 'vf-path-a', duration: 6, begin: 0.6, mobile: true },
  { path: 'vf-path-b', duration: 5, begin: 2.6, mobile: false },
  { path: 'vf-path-c', duration: 7, begin: 4.2, mobile: false },
];

/**
 * Decorative hero illustration: translucent cubes, connected nodes and a
 * verification shield. Purely visual; it does not depict any system.
 *
 * Motion is slow and continuous: the central cube floats over a shadow that
 * softens as it rises, satellites drift on their own timings, and at most three
 * small lights travel the connection lines. Everything is static when the user
 * prefers reduced motion or `animated` is false.
 */
export function GeometricArt({ className, animated = true }: { className?: string; animated?: boolean }) {
  const reduced = useReducedMotion();
  // Start after mount: reduced-motion is only known in the browser, and the
  // website is pre-rendered.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const live = animated && mounted && !reduced;
  return (
    <svg viewBox="0 0 520 420" className={cn('h-auto w-full overflow-visible', className)} role="presentation" aria-hidden data-animated={live || undefined}>
      <defs>
        <linearGradient id="vf-cube-top" x1="0" y1="-1" x2="0" y2="1">
          <stop stopColor="#FFFFFF" stopOpacity=".96" />
          <stop offset="1" stopColor="#E3F0FD" stopOpacity=".92" />
        </linearGradient>
        <linearGradient id="vf-cube-left" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#CFE6FB" stopOpacity=".92" />
          <stop offset="1" stopColor="#8EC3F0" stopOpacity=".86" />
        </linearGradient>
        <linearGradient id="vf-cube-right" x1="1" y1="0" x2="0" y2="1">
          <stop stopColor="#8CC0F0" stopOpacity=".95" />
          <stop offset="1" stopColor="#1A66CC" stopOpacity=".88" />
        </linearGradient>
        <linearGradient id="vf-shield" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1A66CC" />
          <stop offset=".6" stopColor="#0D33B3" />
          <stop offset="1" stopColor="#000099" />
        </linearGradient>
        <radialGradient id="vf-ambient" cx="50%" cy="50%" r="50%">
          <stop stopColor="#2699E6" stopOpacity=".09" />
          <stop offset=".7" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="vf-floor" cx="50%" cy="50%" r="50%">
          <stop stopColor="#2699E6" stopOpacity=".16" />
          <stop offset="1" stopColor="#2699E6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="vf-shadow" cx="50%" cy="50%" r="50%">
          <stop stopColor="#0D33B3" stopOpacity=".32" />
          <stop offset=".55" stopColor="#0D33B3" stopOpacity=".12" />
          <stop offset="1" stopColor="#0D33B3" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="vf-shield-glow" cx="50%" cy="50%" r="50%">
          <stop stopColor="#2699E6" stopOpacity=".42" />
          <stop offset="1" stopColor="#2699E6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="vf-spark" cx="50%" cy="50%" r="50%">
          <stop stopColor="#33CCFF" stopOpacity=".9" />
          <stop offset=".35" stopColor="#33CCFF" stopOpacity=".35" />
          <stop offset="1" stopColor="#33CCFF" stopOpacity="0" />
        </radialGradient>
        <path id="vf-path-a" d="M70 110 L190 170 L270 120 L400 80" />
        <path id="vf-path-b" d="M270 210 L430 270 L480 210" />
        <path id="vf-path-c" d="M110 300 L230 250 L270 210" />
      </defs>

      <circle cx="275" cy="200" r="250" fill="url(#vf-ambient)" />
      <ellipse cx="270" cy="330" rx="210" ry="60" fill="url(#vf-floor)" />

      {/* fine connection lines */}
      <g stroke="#2699E6" strokeOpacity=".42" strokeWidth="1" fill="none">
        <use href="#vf-path-a" strokeDasharray="4 4" />
        <use href="#vf-path-b" strokeDasharray="4 4" />
        <use href="#vf-path-c" />
        <path d="M400 80 L430 270" strokeOpacity=".22" />
      </g>
      <g fill="#fff" stroke="#2699E6" strokeWidth="1.5">
        {[
          [70, 110],
          [190, 170],
          [400, 80],
          [430, 270],
          [480, 210],
          [110, 300],
          [230, 250],
        ].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4.5" />
        ))}
      </g>

      {/* travelling lights */}
      {live
        ? SIGNALS.map((sig) => (
            <g key={sig.path} className={sig.mobile ? undefined : 'max-sm:hidden'} opacity="0" data-testid="art-signal">
              <circle r="7" fill="url(#vf-spark)" />
              <circle r="2" fill="#33CCFF" />
              <animateMotion dur={`${sig.duration}s`} begin={`${sig.begin}s`} repeatCount="indefinite" calcMode="linear">
                <mpath href={`#${sig.path}`} />
              </animateMotion>
              <animate attributeName="opacity" values="0;.75;.75;0" keyTimes="0;.15;.85;1" dur={`${sig.duration}s`} begin={`${sig.begin}s`} repeatCount="indefinite" />
            </g>
          ))
        : null}

      {/* floating shadow under the central cube: smaller and fainter as the cube rises */}
      <motion.ellipse
        cx="270"
        cy="356"
        rx="96"
        ry="15"
        fill="url(#vf-shadow)"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        initial={false}
        animate={live ? { scale: [1, 0.9], opacity: [0.9, 0.6] } : undefined}
        transition={loop(7)}
      />

      {/* central cube + shield float together */}
      <motion.g initial={false} animate={live ? { y: [0, -8] } : undefined} transition={loop(7)}>
        <Cube x={270} y={150} s={110} opacity={0.9} />
        <motion.ellipse
          cx="270"
          cy="208"
          rx="78"
          ry="70"
          fill="url(#vf-shield-glow)"
          initial={{ opacity: 0.55 }}
          animate={live ? { opacity: [0.55, 0.85] } : undefined}
          transition={loop(4.5)}
        />
        {live ? (
          <motion.circle
            cx="270"
            cy="208"
            r="58"
            fill="none"
            stroke="#2699E6"
            strokeWidth="1.5"
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            initial={{ scale: 0.75, opacity: 0 }}
            animate={{ scale: [0.75, 1.35], opacity: [0, 0.5, 0] }}
            transition={{ duration: 1.6, delay: 0.9, ease: 'easeOut' }}
          />
        ) : null}
        <path d="M270 150 L318 168 V206 C318 236 297 256 270 266 C243 256 222 236 222 206 V168Z" fill="url(#vf-shield)" />
        <path d="M270 150 L318 168 V206 C318 236 297 256 270 266Z" fill="#fff" fillOpacity=".1" />
        <path d="M270 150 L318 168 V172 L270 154 L222 172 V168Z" fill="#fff" fillOpacity=".25" />
        <path d="m249 207 14 14 28-29" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      </motion.g>

      {/* satellite cubes */}
      {SATELLITES.map((c) => (
        <motion.g key={`${c.x}-${c.y}`} initial={false} animate={live ? { y: [0, -c.dy], x: [0, c.dx] } : undefined} transition={loop(c.duration, c.delay)}>
          <Cube x={c.x} y={c.y} s={c.s} opacity={c.opacity} />
        </motion.g>
      ))}
    </svg>
  );
}
