/**
 * LogoMark — the animated OPSYRA glyph (the "drawn" logo from
 * public/animated_logo.svg) rendered inline so it can be themed and looped.
 *
 * Rendering the SVG inline (instead of via <img>) lets us:
 *   1. Drive the stroke/fill from `currentColor`, so the mark follows the
 *      active theme (dark → bright green, light → deep green) automatically.
 *   2. Control the animation: a one-shot "draw" (used on hover) or an
 *      infinitely looping draw (used as a loading indicator).
 *
 * The wrapper's `color` defaults to the brand green (`--shell-green`), which
 * itself flips per `data-theme`, so the mark is always on-brand and visible.
 *
 * `mode`:
 *   - "draw"  → strokes draw in once and the dots settle (great for hover).
 *   - "loop"  → strokes continuously draw/redraw and the dots pulse (loader).
 */
import { useId } from 'react';

interface LogoMarkProps {
  /** Pixel size of the square glyph. */
  size?: number;
  /** Animation behaviour. */
  mode?: 'draw' | 'loop';
  /** Override the stroke/fill colour. Defaults to the theme brand green. */
  color?: string;
  style?: React.CSSProperties;
  className?: string;
}

const KNOT_PATH =
  'M 196.00 141.00 L 129.00 140.00 L 133.04 144.15 L 130.78 103.73 L 130.78 103.73 L 130.39 100.07 L 129.63 96.45 L 128.51 92.91 L 127.04 89.48 L 125.23 86.21 L 123.11 83.12 L 120.70 80.24 L 118.02 77.62 L 115.10 75.27 L 111.98 73.22 L 108.67 71.49 L 105.22 70.10 L 101.67 69.06 L 98.04 68.39 L 94.39 68.08 L 90.74 68.15 L 87.13 68.60 L 83.61 69.41 L 80.21 70.59 L 76.96 72.11 L 73.89 73.96 L 71.05 76.13 L 68.46 78.59 L 66.14 81.31 L 64.13 84.27 L 62.43 87.43 L 61.08 90.77 L 60.08 94.24 L 59.44 97.82 L 59.17 101.46 L 59.28 105.13 L 59.76 108.78 L 60.60 112.39 L 61.81 115.91 L 63.36 119.30 L 65.24 122.54 L 67.43 125.58 L 69.90 128.40 L 72.64 130.96 L 75.61 133.24 L 78.78 135.22 L 82.13 136.87 L 85.60 138.18 L 89.18 139.13 L 92.81 139.72 L 92.81 139.72 L 133.04 144.15 L 129.00 140.00 L 129.00 206.00 L 133.84 199.29 L 87.99 203.10 L 87.99 203.10 L 84.02 203.63 L 80.11 204.55 L 76.29 205.86 L 72.59 207.54 L 69.07 209.57 L 65.75 211.93 L 62.67 214.60 L 59.86 217.55 L 57.34 220.75 L 55.16 224.17 L 53.31 227.78 L 51.84 231.52 L 50.74 235.38 L 50.04 239.31 L 49.74 243.26 L 49.84 247.20 L 50.34 251.08 L 51.23 254.87 L 52.52 258.53 L 54.18 262.02 L 56.19 265.31 L 58.54 268.36 L 61.20 271.13 L 64.15 273.61 L 67.36 275.77 L 70.78 277.57 L 74.39 279.02 L 78.15 280.08 L 82.03 280.75 L 85.97 281.03 L 89.95 280.91 L 93.91 280.38 L 97.83 279.47 L 101.65 278.17 L 105.35 276.50 L 108.87 274.47 L 112.20 272.11 L 115.28 269.45 L 118.10 266.50 L 120.62 263.30 L 122.81 259.89 L 124.66 256.29 L 126.14 252.54 L 127.24 248.68 L 127.95 244.76 L 127.95 244.76 L 133.84 199.29 L 129.00 206.00 L 196.00 141.00 L 189.19 145.80 L 235.53 138.87 L 235.53 138.87 L 239.42 138.09 L 243.24 136.92 L 246.94 135.38 L 250.49 133.47 L 253.85 131.23 L 257.00 128.67 L 259.88 125.82 L 262.49 122.71 L 264.78 119.36 L 266.74 115.82 L 268.35 112.12 L 269.59 108.29 L 270.45 104.38 L 270.92 100.43 L 270.99 96.47 L 270.66 92.55 L 269.95 88.70 L 268.85 84.97 L 267.37 81.39 L 265.53 78.00 L 263.36 74.84 L 260.86 71.92 L 258.07 69.30 L 255.02 66.98 L 251.73 65.01 L 248.25 63.38 L 244.60 62.13 L 240.82 61.26 L 236.95 60.79 L 233.03 60.72 L 229.10 61.04 L 225.20 61.76 L 221.36 62.87 L 217.64 64.35 L 214.06 66.20 L 210.67 68.39 L 207.49 70.90 L 204.56 73.71 L 201.91 76.78 L 199.56 80.09 L 197.55 83.61 L 195.88 87.28 L 194.58 91.09 L 193.66 94.99 L 193.13 98.94 L 193.13 98.94 L 189.19 145.80 Z';

