/**
 * LandingPage — fully animated marketing home for OPSYRA.
 *
 * Design language: "AI command center". Aurora gradient field + engineering
 * grid, glassmorphism panels, scroll-triggered reveals, count-up metrics,
 * live agent console, animated pipeline, spotlight cards, conic-border CTA.
 *
 * Theming: every color routes through CSS variables that flip with the
 * `data-theme` attribute on <html> (see ThemeContext + shell/theme.ts), so
 * dark AND light mode are first-class. Animations are transform/opacity
 * only and respect prefers-reduced-motion.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ThemeToggle } from '../components/shell';
import { BrandLogo } from '../components/BrandLogo';
import { BrandWordmark } from '../components/BrandWordmark';
import { Reveal, CountUp, useInView, REVEAL_CSS } from '../lib/anim';
import { Seo } from '../components/Seo';

/* ────────────────────────────────────────────────────────────────────────
   Stylesheet
   ──────────────────────────────────────────────────────────────────────── */
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap');

  html { scroll-behavior: smooth; }

  /* ── Theme tokens ────────────────────────────────────────────────── */
  :root {
    --lx-bg:            #050608;
    --lx-bg-alt:        #08090c;
    --lx-grid:          rgba(255,255,255,.035);
    --lx-grid-strong:   rgba(255,255,255,.06);
    --lx-glow-a:        rgba(0,217,126,.17);
    --lx-glow-b:        rgba(34,211,238,.11);
    --lx-glow-c:        rgba(167,139,250,.13);
    --lx-card-bg:       rgba(255,255,255,.025);
    --lx-card-border:   rgba(255,255,255,.08);
    --lx-card-border-h: rgba(0,217,126,.45);
    --lx-card-shadow:   0 24px 60px rgba(0,0,0,.45);
    --lx-glass:         rgba(10,12,15,.62);
    --lx-nav-bg:        rgba(8,9,12,.55);
    --lx-nav-bg-solid:  rgba(8,9,12,.82);
    --lx-spot:          rgba(0,217,126,.09);
    --lx-chip-bg:       rgba(255,255,255,.04);
    --lx-grad:          linear-gradient(100deg, #00d97e 0%, #22d3ee 50%, #a78bfa 100%);
    --lx-term-bg:       rgba(7,9,11,.88);
    --lx-term-border:   rgba(255,255,255,.09);
    --lx-term-chrome:   rgba(255,255,255,.03);
    --lx-term-dim:      rgba(255,255,255,.28);
    --lx-term-text:     rgba(255,255,255,.72);
    --lx-green-tint:    rgba(0,217,126,.08);
    --lx-green-border:  rgba(0,217,126,.25);
    --lx-btn-glow:      0 0 0 1px rgba(0,217,126,.4), 0 8px 32px rgba(0,217,126,.35);
    --lx-btn-glow-h:    0 0 0 1px rgba(0,217,126,.6), 0 12px 48px rgba(0,217,126,.5);
    --lx-float-shadow:  0 20px 50px rgba(0,0,0,.55);
    --lx-noise-op:      .5;
  }
  :root[data-theme="light"] {
    --lx-bg:            #f7f9fc;
    --lx-bg-alt:        #eef2f8;
    --lx-grid:          rgba(15,23,42,.05);
    --lx-grid-strong:   rgba(15,23,42,.08);
    --lx-glow-a:        rgba(16,185,129,.16);
    --lx-glow-b:        rgba(14,165,233,.12);
    --lx-glow-c:        rgba(139,92,246,.10);
    --lx-card-bg:       rgba(255,255,255,.8);
    --lx-card-border:   rgba(15,23,42,.09);
    --lx-card-border-h: rgba(21,128,61,.5);
    --lx-card-shadow:   0 16px 44px rgba(15,23,42,.08);
    --lx-glass:         rgba(255,255,255,.7);
    --lx-nav-bg:        rgba(255,255,255,.55);
    --lx-nav-bg-solid:  rgba(255,255,255,.85);
    --lx-spot:          rgba(16,185,129,.08);
    --lx-chip-bg:       rgba(15,23,42,.04);
    --lx-grad:          linear-gradient(100deg, #059669 0%, #0891b2 50%, #7c3aed 100%);
    --lx-term-bg:       rgba(255,255,255,.92);
    --lx-term-border:   rgba(15,23,42,.1);
    --lx-term-chrome:   rgba(15,23,42,.03);
    --lx-term-dim:      rgba(15,23,42,.38);
    --lx-term-text:     rgba(15,23,42,.78);
    --lx-green-tint:    rgba(21,128,61,.07);
    --lx-green-border:  rgba(21,128,61,.3);
    --lx-btn-glow:      0 0 0 1px rgba(21,128,61,.35), 0 8px 28px rgba(21,128,61,.3);
    --lx-btn-glow-h:    0 0 0 1px rgba(21,128,61,.55), 0 12px 40px rgba(21,128,61,.4);
    --lx-float-shadow:  0 20px 50px rgba(15,23,42,.14);
    --lx-noise-op:      .25;
  }
  :root[data-theme="light"] .lx-btn-primary { color: #fff; }

  .lx-root {
    background: var(--lx-bg);
    color: var(--shell-text-primary);
    font-family: 'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    overflow-x: hidden;
    min-height: 100vh;
  }
  .lx-mono { font-family: 'JetBrains Mono', 'Courier New', monospace; }

  ${REVEAL_CSS}

  /* ── Keyframes ───────────────────────────────────────────────────── */
  @keyframes lx-rise      { from { opacity:0; transform: translateY(40px); filter: blur(8px); } to { opacity:1; transform:none; filter:blur(0); } }
  @keyframes lx-fade      { from { opacity:0; } to { opacity:1; } }
  @keyframes lx-drift-a   { 0%,100% { transform: translate(0,0) scale(1); } 50% { transform: translate(70px,-50px) scale(1.18); } }
  @keyframes lx-drift-b   { 0%,100% { transform: translate(0,0) scale(1.1); } 50% { transform: translate(-60px,40px) scale(.95); } }
  @keyframes lx-drift-c   { 0%,100% { transform: translate(0,0) scale(.95); } 50% { transform: translate(40px,60px) scale(1.12); } }
  @keyframes lx-grad-move { 0% { background-position: 0% 50%; } 100% { background-position: 200% 50%; } }
  @keyframes lx-float     { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-12px); } }
  @keyframes lx-float-r   { 0%,100% { transform: translateY(-6px) rotate(-1deg); } 50% { transform: translateY(8px) rotate(1deg); } }
  @keyframes lx-pulse     { 0%,100% { opacity:1; } 50% { opacity:.3; } }
  @keyframes lx-ping      { 0% { transform: scale(1); opacity:.7; } 100% { transform: scale(2.6); opacity:0; } }
  @keyframes lx-blink     { 0%,49% { opacity:1; } 50%,100% { opacity:0; } }
  @keyframes lx-scroll    { to { transform: translateX(-50%); } }
  @keyframes lx-spin      { to { transform: rotate(360deg); } }
  @keyframes lx-orbit     { to { transform: rotate(360deg); } }
  @keyframes lx-orbit-rev { to { transform: rotate(-360deg); } }
  @keyframes lx-scanline  { 0% { top: 8%; opacity:0; } 12% { opacity:.8; } 88% { opacity:.8; } 100% { top: 92%; opacity:0; } }
  @keyframes lx-beam      { 0% { left: -18%; } 100% { left: 118%; } }
  @keyframes lx-beam-v    { 0% { top: -20%; } 100% { top: 120%; } }
  @keyframes lx-ring-in   { from { stroke-dashoffset: 215; } }
  @keyframes lx-shimmer   { 0% { transform: translateX(-150%) skewX(-18deg); } 100% { transform: translateX(280%) skewX(-18deg); } }

  /* ── Background machinery ────────────────────────────────────────── */
  .lx-orb { position:absolute; border-radius:50%; filter: blur(95px); pointer-events:none; will-change: transform; }
  .lx-orb-a { background: var(--lx-glow-a); animation: lx-drift-a 16s ease-in-out infinite; }
  .lx-orb-b { background: var(--lx-glow-b); animation: lx-drift-b 21s ease-in-out infinite; }
  .lx-orb-c { background: var(--lx-glow-c); animation: lx-drift-c 26s ease-in-out infinite; }

  .lx-gridbg {
    position:absolute; inset:0; pointer-events:none;
    background-image:
      linear-gradient(var(--lx-grid) 1px, transparent 1px),
      linear-gradient(90deg, var(--lx-grid) 1px, transparent 1px);
    background-size: 56px 56px;
    -webkit-mask-image: radial-gradient(ellipse 90% 80% at 50% 20%, #000 30%, transparent 75%);
            mask-image: radial-gradient(ellipse 90% 80% at 50% 20%, #000 30%, transparent 75%);
  }

  /* ── Scroll progress ─────────────────────────────────────────────── */
  .lx-progress {
    position: fixed; top:0; left:0; right:0; height:2px; z-index:300;
    background: var(--lx-grad); transform-origin: 0 50%;
  }

  /* ── Nav ─────────────────────────────────────────────────────────── */
  .lx-nav {
    position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
    width: min(1180px, calc(100% - 28px));
    display:flex; align-items:center; justify-content:space-between;
    padding: 0 18px 0 20px; height: 58px; border-radius: 16px; z-index: 200;
    background: var(--lx-nav-bg);
    border: 1px solid var(--lx-card-border);
    backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
    transition: background .3s, box-shadow .3s, border-color .3s;
    animation: lx-fade .8s ease both;
  }
  .lx-nav.scrolled { background: var(--lx-nav-bg-solid); box-shadow: 0 12px 40px rgba(0,0,0,.18); }
  .lx-nav-btn {
    background:none; border:none; color: var(--shell-text-muted); font-size:13.5px; font-weight:500;
    cursor:pointer; padding: 7px 13px; font-family:inherit; border-radius:9px;
    transition: color .18s, background .18s;
    /* Now applied to <a> as well as <button>: nav items are real links so
       crawlers can follow them off the homepage. */
    text-decoration:none; display:inline-block; line-height:1.5; white-space:nowrap;
  }
  .lx-nav-btn:hover { color: var(--shell-text-strong); background: var(--lx-chip-bg); }

  /* ── Buttons ─────────────────────────────────────────────────────── */
  .lx-btn-primary {
    position:relative; overflow:hidden;
    background: var(--shell-green); color:#03130b; font-weight:700; border:none;
    cursor:pointer; font-family:inherit; border-radius:12px;
    box-shadow: var(--lx-btn-glow);
    transition: transform .2s cubic-bezier(.16,1,.3,1), box-shadow .25s;
  }
  .lx-btn-primary:hover { transform: translateY(-2px); box-shadow: var(--lx-btn-glow-h); }
  .lx-btn-primary:active { transform: translateY(0); }
  .lx-btn-primary::after {
    content:''; position:absolute; top:0; bottom:0; width:42%;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,.5), transparent);
    transform: translateX(-150%) skewX(-18deg);
  }
  .lx-btn-primary:hover::after { animation: lx-shimmer .9s ease; }

  .lx-btn-ghost {
    background: var(--lx-chip-bg); color: var(--shell-text-secondary); font-weight:600;
    border: 1px solid var(--lx-card-border); cursor:pointer; font-family:inherit; border-radius:12px;
    backdrop-filter: blur(8px);
    transition: color .18s, border-color .18s, transform .2s, background .18s;
  }
  .lx-btn-ghost:hover { color: var(--shell-text-strong); border-color: var(--lx-card-border-h); transform: translateY(-2px); }

  /* ── Hero ────────────────────────────────────────────────────────── */
  .lx-hero-word { display:inline-block; opacity:0; animation: lx-rise 1s cubic-bezier(.16,1,.3,1) forwards; }
  .lx-grad-text {
    background: var(--lx-grad); background-size: 200% auto;
    -webkit-background-clip: text; background-clip: text;
    color: transparent; -webkit-text-fill-color: transparent;
    animation: lx-grad-move 7s linear infinite;
  }
  .lx-badge {
    display:inline-flex; align-items:center; gap:9px;
    background: var(--lx-green-tint); border:1px solid var(--lx-green-border);
    border-radius: 999px; padding: 7px 16px;
    font-size: 11px; font-weight:700; color: var(--shell-green); letter-spacing:1.6px;
    animation: lx-rise .9s cubic-bezier(.16,1,.3,1) both;
  }
  .lx-badge-dot { position:relative; width:7px; height:7px; border-radius:50%; background: var(--shell-green); }
  .lx-badge-dot::after {
    content:''; position:absolute; inset:0; border-radius:50%;
    background: var(--shell-green); animation: lx-ping 1.8s cubic-bezier(0,0,.2,1) infinite;
  }
  .lx-chip {
    display:inline-flex; align-items:center; gap:7px;
    padding: 6px 13px; border-radius:999px; font-size:12px; font-weight:600;
    background: var(--lx-chip-bg); border:1px solid var(--lx-card-border);
    color: var(--shell-text-muted); transition: border-color .2s, color .2s, transform .2s;
  }
  .lx-chip:hover { border-color: var(--lx-card-border-h); color: var(--shell-text-secondary); transform: translateY(-2px); }

  /* ── Console / terminal ──────────────────────────────────────────── */
  .lx-console {
    position:relative; border-radius: 18px; overflow:hidden;
    background: var(--lx-term-bg); border: 1px solid var(--lx-term-border);
    backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
    box-shadow: var(--lx-card-shadow);
  }
  .lx-console::after {
    content:''; position:absolute; left:0; right:0; height:60px; pointer-events:none;
    background: linear-gradient(180deg, transparent, var(--lx-glow-a), transparent);
    opacity:.5; animation: lx-scanline 7s ease-in-out infinite;
  }
  .lx-float-card {
    position:absolute; border-radius:16px; padding: 14px 18px;
    background: var(--lx-glass); border:1px solid var(--lx-card-border);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
    box-shadow: var(--lx-float-shadow); z-index: 3;
  }
  .lx-ring-anim { animation: lx-ring-in 1.8s cubic-bezier(.16,1,.3,1) both .6s; }

  .lx-orbit-field { position:absolute; inset:0; pointer-events:none; display:flex; align-items:center; justify-content:center; }
  .lx-orbit-ring { position:absolute; border-radius:50%; border:1px dashed var(--lx-grid-strong); }
  .lx-orbit-spin { position:absolute; inset:0; animation: lx-orbit linear infinite; }
  .lx-orbit-node {
    position:absolute; width:30px; height:30px; border-radius:10px;
    background: var(--lx-glass); border:1px solid var(--lx-card-border);
    display:flex; align-items:center; justify-content:center;
    backdrop-filter: blur(8px); box-shadow: var(--lx-float-shadow);
  }

  /* ── Marquee ─────────────────────────────────────────────────────── */
  .lx-marquee {
    overflow:hidden; padding: 22px 0; border-top:1px solid var(--lx-card-border); border-bottom:1px solid var(--lx-card-border);
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent);
            mask-image: linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent);
  }
  .lx-marquee-track { display:flex; gap: 56px; width:max-content; animation: lx-scroll 36s linear infinite; }
  .lx-marquee:hover .lx-marquee-track { animation-play-state: paused; }

  /* ── Cards / spotlight ───────────────────────────────────────────── */
  .lx-card {
    position:relative; border-radius:18px; padding: 28px;
    background: var(--lx-card-bg); border: 1px solid var(--lx-card-border);
    backdrop-filter: blur(10px); overflow:hidden;
    transition: transform .35s cubic-bezier(.16,1,.3,1), border-color .3s, box-shadow .35s;
  }
  .lx-card:hover { transform: translateY(-5px); border-color: var(--lx-card-border-h); box-shadow: var(--lx-card-shadow); }
  .lx-card::before {
    content:''; position:absolute; inset:0; pointer-events:none; opacity:0; transition: opacity .35s;
    background: radial-gradient(420px circle at var(--mx,50%) var(--my,50%), var(--lx-spot), transparent 42%);
  }
  .lx-card:hover::before { opacity:1; }

  /* ── Pipeline ────────────────────────────────────────────────────── */
  .lx-pipe-line { position:relative; height:2px; background: var(--lx-grid-strong); overflow:hidden; border-radius:2px; }
  .lx-pipe-line::before {
    content:''; position:absolute; top:0; bottom:0; width:18%; border-radius:2px;
    background: linear-gradient(90deg, transparent, var(--shell-green), transparent);
    animation: lx-beam 2.8s linear infinite;
  }
  .lx-pipe-line-v { position:relative; width:2px; background: var(--lx-grid-strong); overflow:hidden; border-radius:2px; }
  .lx-pipe-line-v::before {
    content:''; position:absolute; left:0; right:0; height:22%; border-radius:2px;
    background: linear-gradient(180deg, transparent, var(--shell-green), transparent);
    animation: lx-beam-v 2.4s linear infinite;
  }

  /* ── Score bars ──────────────────────────────────────────────────── */
  .lx-bar { height:4px; border-radius:3px; background: var(--lx-grid-strong); overflow:hidden; }
  .lx-bar-fill { height:100%; border-radius:3px; width:0; transition: width 1.3s cubic-bezier(.16,1,.3,1); transition-delay: var(--bar-delay, 0ms); }
  .lx-in .lx-bar-fill { width: var(--bar-w); }

  /* ── Timeline ────────────────────────────────────────────────────── */
  .lx-tl-dot {
    position:absolute; left:-5px; top:26px; width:11px; height:11px; border-radius:50%;
    background: var(--lx-bg); border:2px solid var(--shell-green); z-index:1;
  }

  /* ── Conic spinning border ───────────────────────────────────────── */
  .lx-border-spin { position:relative; border-radius:26px; padding:1.5px; overflow:hidden; }
  .lx-border-spin::before {
    content:''; position:absolute; inset:-160%;
    background: conic-gradient(from 0deg, transparent 0deg 260deg, #00d97e 300deg, #22d3ee 330deg, transparent 360deg);
    animation: lx-spin 5.5s linear infinite;
  }
  :root[data-theme="light"] .lx-border-spin::before {
    background: conic-gradient(from 0deg, transparent 0deg 260deg, #059669 300deg, #0891b2 330deg, transparent 360deg);
  }
  .lx-border-spin-inner {
    position:relative; border-radius:24.5px; overflow:hidden;
    background: var(--lx-bg-alt);
  }

  /* ── Misc ────────────────────────────────────────────────────────── */
  .lx-pulse { animation: lx-pulse 1.9s ease-in-out infinite; }
  .lx-blink { animation: lx-blink .65s step-end infinite; }
  .lx-float-slow { animation: lx-float 7s ease-in-out infinite; }
  .lx-float-alt  { animation: lx-float-r 9s ease-in-out infinite; }
  .lx-foot-link {
    font-size:13px; color: var(--shell-text-muted); margin-bottom:11px; cursor:pointer;
    transition: color .18s, transform .18s;
    text-decoration:none; display:block;
  }
  .lx-foot-link:hover { color: var(--shell-green); transform: translateX(3px); }
  .lx-social-row { display:flex; gap:10px; margin-top:18px; flex-wrap:wrap; }
  .lx-social {
    width:36px; height:36px; border-radius:10px; display:flex; align-items:center; justify-content:center;
    color: var(--shell-text-muted); border:1px solid var(--lx-card-border); background: var(--lx-card-bg);
    transition: color .18s, border-color .18s, transform .18s, background .18s;
  }
  .lx-social:hover { color: var(--shell-green); border-color: var(--shell-green); transform: translateY(-2px); }
  .lx-social svg { width:17px; height:17px; }

  @media (prefers-reduced-motion: reduce) {
    .lx-orb, .lx-console::after, .lx-marquee-track, .lx-pipe-line::before, .lx-pipe-line-v::before,
    .lx-border-spin::before, .lx-orbit-spin, .lx-float-slow, .lx-float-alt, .lx-badge-dot::after { animation: none !important; }
    .lx-hero-word, .lx-badge { animation: none !important; opacity:1 !important; }
  }

  @media (max-width: 960px) {
    .lx-hero-grid { grid-template-columns: 1fr !important; gap: 56px !important; }
    .lx-nav-links { display: none !important; }
    .lx-float-card { display:none; }
  }

  @media (max-width: 640px) {
    .lx-nav {
      top: 10px; width: calc(100% - 20px);
      padding: 0 12px; height: 54px; border-radius: 14px;
    }
    .lx-nav-actions { gap: 7px; }
    .lx-nav-signin { display: none !important; }
    .lx-nav-cta { padding: 9px 16px !important; font-size: 13px !important; }
  }

  @media (max-width: 380px) {
    .lx-nav { padding: 0 10px; }
    .lx-nav-actions { gap: 5px; }
    .lx-nav-cta { padding: 8px 13px !important; font-size: 12.5px !important; }
  }
`;

/* ────────────────────────────────────────────────────────────────────────
   Helpers
   ──────────────────────────────────────────────────────────────────────── */
const WRAP: CSSProperties = { maxWidth: 1180, margin: '0 auto', padding: '104px 28px' };

/** mouse-tracking spotlight for .lx-card */
function trackSpot(e: React.MouseEvent<HTMLDivElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

function SectionTag({ children }: { children: string }) {
  return (
    <div className="lx-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 11, color: 'var(--shell-green)', letterSpacing: 2.5, marginBottom: 18 }}>
      <span style={{ width: 22, height: 1, background: 'var(--shell-green)', opacity: .6 }} />
      {children}
    </div>
  );
}

function H2({ children, center, maxWidth = 640 }: { children: ReactNode; center?: boolean; maxWidth?: number }) {
  return (
    <h2 style={{
      fontSize: 'clamp(28px,3.6vw,46px)', fontWeight: 700, letterSpacing: '-1.4px', lineHeight: 1.1,
      margin: center ? '0 auto 16px' : '0 0 16px', maxWidth, color: 'var(--shell-text-strong)',
      textAlign: center ? 'center' : 'left',
    }}>
      {children}
    </h2>
  );
}

function Sub({ children, center, maxWidth = 560 }: { children: ReactNode; center?: boolean; maxWidth?: number }) {
  return (
    <p style={{
      fontSize: 15.5, color: 'var(--shell-text-muted)', lineHeight: 1.85,
      margin: center ? '0 auto' : 0, maxWidth, textAlign: center ? 'center' : 'left',
    }}>
      {children}
    </p>
  );
}

function Logo({ size = 30 }: { size?: number }) {
  return <BrandLogo size={size} />;
}

/* ────────────────────────────────────────────────────────────────────────
   Scroll progress + Nav
   ──────────────────────────────────────────────────────────────────────── */
// Nav destinations are <Link>s now, so the page no longer passes navigate
// callbacks down; only the auth CTAs still need one.
function ScrollChrome({ onAuth }: { onAuth: () => void }) {
  const [progress, setProgress] = useState(0);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setProgress(max > 0 ? h.scrollTop / max : 0);
      setScrolled(h.scrollTop > 24);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toRoadmap = () => document.getElementById('roadmap')?.scrollIntoView({ behavior: 'smooth' });

  return (
    <>
      <div className="lx-progress" style={{ transform: `scaleX(${progress})` }} />
      <nav className={`lx-nav${scrolled ? ' scrolled' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <Logo size={30} />
          <BrandWordmark size={16} />
        </div>
        <div className="lx-nav-links" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Link className="lx-nav-btn" to="/answer-engine-optimization-tool">Platform</Link>
          <Link className="lx-nav-btn" to="/blog">Blog</Link>
          <a className="lx-nav-btn" href="/#roadmap" onClick={e => { e.preventDefault(); toRoadmap(); }}>Roadmap</a>
          <Link className="lx-nav-btn" to="/pricing">Pricing</Link>
          <Link className="lx-nav-btn" to="/about">About</Link>
          <Link className="lx-nav-btn" to="/contact">Contact</Link>
        </div>
        <div className="lx-nav-actions" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <ThemeToggle />
          <button className="lx-btn-ghost lx-nav-signin" onClick={onAuth} style={{ padding: '8px 16px', fontSize: 13 }}>Sign In</button>
          <button className="lx-btn-primary lx-nav-cta" onClick={onAuth} style={{ padding: '9px 18px', fontSize: 13 }}>Get Started</button>
        </div>
      </nav>
    </>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Hero, staggered headline + live agent console + floating proof cards
   ──────────────────────────────────────────────────────────────────────── */
const SCAN_LINES = [
  { tone: 'cmd', text: 'opsyra scan https://yoursite.com' },
  { tone: 'ok', text: 'Crawled 312 pages, sitemap parsed, robots.txt respected' },
  { tone: 'ok', text: 'Scored 11 AI-citability signals on every page' },
  { tone: 'warn', text: '41 pages are invisible to ChatGPT & Perplexity' },
  { tone: 'ok', text: 'Topic authority mapped across 4 strategic zones' },
  { tone: 'run', text: 'Probing live answer engines, cited in 3 / 18 queries' },
  { tone: 'ok', text: 'Per-page fix plans + 12-week roadmap generated' },
  { tone: 'done', text: 'Strategy ready → open dashboard' },
] as const;

const TONE_STYLE: Record<string, { mark: string; color: string }> = {
  cmd:  { mark: '$',  color: 'var(--shell-green)' },
  ok:   { mark: '✓',  color: '#34d399' },
  warn: { mark: '!',  color: '#fbbf24' },
  run:  { mark: '»',  color: '#22d3ee' },
  done: { mark: '★',  color: '#a78bfa' },
};

function AgentConsole() {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const t = setTimeout(
      () => setShown(s => (s >= SCAN_LINES.length ? 0 : s + 1)),
      shown === 0 ? 900 : shown >= SCAN_LINES.length ? 4200 : 720,
    );
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div className="lx-console">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', background: 'var(--lx-term-chrome)', borderBottom: '1px solid var(--lx-term-border)' }}>
        <div style={{ display: 'flex', gap: 7 }}>
          {['#ff5f57', '#febc2e', '#28c840'].map(c => <span key={c} style={{ width: 11, height: 11, borderRadius: '50%', background: c, opacity: .85 }} />)}
        </div>
        <span className="lx-mono" style={{ fontSize: 10.5, color: 'var(--lx-term-dim)', letterSpacing: 2 }}>OPSYRA_AGENT // LIVE</span>
        <span className="lx-mono lx-pulse" style={{ fontSize: 10, color: 'var(--shell-green)', display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--shell-green)' }} />REC
        </span>
      </div>
      <div className="lx-mono" style={{ padding: '20px 22px 24px', fontSize: 12.5, minHeight: 268, lineHeight: 2.05 }}>
        {SCAN_LINES.slice(0, shown).map((l, i) => {
          const s = TONE_STYLE[l.tone];
          return (
            <div key={i} style={{ display: 'flex', gap: 12, animation: 'lx-rise .45s cubic-bezier(.16,1,.3,1) both' }}>
              <span style={{ color: s.color, fontWeight: 700, width: 12, flexShrink: 0 }}>{s.mark}</span>
              <span style={{ color: l.tone === 'cmd' ? 'var(--shell-text-strong)' : 'var(--lx-term-text)', fontWeight: l.tone === 'cmd' ? 700 : 400 }}>
                {l.text}
              </span>
            </div>
          );
        })}
        <span className="lx-blink" style={{ color: 'var(--shell-green)' }}>▍</span>
      </div>
    </div>
  );
}

function ScoreRingCard() {
  return (
    <div className="lx-float-card lx-float-slow" style={{ top: -34, right: -26, display: 'flex', alignItems: 'center', gap: 13 }}>
      <svg width="58" height="58" viewBox="0 0 80 80">
        <circle cx="40" cy="40" r="34" fill="none" stroke="var(--lx-grid-strong)" strokeWidth="7" />
        <circle
          className="lx-ring-anim"
          cx="40" cy="40" r="34" fill="none" stroke="var(--shell-green)" strokeWidth="7" strokeLinecap="round"
          strokeDasharray="214" strokeDashoffset={214 * (1 - 0.82)} transform="rotate(-90 40 40)"
          style={{ filter: 'drop-shadow(0 0 6px var(--lx-glow-a))' }}
        />
        <text x="40" y="46" textAnchor="middle" fontSize="20" fontWeight="800" fill="var(--shell-text-strong)" fontFamily="'Space Grotesk',sans-serif">82</text>
      </svg>
      <div>
        <div className="lx-mono" style={{ fontSize: 9.5, letterSpacing: 1.8, color: 'var(--shell-text-faint)', marginBottom: 4 }}>AEO SCORE</div>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--shell-text-strong)' }}>Highly Citable</div>
        <div style={{ fontSize: 11, color: '#34d399', fontWeight: 600 }}>▲ +27 this month</div>
      </div>
    </div>
  );
}

function CitedToast() {
  return (
    <div className="lx-float-card lx-float-alt" style={{ bottom: -30, left: -30, display: 'flex', alignItems: 'center', gap: 11 }}>
      <div style={{
        width: 34, height: 34, borderRadius: 10, flexShrink: 0,
        background: 'var(--lx-green-tint)', border: '1px solid var(--lx-green-border)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M3 8.5l3.5 3.5L13 5" stroke="var(--shell-green)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--shell-text-strong)' }}>Cited in Perplexity</div>
        <div className="lx-mono" style={{ fontSize: 10, color: 'var(--shell-text-faint)', marginTop: 2 }}>/blog/best-practices · just now</div>
      </div>
    </div>
  );
}

function OrbitField() {
  const engines = [
    { label: 'GPT', ring: 0, dur: 26, start: 0 },
    { label: 'PPLX', ring: 0, dur: 26, start: 180 },
    { label: 'GEM', ring: 1, dur: 38, start: 90 },
    { label: 'AIO', ring: 1, dur: 38, start: 270 },
  ];
  const ringSize = [430, 560];
  return (
    <div className="lx-orbit-field" aria-hidden>
      {ringSize.map(s => <div key={s} className="lx-orbit-ring" style={{ width: s, height: s }} />)}
      {engines.map(e => (
        <div key={e.label} style={{ position: 'absolute', width: ringSize[e.ring], height: ringSize[e.ring] }}>
          <div className="lx-orbit-spin" style={{ animationDuration: `${e.dur}s`, transform: `rotate(${e.start}deg)` }}>
            <div className="lx-orbit-node" style={{ top: -15, left: '50%', marginLeft: -15 }}>
              <span className="lx-mono" style={{ fontSize: 7.5, fontWeight: 700, color: 'var(--shell-green)', letterSpacing: .5 }}>{e.label}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Hero({ onAuth }: { onAuth: () => void }) {
  const line1 = 'Your brand,'.split(' ');
  const line2 = 'in AI answers.'.split(' ');
  let w = 0;
  const word = (text: string, grad = false) => {
    w += 1;
    return (
      <span key={`${text}-${w}`} className="lx-hero-word" style={{ animationDelay: `${120 + w * 90}ms`, marginRight: '0.26em' }}>
        {grad ? <span className="lx-grad-text">{text}</span> : text}
      </span>
    );
  };

  return (
    <section style={{ position: 'relative', paddingTop: 158, overflow: 'hidden' }}>
      {/* background field */}
      <div className="lx-orb lx-orb-a" style={{ width: 560, height: 560, top: -180, left: -140 }} />
      <div className="lx-orb lx-orb-b" style={{ width: 480, height: 480, top: 60, right: -160 }} />
      <div className="lx-orb lx-orb-c" style={{ width: 420, height: 420, bottom: -200, left: '38%' }} />
      <div className="lx-gridbg" />

      <div className="lx-hero-grid" style={{ ...WRAP, padding: '0 28px 96px', display: 'grid', gridTemplateColumns: '1.02fr .98fr', gap: 64, alignItems: 'center', position: 'relative' }}>
        {/* left, copy */}
        <div>
          <div className="lx-badge lx-mono" style={{ marginBottom: 30 }}>
            <span className="lx-badge-dot" />
            AEO + GEO · ANSWER ENGINE OPTIMIZATION
          </div>

          <h1 style={{ fontSize: 'clamp(42px,5vw,68px)', fontWeight: 700, lineHeight: 1.04, letterSpacing: '-2.6px', margin: '0 0 26px', color: 'var(--shell-text-strong)' }}>
            <span style={{ display: 'block' }}>{line1.map(t => word(t))}</span>
            <span style={{ display: 'block' }}>{line2.map(t => word(t, true))}</span>
          </h1>

          <p style={{ fontSize: 16.5, color: 'var(--shell-text-muted)', lineHeight: 1.9, maxWidth: 470, margin: '0 0 38px', animation: 'lx-rise 1s cubic-bezier(.16,1,.3,1) both .75s' }}>
            Google ranks pages. AI engines pick answers. OPSYRA crawls your site, scores every page on
            11 citability signals, maps the gaps your competitors own, then measures whether
            <strong style={{ color: 'var(--shell-text-secondary)' }}> ChatGPT, Perplexity, and Google AI Overviews</strong> actually
            cite you, and ships the strategy to make them.
          </p>

          <div style={{ display: 'flex', gap: 13, flexWrap: 'wrap', marginBottom: 36, animation: 'lx-rise 1s cubic-bezier(.16,1,.3,1) both .9s' }}>
            <button className="lx-btn-primary" onClick={onAuth} style={{ padding: '15px 32px', fontSize: 15 }}>
              Get Started&nbsp;&nbsp;→
            </button>
            <button className="lx-btn-ghost" onClick={() => document.getElementById('pipeline')?.scrollIntoView({ behavior: 'smooth' })} style={{ padding: '15px 26px', fontSize: 15 }}>
              See how it works
            </button>
          </div>

          <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', animation: 'lx-fade 1.4s ease both 1.2s' }}>
            {['ChatGPT', 'Perplexity', 'Gemini', 'AI Overviews', 'Copilot'].map(e => (
              <span key={e} className="lx-chip">
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--shell-green)' }} />
                {e}
              </span>
            ))}
          </div>
        </div>

        {/* right, console + orbits + floating proof */}
        <div style={{ position: 'relative', animation: 'lx-rise 1.1s cubic-bezier(.16,1,.3,1) both .5s' }}>
          <OrbitField />
          <div style={{ position: 'relative' }}>
            <AgentConsole />
            <ScoreRingCard />
            <CitedToast />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Marquee + animated stats
   ──────────────────────────────────────────────────────────────────────── */
function Marquee() {
  const items = [
    'ANSWER-FIRST STRUCTURE', 'FAQ SCHEMA', 'E-E-A-T SIGNALS', 'ZONE MATRIX', 'CITATION GAPS',
    'PGVECTOR EMBEDDINGS', 'TOPICAL AUTHORITY', 'ZERO-CLICK RISK', 'KEYWORD INTELLIGENCE',
    '12-WEEK ROADMAP', 'INTERNAL LINK GRAPH', 'ENTITY COVERAGE',
    'AI VISIBILITY TRACKING', 'SHARE OF VOICE', 'CITATION LEADERBOARD',
  ];
  const row = [...items, ...items];
  return (
    <div className="lx-marquee">
      <div className="lx-marquee-track">
        {row.map((t, i) => (
          <span key={i} className="lx-mono" style={{ fontSize: 11.5, letterSpacing: 2.4, color: 'var(--shell-text-faint)', display: 'flex', alignItems: 'center', gap: 56, whiteSpace: 'nowrap' }}>
            {t}
            <span style={{ color: 'var(--shell-green)', fontSize: 9 }}>◆</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Stats() {
  const stats = [
    { to: 500, suffix: '+', label: 'Pages crawled per run' },
    { to: 11, suffix: '', label: 'AI citability signals scored' },
    { to: 4, suffix: '', label: 'Strategic AEO zones mapped' },
    { to: 12, suffix: 'wk', label: 'Keyword-backed content roadmap' },
  ];
  return (
    <div style={{ background: 'var(--lx-bg-alt)', borderBottom: '1px solid var(--lx-card-border)' }}>
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: '0 28px', display: 'flex', flexWrap: 'wrap' }}>
        {stats.map((s, i) => (
          <Reveal key={s.label} delay={i * 120} style={{ flex: 1, minWidth: 180 }}>
            <div style={{ padding: '38px 26px', borderRight: i < stats.length - 1 ? '1px solid var(--lx-card-border)' : 'none' }}>
              <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-2px', color: 'var(--shell-text-strong)', marginBottom: 6 }}>
                <CountUp to={s.to} suffix={s.suffix} />
              </div>
              <div className="lx-mono" style={{ fontSize: 11, letterSpacing: 1, color: 'var(--shell-text-muted)' }}>{s.label.toUpperCase()}</div>
            </div>
          </Reveal>
        ))}
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [01] The shift
   ──────────────────────────────────────────────────────────────────────── */
function ShiftSection() {
  const cards = [
    { label: 'Google AI Overviews', dot: '#4285F4', pct: '40%', stat: 'of searches now trigger an AI Overview', desc: 'One synthesized answer replaces ten blue links. Pages that aren\'t structured for citation simply don\'t appear, no matter how well they rank.' },
    { label: 'ChatGPT + Search', dot: '#10A37F', pct: '100M+', stat: 'daily users asking buying questions', desc: 'ChatGPT cites sources directly. Without answer-first structure, FAQ schema, and author signals, your pages are invisible to the model.' },
    { label: 'Perplexity', dot: '#20B2AA', pct: '15M+', stat: 'monthly users expecting cited answers', desc: 'Perplexity rewards factual density, clear authorship, and structured data, exactly the signals OPSYRA audits and fixes on every page.' },
  ];
  return (
    <section style={{ ...WRAP, position: 'relative' }}>
      <Reveal>
        <SectionTag>[01] // THE SHIFT</SectionTag>
        <H2>Search didn't die.<br />It started <span className="lx-grad-text">answering back.</span></H2>
        <Sub>AI engines answer queries directly from your content, or your competitors'. Being indexed is no
        longer the game. Being <strong style={{ color: 'var(--shell-text-secondary)' }}>cited</strong> is.</Sub>
      </Reveal>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(290px,1fr))', gap: 16, margin: '52px 0 40px' }}>
        {cards.map((c, i) => (
          <Reveal key={c.label} delay={i * 140}>
            <div className="lx-card" onMouseMove={trackSpot} style={{ height: '100%', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 16 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: c.dot, boxShadow: `0 0 10px ${c.dot}` }} />
                <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--shell-text-secondary)' }}>{c.label}</span>
              </div>
              <p style={{ fontSize: 13.5, color: 'var(--shell-text-muted)', lineHeight: 1.8, margin: '0 0 22px' }}>{c.desc}</p>
              <div style={{ borderTop: '1px solid var(--lx-card-border)', paddingTop: 18 }}>
                <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-1.2px', color: 'var(--shell-text-strong)', marginBottom: 4 }}>{c.pct}</div>
                <div className="lx-mono" style={{ fontSize: 10.5, color: 'var(--shell-text-faint)', letterSpacing: .6 }}>{c.stat.toUpperCase()}</div>
              </div>
            </div>
          </Reveal>
        ))}
      </div>

      <Reveal delay={120}>
        <div style={{
          background: 'var(--lx-green-tint)', border: '1px solid var(--lx-green-border)', borderRadius: 16,
          padding: '22px 26px', display: 'flex', alignItems: 'center', gap: 18,
        }}>
          <Logo size={40} />
          <p style={{ margin: 0, fontSize: 14.5, color: 'var(--shell-text-secondary)', lineHeight: 1.75 }}>
            <span style={{ color: 'var(--shell-green)', fontWeight: 700 }}>OPSYRA shows you exactly why AI skips your content</span>, it
            scores every page on citability, measures whether engines actually cite you, then generates a per-page fix plan
            covering schema, structure, authorship, and format for everything that scores under 70.
          </p>
        </div>
      </Reveal>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [02] Pipeline, three connected phases
   ──────────────────────────────────────────────────────────────────────── */
function PipelineSection() {
  const phases = [
    {
      n: '01', title: 'Crawl', color: '#22d3ee', rgb: '34,211,238',
      desc: 'A BFS deep crawler maps every page on your domain, content, headings, metadata, schema, publishing signals. Zero configuration.',
      items: ['500+ pages per run, robots.txt respected', 'Sitemap parsing + URL normalisation', 'Page type, funnel stage & intent detection'],
    },
    {
      n: '02', title: 'Analyse', color: '#00d97e', rgb: '0,217,126',
      desc: 'Every page is scored on 11 AI-citability signals, E-E-A-T audited, and embedded into a 1536-dimension vector space.',
      items: ['Citability score 0–100 per page', 'E-E-A-T audit + zero-click risk rating', 'Business intelligence profile via a premium-tier LLM'],
    },
    {
      n: '03', title: 'Strategize', color: '#a78bfa', rgb: '167,139,250',
      desc: 'Authority scoring, zone classification, and live web research compile into a 12-week keyword-backed content roadmap.',
      items: ['AEO Zone Matrix + topical authority', 'Signal-validated content gap detection', '12-week roadmap with writer briefs'],
    },
  ];
  return (
    <section id="pipeline" style={{ background: 'var(--lx-bg-alt)', borderTop: '1px solid var(--lx-card-border)', borderBottom: '1px solid var(--lx-card-border)', position: 'relative', overflow: 'hidden' }}>
      <div className="lx-orb lx-orb-b" style={{ width: 460, height: 460, top: -200, right: '20%', opacity: .6 }} />
      <div style={WRAP}>
        <Reveal>
          <SectionTag>[02] // THE PIPELINE</SectionTag>
          <H2>Drop a URL.<br />The agent does the rest.</H2>
          <Sub>Three autonomous phases run back-to-back, no setup, no integrations, no manual tagging.
          Re-crawls keep everything fresh automatically.</Sub>
        </Reveal>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 0, marginTop: 60, alignItems: 'stretch' }}>
          {phases.map((p, i) => (
            <div key={p.n} style={{ display: 'flex', flexDirection: 'column' }}>
              {/* connector row */}
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 26 }}>
                <Reveal delay={i * 200} dir="scale">
                  <div style={{
                    width: 52, height: 52, borderRadius: 15, flexShrink: 0,
                    background: `rgba(${p.rgb},.1)`, border: `1px solid rgba(${p.rgb},.35)`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: `0 0 24px rgba(${p.rgb},.18)`,
                  }}>
                    <span className="lx-mono" style={{ fontSize: 15, fontWeight: 700, color: p.color }}>{p.n}</span>
                  </div>
                </Reveal>
                {i < phases.length - 1 && <div className="lx-pipe-line" style={{ flex: 1, margin: '0 14px' }} />}
                {i === phases.length - 1 && <div style={{ flex: 1 }} />}
              </div>

              <Reveal delay={i * 200 + 120} style={{ flex: 1, display: 'flex' }}>
                <div className="lx-card" onMouseMove={trackSpot} style={{ marginRight: i < phases.length - 1 ? 18 : 0, flex: 1, boxSizing: 'border-box' }}>
                  <h3 style={{ fontSize: 21, fontWeight: 700, margin: '0 0 12px', letterSpacing: '-.5px', color: 'var(--shell-text-strong)' }}>{p.title}</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--shell-text-muted)', lineHeight: 1.8, margin: '0 0 20px' }}>{p.desc}</p>
                  <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {p.items.map(item => (
                      <li key={item} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, fontSize: 12.5, color: 'var(--shell-text-secondary)' }}>
                        <svg width="13" height="13" viewBox="0 0 12 12" fill="none" style={{ marginTop: 2, flexShrink: 0 }}>
                          <path d="M2 6l3 3 5-5" stroke={p.color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [03] Citability scoring, bars animate in on scroll
   ──────────────────────────────────────────────────────────────────────── */
const SIGNALS = [
  { signal: 'Answer-first opening paragraph', pts: 15, max: 15 },
  { signal: 'FAQ schema markup', pts: 15, max: 15 },
  { signal: 'Article / HowTo schema', pts: 8, max: 10 },
  { signal: 'Question-style headings', pts: 9, max: 10 },
  { signal: 'Citable block structure', pts: 8, max: 10 },
  { signal: 'Author byline present', pts: 10, max: 10 },
  { signal: 'Original data or statistics', pts: 7, max: 10 },
  { signal: 'Word count in optimal range', pts: 5, max: 5 },
  { signal: 'Authority outbound links', pts: 3, max: 5 },
  { signal: 'Freshness (< 12 months)', pts: 0, max: 5 },
  { signal: 'Meta description quality', pts: 2, max: 5 },
];

function ScoringSection() {
  const { ref, inView } = useInView<HTMLDivElement>(0.3);
  return (
    <section style={{ ...WRAP, position: 'relative' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(330px,1fr))', gap: 64, alignItems: 'center' }}>
        <Reveal dir="left">
          <SectionTag>[03] // CITABILITY ENGINE</SectionTag>
          <H2 maxWidth={460}>11 signals decide if AI <span className="lx-grad-text">cites you or skips you.</span></H2>
          <Sub maxWidth={440}>Every crawled page gets scored on the exact signals answer engines use to pick sources.
          Anything under 70 receives an AI-generated fix plan, with copy-paste schema included.</Sub>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 30 }}>
            {[
              { band: 'Highly Citable', range: '≥ 80', color: '#4ade80' },
              { band: 'Partially Citable', range: '55–79', color: '#fbbf24' },
              { band: 'Needs Work', range: '30–54', color: '#fb923c' },
              { band: 'Not AI-Ready', range: '< 30', color: '#f87171' },
            ].map((b, i) => (
              <Reveal key={b.band} delay={i * 110}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                  <span style={{ width: 9, height: 9, borderRadius: '50%', background: b.color, boxShadow: `0 0 8px ${b.color}66`, flexShrink: 0 }} />
                  <span style={{ fontSize: 13.5, color: 'var(--shell-text-secondary)', flex: 1, fontWeight: 600 }}>{b.band}</span>
                  <span className="lx-mono" style={{ fontSize: 11, color: 'var(--shell-text-faint)' }}>{b.range}</span>
                </div>
              </Reveal>
            ))}
          </div>
        </Reveal>

        <Reveal dir="right" delay={150}>
          <div ref={ref} className={`lx-card${inView ? ' lx-in' : ''}`} style={{ padding: 0, cursor: 'default' }} onMouseMove={trackSpot}>
            <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--lx-card-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span className="lx-mono" style={{ fontSize: 11.5, color: 'var(--shell-text-faint)' }}>yoursite.com/blog/best-practices</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span style={{ fontSize: 24, fontWeight: 800, color: 'var(--shell-green)' }}>{inView ? <CountUp to={82} duration={1400} /> : 0}</span>
                <span className="lx-mono" style={{ fontSize: 9.5, padding: '4px 9px', background: 'rgba(74,222,128,.1)', border: '1px solid rgba(74,222,128,.3)', borderRadius: 6, color: '#4ade80', fontWeight: 700, letterSpacing: .8 }}>HIGHLY CITABLE</span>
              </div>
            </div>
            <div style={{ padding: '10px 22px 18px' }}>
              {SIGNALS.map((s, i) => (
                <div key={s.signal} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: i < SIGNALS.length - 1 ? '1px solid var(--lx-card-border)' : 'none' }}>
                  <span style={{ flex: 1, fontSize: 12, color: 'var(--shell-text-muted)' }}>{s.signal}</span>
                  <div className="lx-bar" style={{ width: 86, flexShrink: 0 }}>
                    <div
                      className="lx-bar-fill"
                      style={{
                        ['--bar-w' as string]: `${(s.pts / s.max) * 100}%`,
                        ['--bar-delay' as string]: `${i * 90}ms`,
                        background: s.pts === s.max ? 'var(--shell-green)' : s.pts >= s.max * .6 ? '#fbbf24' : '#f87171',
                      } as CSSProperties}
                    />
                  </div>
                  <span className="lx-mono" style={{ fontSize: 11, color: s.pts === s.max ? 'var(--shell-green)' : 'var(--shell-text-faint)', width: 36, textAlign: 'right', flexShrink: 0 }}>
                    {s.pts}/{s.max}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [04] Zone matrix
   ──────────────────────────────────────────────────────────────────────── */
function ZoneMatrixSection() {
  const zones = [
    { zone: 'A', name: 'CITED', color: '#00d97e', rgb: '0,217,126', tags: ['HIGH COVERAGE', 'AI CITES YOU'], action: 'Defend and optimise citation frequency' },
    { zone: 'B', name: 'PROTECT CLICKS', color: '#fbbf24', rgb: '251,191,36', tags: ['HIGH COVERAGE', 'AI SELF-ANSWERS'], action: 'Add unique data AI cannot replicate' },
    { zone: 'C', name: 'SKIP / REBUILD', color: '#f87171', rgb: '248,113,113', tags: ['LOW COVERAGE', 'AI SELF-ANSWERS'], action: 'Consolidate thin content, pivot to gaps' },
    { zone: 'D', name: 'OPPORTUNITY ★', color: '#a78bfa', rgb: '167,139,250', tags: ['LOW COVERAGE', 'AI CITES SOURCES'], action: 'Build fast, highest-leverage zone' },
  ];
  return (
    <section style={{ background: 'var(--lx-bg-alt)', borderTop: '1px solid var(--lx-card-border)', borderBottom: '1px solid var(--lx-card-border)', position: 'relative', overflow: 'hidden' }}>
      <div className="lx-orb lx-orb-c" style={{ width: 500, height: 500, bottom: -260, left: -160, opacity: .7 }} />
      <div style={WRAP}>
        <Reveal>
          <div style={{ textAlign: 'center', marginBottom: 56 }}>
            <SectionTag>[04] // ZONE MATRIX</SectionTag>
            <H2 center maxWidth={580}>Every topic mapped to one of four strategic zones.</H2>
            <Sub center maxWidth={500}>Coverage versus AI answerability, the matrix tells you exactly where to build, protect, and cut.</Sub>
          </div>
        </Reveal>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(290px,1fr))', gap: 14, maxWidth: 880, margin: '0 auto' }}>
          {zones.map((z, i) => (
            <Reveal key={z.zone} delay={i * 130} dir={i % 2 === 0 ? 'left' : 'right'}>
              <div className="lx-card" onMouseMove={trackSpot} style={{ height: '100%', boxSizing: 'border-box' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                  <div style={{
                    width: 40, height: 40, borderRadius: 12,
                    background: `rgba(${z.rgb},.12)`, border: `1.5px solid rgba(${z.rgb},.4)`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    boxShadow: `0 0 18px rgba(${z.rgb},.18)`,
                  }}>
                    <span style={{ fontSize: 17, fontWeight: 800, color: z.color }}>{z.zone}</span>
                  </div>
                  <span className="lx-mono" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--shell-text-secondary)', letterSpacing: 1 }}>{z.name}</span>
                </div>
                <div style={{ display: 'flex', gap: 7, marginBottom: 16, flexWrap: 'wrap' }}>
                  {z.tags.map(t => (
                    <span key={t} className="lx-mono" style={{ fontSize: 9.5, padding: '3px 9px', borderRadius: 5, background: 'var(--lx-chip-bg)', color: 'var(--shell-text-muted)', border: '1px solid var(--lx-card-border)', letterSpacing: .6 }}>
                      {t}
                    </span>
                  ))}
                </div>
                <div className="lx-mono" style={{ fontSize: 11.5, color: z.color, display: 'flex', alignItems: 'center', gap: 7 }}>
                  <svg width="11" height="11" viewBox="0 0 10 10" fill="none">
                    <path d="M2 5h6M5 2l3 3-3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {z.action}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [05] Capabilities, bento grid
   ──────────────────────────────────────────────────────────────────────── */
function CapabilitiesSection() {
  const caps = [
    { icon: '◉', title: 'Deep Crawler', desc: 'BFS traversal across 500+ pages with robots.txt compliance, sitemap parsing, and full metadata extraction, zero manual tagging.' },
    { icon: '▲', title: 'Authority Scorer', desc: 'Coverage × Depth model scores every topic cluster and pins it to zones A–D, so you always know where the next hour of effort pays most.', stat: { label: 'AVG AUTHORITY GAIN', val: '+34 pts', pct: 70 } },
    { icon: '◎', title: 'Gap Detector', desc: 'Signal-validated gaps across subtopic, funnel, FAQ, entity, and cluster depth, plus AI-citation and click-worthy gaps from a strategic LLM layer.', stat: { label: 'GAP RELEVANCE', val: '91.2%', pct: 91 } },
    { icon: '⬢', title: 'AEO Audit', desc: '11-signal citability score per page with E-E-A-T audit, zero-click risk, schema detection, and JSON-LD generated for you.' },
    { icon: '◈', title: 'Keyword Engine', desc: 'Real search volume, difficulty, and CPC from DataForSEO Labs attached to every gap and every roadmap brief.', stat: { label: 'KEYWORD COVERAGE', val: '85.4%', pct: 85 } },
    { icon: '▦', title: 'Content Roadmap', desc: '12-week publishing calendar with full AEO writer briefs, answer-first openings, FAQ blocks, schema, and author-signal requirements per piece.' },
    { icon: '∞', title: 'Link Architect', desc: 'Cosine similarity over 1536-D embeddings surfaces every high-relevance internal link with anchor text and reasoning.' },
    { icon: '✦', title: 'Article Generator', desc: 'Multi-stage pipeline turns approved gaps into business-asset articles grounded in your real product facts, voice, and personas.' },
    { icon: '◍', title: 'AI Visibility Tracker', desc: 'Probes ChatGPT Search, Perplexity, and Tavily with real buyer queries and measures whether they cite you, share of voice, brand recognition, and the domains they cite instead.', stat: { label: 'MEASURED, NOT ESTIMATED', val: 'weekly', pct: 100 } },
  ];
  return (
    <section style={WRAP}>
      <Reveal>
        <SectionTag>[05] // CAPABILITIES</SectionTag>
        <H2>A complete intelligence stack<br />for AI-era SEO.</H2>
        <Sub>Nine specialised modules run automatically, across every crawl and a weekly AI-visibility sweep. No add-ons, no per-seat upsells.</Sub>
      </Reveal>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(265px,1fr))', gap: 15, marginTop: 52 }}>
        {caps.map((c, i) => (
          <Reveal key={c.title} delay={(i % 4) * 110}>
            <div className="lx-card" onMouseMove={trackSpot} style={{ height: '100%', boxSizing: 'border-box' }}>
              <div style={{
                width: 42, height: 42, borderRadius: 12, marginBottom: 16,
                background: 'var(--lx-green-tint)', border: '1px solid var(--lx-green-border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 18, color: 'var(--shell-green)',
              }}>
                {c.icon}
              </div>
              <h3 style={{ fontSize: 15.5, fontWeight: 700, margin: '0 0 9px', color: 'var(--shell-text-strong)' }}>{c.title}</h3>
              <p style={{ fontSize: 13, color: 'var(--shell-text-muted)', lineHeight: 1.78, margin: c.stat ? '0 0 18px' : 0 }}>{c.desc}</p>
              {c.stat && (
                <div style={{ borderTop: '1px solid var(--lx-card-border)', paddingTop: 14 }}>
                  <div className="lx-mono" style={{ fontSize: 9.5, color: 'var(--shell-text-faint)', letterSpacing: 1.6, marginBottom: 9 }}>{c.stat.label}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                    <div className="lx-bar" style={{ flex: 1 }}>
                      <div className="lx-bar-fill" style={{ ['--bar-w' as string]: `${c.stat.pct}%`, background: 'var(--shell-green)', width: `${c.stat.pct}%` } as CSSProperties} />
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--shell-green)', flexShrink: 0 }}>{c.stat.val}</span>
                  </div>
                </div>
              )}
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [06] Roadmap, timeline
   ──────────────────────────────────────────────────────────────────────── */
function RoadmapSection() {
  const items = [
    { q: 'Q3 2026', t: 'Competitor Intelligence', d: 'Auto-crawl top competitors and surface every keyword gap and content-depth difference side by side.' },
    { q: 'Q3 2026', t: 'Search Console Overlay', d: 'Connect GSC to overlay real impressions and CTR on every gap and recommendation.' },
    { q: 'Q4 2026', t: 'SERP & Citation Tracking', d: 'Weekly position + AI citation tracking for every target keyword, with drop alerts.' },
    { q: 'Q4 2026', t: 'Content Refresh Engine', d: 'Auto-detect stale pages and regenerate briefs to recover lost rankings before they cost you.' },
    { q: 'Q1 2027', t: 'Agency Mode', d: 'Multi-client workspaces with white-label branding and consolidated pipeline status.' },
    { q: 'Q1 2027', t: 'CMS Integrations', d: 'One-click publish to WordPress, Webflow, Ghost, and Contentful straight from the roadmap.' },
  ];
  return (
    <section id="roadmap" style={{ background: 'var(--lx-bg-alt)', borderTop: '1px solid var(--lx-card-border)', position: 'relative', overflow: 'hidden' }}>
      <div className="lx-orb lx-orb-a" style={{ width: 420, height: 420, top: -180, right: -120, opacity: .55 }} />
      <div style={WRAP}>
        <Reveal>
          <SectionTag>[06] // ROADMAP</SectionTag>
          <H2>What ships next.</H2>
          <Sub>The platform is in active development across three release windows.</Sub>
        </Reveal>

        <div style={{ marginTop: 56, position: 'relative', paddingLeft: 28 }}>
          <div className="lx-pipe-line-v" style={{ position: 'absolute', left: 0, top: 8, bottom: 8 }} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 16 }}>
            {items.map((r, i) => (
              <Reveal key={r.t} delay={i * 100}>
                <div className="lx-card" onMouseMove={trackSpot} style={{ position: 'relative', height: '100%', boxSizing: 'border-box', padding: 24 }}>
                  <div className="lx-mono" style={{ fontSize: 10, color: 'var(--shell-green)', letterSpacing: 1.4, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 7 }}>
                    <span style={{ width: 7, height: 7, borderRadius: '50%', border: '1.5px solid var(--shell-green)' }} />
                    {r.q}
                  </div>
                  <h3 style={{ fontSize: 14.5, fontWeight: 700, margin: '0 0 8px', color: 'var(--shell-text-secondary)' }}>{r.t}</h3>
                  <p style={{ fontSize: 12.5, color: 'var(--shell-text-muted)', lineHeight: 1.74, margin: 0 }}>{r.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   [07] Final CTA + footer
   ──────────────────────────────────────────────────────────────────────── */
function FinalCTA({ onAuth }: { onAuth: () => void }) {
  const navigate = useNavigate();
  return (
    <section style={{ padding: '120px 28px', position: 'relative', overflow: 'hidden' }}>
      <div className="lx-orb lx-orb-a" style={{ width: 600, height: 600, top: '50%', left: '50%', transform: 'translate(-50%,-50%)', opacity: .8 }} />
      <div className="lx-gridbg" />
      <Reveal dir="scale">
        <div className="lx-border-spin" style={{ maxWidth: 860, margin: '0 auto' }}>
          <div className="lx-border-spin-inner" style={{ padding: '76px 40px', textAlign: 'center' }}>
            <div className="lx-gridbg" style={{ opacity: .7 }} />
            <div style={{ position: 'relative' }}>
              <SectionTag>[07] // INITIALIZE</SectionTag>
              <h2 style={{ fontSize: 'clamp(32px,4.6vw,58px)', fontWeight: 700, letterSpacing: '-2.2px', margin: '0 0 18px', lineHeight: 1.05, color: 'var(--shell-text-strong)' }}>
                Start getting cited<br /><span className="lx-grad-text">in AI search today.</span>
              </h2>
              <p style={{ color: 'var(--shell-text-muted)', fontSize: 16, margin: '0 auto 42px', lineHeight: 1.85, maxWidth: 520 }}>
                Drop your URL. Citability scores, zone matrix, validated gaps, measured AI-engine citations,
                and a 12-week keyword-backed roadmap, in minutes, not weeks.
              </p>
              <div style={{ display: 'flex', gap: 13, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 20 }}>
                <button className="lx-btn-primary" onClick={onAuth} style={{ padding: '17px 42px', fontSize: 16 }}>Get Started&nbsp;&nbsp;→</button>
                <button className="lx-btn-ghost" onClick={onAuth} style={{ padding: '17px 30px', fontSize: 16 }}>Sign In</button>
                <button className="lx-btn-ghost" onClick={() => navigate('/pricing')} style={{ padding: '17px 30px', fontSize: 16 }}>View Pricing</button>
              </div>
              <p className="lx-mono" style={{ fontSize: 11, color: 'var(--shell-text-faint)', margin: 0, letterSpacing: 1 }}>
                FULL ACCESS FROM DAY ONE · CANCEL ANYTIME
              </p>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

/* Social links — brand icons rendered as inline SVG (no icon dep needed here) */
const SOCIALS: { label: string; href: string; icon: ReactNode }[] = [
  {
    label: 'LinkedIn',
    href: 'https://www.linkedin.com/company/opsyra/',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
      </svg>
    ),
  },
  {
    label: 'X (Twitter)',
    href: 'https://x.com/opsyraai',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.46l8.6-9.83L0 1.15h7.6l5.24 6.93 6.06-6.93zm-1.29 19.5h2.04L6.48 3.24H4.29l13.32 17.41z" />
      </svg>
    ),
  },
  {
    label: 'Instagram',
    href: 'https://www.instagram.com/opsyra.in',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.72 3.72 0 0 1-1.38-.9 3.72 3.72 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16zm0 1.95c-3.15 0-3.52.01-4.76.07-1.15.05-1.77.24-2.19.41-.55.21-.94.47-1.35.88-.41.41-.67.8-.88 1.35-.16.42-.36 1.04-.41 2.19-.06 1.24-.07 1.61-.07 4.76s.01 3.52.07 4.76c.05 1.15.25 1.77.41 2.19.21.55.47.94.88 1.35.41.41.8.67 1.35.88.42.16 1.04.36 2.19.41 1.24.06 1.61.07 4.76.07s3.52-.01 4.76-.07c1.15-.05 1.77-.25 2.19-.41.55-.21.94-.47 1.35-.88.41-.41.67-.8.88-1.35.16-.42.36-1.04.41-2.19.06-1.24.07-1.61.07-4.76s-.01-3.52-.07-4.76c-.05-1.15-.25-1.77-.41-2.19a3.63 3.63 0 0 0-.88-1.35 3.63 3.63 0 0 0-1.35-.88c-.42-.16-1.04-.36-2.19-.41-1.24-.06-1.61-.07-4.76-.07zm0 3.32a4.57 4.57 0 1 1 0 9.14 4.57 4.57 0 0 1 0-9.14zm0 7.54a2.97 2.97 0 1 0 0-5.94 2.97 2.97 0 0 0 0 5.94zm5.82-7.74a1.07 1.07 0 1 1-2.14 0 1.07 1.07 0 0 1 2.14 0z" />
      </svg>
    ),
  },
  {
    label: 'Facebook',
    href: 'https://www.facebook.com/profile.php?id=61591154635569',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07c0 6.03 4.39 11.03 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.69.24 2.69.24v2.97h-1.52c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z" />
      </svg>
    ),
  },
];

function SocialLinks() {
  return (
    <div className="lx-social-row">
      {SOCIALS.map(s => (
        <a key={s.label} className="lx-social" href={s.href} target="_blank" rel="noopener noreferrer" title={s.label} aria-label={s.label}>
          {s.icon}
        </a>
      ))}
    </div>
  );
}

function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--lx-card-border)', padding: '52px 28px 34px', background: 'var(--lx-bg-alt)' }}>
      <div style={{ maxWidth: 1180, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 44, marginBottom: 44 }}>
          <div style={{ maxWidth: 280 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14, cursor: 'pointer' }} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
              <Logo size={26} />
              <BrandWordmark size={14} />
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--shell-text-muted)', margin: 0, lineHeight: 1.8 }}>
              OPSYRA, the Optimization Platform for Search Yield, Ranking &amp; Answers. AI-driven SEO intelligence
              for the answer-engine era, built for founders, agencies, and content teams serious about AI search.
            </p>
            <SocialLinks />
          </div>

          {/* Columns mirror the shared PageFooter so the homepage exposes the
              same destinations. Every entry is a real <a href>, these used to
              be <div onClick>, which meant the most-linked page on the site
              passed no crawlable links to anything. */}
          <div style={{ display: 'flex', gap: 64, flexWrap: 'wrap' }}>
            <div>
              <div className="lx-mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--shell-text-faint)', letterSpacing: 2, marginBottom: 16 }}>PRODUCT</div>
              {[
                { label: 'AEO Platform',          path: '/answer-engine-optimization-tool' },
                { label: 'AI Visibility Tracker', path: '/ai-visibility-tracker' },
                { label: 'Pricing',               path: '/pricing' },
              ].map(l => (
                <Link key={l.label} className="lx-foot-link" to={l.path}>{l.label}</Link>
              ))}
            </div>
            <div>
              <div className="lx-mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--shell-text-faint)', letterSpacing: 2, marginBottom: 16 }}>RESOURCES</div>
              {[
                { label: 'Blog',                  path: '/blog' },
                { label: 'Best AEO Tools',        path: '/blog/best-aeo-tools' },
                { label: 'Profound Alternatives', path: '/profound-alternatives' },
                { label: 'OPSYRA vs Profound',    path: '/opsyra-vs-profound' },
                { label: 'AEO Tools in India',   path: '/blog/aeo-tools-india' },
                { label: 'What is AEO?',          path: '/blog/what-is-answer-engine-optimization' },
              ].map(l => (
                <Link key={l.label} className="lx-foot-link" to={l.path}>{l.label}</Link>
              ))}
            </div>
            <div>
              <div className="lx-mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--shell-text-faint)', letterSpacing: 2, marginBottom: 16 }}>COMPANY</div>
              <Link className="lx-foot-link" to="/about">About</Link>
              <Link className="lx-foot-link" to="/contact">Contact</Link>
              <a className="lx-foot-link" href="mailto:support@opsyra.in">support@opsyra.in</a>
            </div>
            <div>
              <div className="lx-mono" style={{ fontSize: 10, fontWeight: 700, color: 'var(--shell-text-faint)', letterSpacing: 2, marginBottom: 16 }}>LEGAL</div>
              {[
                { label: 'Terms & Conditions',      path: '/terms' },
                { label: 'Privacy Policy',          path: '/privacy' },
                { label: 'Cancellation & Refund',   path: '/refund-policy' },
              ].map(l => (
                <Link key={l.label} className="lx-foot-link" to={l.path}>{l.label}</Link>
              ))}
            </div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--lx-card-border)', paddingTop: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <p style={{ fontSize: 11.5, color: 'var(--shell-text-faint)', margin: 0 }}>© 2026 OPSYRA. All rights reserved.</p>
          <p className="lx-mono" style={{ fontSize: 10.5, color: 'var(--shell-text-faint)', margin: 0, letterSpacing: 1.2 }}>BUILT FOR THE AI SEARCH ERA</p>
        </div>
      </div>
    </footer>
  );
}

/* ────────────────────────────────────────────────────────────────────────
   Page
   ──────────────────────────────────────────────────────────────────────── */
export default function LandingPage() {
  const navigate = useNavigate();
  const goAuth = () => navigate('/auth');

  return (
    <>
      <style>{CSS}</style>
      <Seo />
      <div className="lx-root">
        <ScrollChrome onAuth={goAuth} />
        <Hero onAuth={goAuth} />
        <Marquee />
        <Stats />
        <ShiftSection />
        <PipelineSection />
        <ScoringSection />
        <ZoneMatrixSection />
        <CapabilitiesSection />
        <RoadmapSection />
        <FinalCTA onAuth={goAuth} />
        <Footer />
      </div>
    </>
  );
}
