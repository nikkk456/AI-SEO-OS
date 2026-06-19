/**
 * anim.tsx — tiny scroll-animation toolkit shared by the public pages.
 *
 *  - useInView : IntersectionObserver hook → boolean once element scrolls in
 *  - Reveal    : wrapper that fades/slides children in on scroll (CSS-driven,
 *                respects prefers-reduced-motion via the page stylesheet)
 *  - CountUp   : number that counts from 0 when it scrolls into view
 *
 * No dependencies — transform/opacity only, so it never janks.
 */
import {
  useEffect, useRef, useState,
  type CSSProperties, type ReactNode,
} from 'react';

export function useInView<T extends HTMLElement>(threshold = 0.15, once = true) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setInView(true); return; }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (once) obs.disconnect();
        } else if (!once) {
          setInView(false);
        }
      },
      { threshold, rootMargin: '0px 0px -48px 0px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold, once]);

  return { ref, inView };
}

type RevealDir = 'up' | 'down' | 'left' | 'right' | 'scale' | 'none';

export function Reveal({
  children, delay = 0, dir = 'up', className = '', style,
}: {
  children: ReactNode;
  delay?: number;          // ms
  dir?: RevealDir;
  className?: string;
  style?: CSSProperties;
}) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={`rv rv-${dir}${inView ? ' rv-in' : ''}${className ? ` ${className}` : ''}`}
      style={{ ...style, ['--rv-delay' as string]: `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}

/** Shared stylesheet for the .rv classes — embed once per page. */
export const REVEAL_CSS = `
  .rv { opacity: 0; transition: opacity .9s cubic-bezier(.16,1,.3,1), transform .9s cubic-bezier(.16,1,.3,1), filter .9s cubic-bezier(.16,1,.3,1); transition-delay: var(--rv-delay, 0ms); will-change: opacity, transform; filter: blur(5px); }
  .rv-up    { transform: translateY(36px); }
  .rv-down  { transform: translateY(-36px); }
  .rv-left  { transform: translateX(-44px); }
  .rv-right { transform: translateX(44px); }
  .rv-scale { transform: scale(.92); }
  .rv-none  { transform: none; }
  .rv-in    { opacity: 1; transform: none; filter: blur(0); }
  @media (prefers-reduced-motion: reduce) {
    .rv { opacity: 1 !important; transform: none !important; filter: none !important; transition: none !important; animation: none !important; }
  }
`;

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export function CountUp({
  to, duration = 1800, decimals = 0, prefix = '', suffix = '',
}: {
  to: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}) {
  const { ref, inView } = useInView<HTMLSpanElement>(0.4);
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!inView) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      setVal(to * easeOutExpo(p));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, duration]);

  return (
    <span ref={ref}>
      {prefix}{val.toFixed(decimals)}{suffix}
    </span>
  );
}