export function LogoMark({
  size = 40,
  mode = 'loop',
  color = 'var(--shell-green, #00d97e)',
  style,
  className,
}: LogoMarkProps) {
  // Unique per-instance prefix so multiple marks (e.g. a hover logo and a
  // loader on the same screen) never share keyframe names or collide.
  const uid = useId().replace(/[:]/g, '');
  const k = `lm-${uid}`;

  const knotAnim =
    mode === 'loop'
      ? `${k}-loopKnot 2.8s linear infinite`
      : `${k}-drawKnot 2.6s cubic-bezier(.65,0,.35,1) forwards`;
  const ringAnim =
    mode === 'loop'
      ? `${k}-loopRing 2.8s linear infinite`
      : `${k}-drawRing 0.9s cubic-bezier(.65,0,.35,1) 2.45s forwards`;

  const css = `
    .${k}-knot {
      fill:none; stroke:currentColor; stroke-width:14;
      stroke-linecap:round; stroke-linejoin:round;
      stroke-dasharray:1062; stroke-dashoffset:1062;
      animation:${knotAnim};
    }
    .${k}-ring {
      fill:none; stroke:currentColor; stroke-width:14;
      stroke-dasharray:214; stroke-dashoffset:214;
      animation:${ringAnim};
    }
    @keyframes ${k}-drawKnot { to { stroke-dashoffset:0; } }
    @keyframes ${k}-drawRing { to { stroke-dashoffset:0; } }
    @keyframes ${k}-loopKnot {
      0% { stroke-dashoffset:1062; } 55% { stroke-dashoffset:0; }
      100% { stroke-dashoffset:-1062; }
    }
    @keyframes ${k}-loopRing {
      0% { stroke-dashoffset:214; } 55% { stroke-dashoffset:0; }
      100% { stroke-dashoffset:-214; }
    }

    .${k}-dot, .${k}-halo { transform-box:fill-box; transform-origin:center; opacity:0; }
    .${k}-dot  { animation:${k}-dotPulse  1.6s ease-in-out infinite; }
    .${k}-halo { animation:${k}-haloPulse 1.6s ease-in-out infinite; filter:blur(3px); }

    @keyframes ${k}-dotPulse {
      0%   { opacity:0;   transform:scale(.4);  }
      12%  { opacity:1;   transform:scale(1.3); }
      28%  { opacity:1;   transform:scale(1);   }
      62%  { opacity:.5;  transform:scale(.85); }
      100% { opacity:1;   transform:scale(1);   }
    }
    @keyframes ${k}-haloPulse {
      0%   { opacity:0;   transform:scale(.6); }
      12%  { opacity:.45; transform:scale(1.9);}
      46%  { opacity:0;   transform:scale(2.5);}
      100% { opacity:0;   transform:scale(2.5);}
    }

    @media (prefers-reduced-motion: reduce) {
      .${k}-knot,.${k}-ring { animation:none; stroke-dashoffset:0; }
      .${k}-dot { animation:none; opacity:1; }
      .${k}-halo { display:none; }
    }
  `;

  // Dots appear after the strokes finish drawing in "draw" mode; in "loop"
  // mode they just keep pulsing from the start.
  const dotDelay = mode === 'draw' ? 3.25 : 0;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 341 349"
      width={size}
      height={size}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="OPSYRA"
      className={className}
      style={{ color, display: 'block', flexShrink: 0, ...style }}
    >
      <style>{css}</style>
      <path className={`${k}-knot`} d={KNOT_PATH} />
      <circle className={`${k}-ring`} cx="232" cy="243" r="34" />

      <circle className={`${k}-halo`} cx="169" cy="207" r="6" fill="currentColor" style={{ animationDelay: `${dotDelay}s` }} />
      <circle className={`${k}-dot`}  cx="169" cy="207" r="6" fill="currentColor" style={{ animationDelay: `${dotDelay}s` }} />
      <circle className={`${k}-halo`} cx="183" cy="193" r="6" fill="currentColor" style={{ animationDelay: `${dotDelay + 0.22}s` }} />
      <circle className={`${k}-dot`}  cx="183" cy="193" r="6" fill="currentColor" style={{ animationDelay: `${dotDelay + 0.22}s` }} />
      <circle className={`${k}-halo`} cx="198" cy="179" r="6" fill="currentColor" style={{ animationDelay: `${dotDelay + 0.44}s` }} />
      <circle className={`${k}-dot`}  cx="198" cy="179" r="6" fill="currentColor" style={{ animationDelay: `${dotDelay + 0.44}s` }} />
    </svg>
  );
}
