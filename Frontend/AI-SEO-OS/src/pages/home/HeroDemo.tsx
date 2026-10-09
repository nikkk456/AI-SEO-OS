/**
 * HeroDemo: the homepage's "ask the AI" illustration.
 *
 * It tells the product's story without jargon: a customer asks an AI assistant
 * a buying question, the answer names three other businesses, then (with
 * OPSYRA) yours appears at the top as the cited source, and the count of
 * questions that mention you goes up. Typing a domain into the hero form puts
 * the visitor's own name into the answer.
 *
 * Deliberately plain: black, white and the brand green, hairline borders, no
 * gradients. The prerender and first paint show the finished "with OPSYRA"
 * state and the loop only moves on from there after mount, so React replacing
 * the static markup never causes a visible jump. It pauses while off screen and
 * holds still under prefers-reduced-motion.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Check, X } from 'lucide-react';

type Phase = 'thinking' | 'without' | 'with';
interface Rival { name: string; why: string; source: string }
interface Scene { engine: string; question: string; intro: string; youWhy: string; rivals: [Rival, Rival, Rival] }

const SCENES: Scene[] = [
  {
    engine: 'ChatGPT',
    question: 'Which CRM is best for a small sales team in India?',
    intro: 'Here are the options small teams rate highest:',
    youWhy: 'Clear pricing in rupees and quick setup',
    rivals: [
      { name: 'Competitor A', why: 'Popular, but the price climbs fast', source: 'g2.com' },
      { name: 'Competitor B', why: 'Good value for very small teams', source: 'reddit.com' },
      { name: 'Competitor C', why: 'Well reviewed for support', source: 'capterra.com' },
    ],
  },
  {
    engine: 'Gemini',
    question: 'Best skincare brand for oily skin under ₹1,000?',
    intro: 'Based on reviews and expert advice:',
    youWhy: 'Ingredients explained clearly on its own site',
    rivals: [
      { name: 'Competitor A', why: 'Lightweight and easy to find', source: 'nykaa.com' },
      { name: 'Competitor B', why: 'Recommended in many threads', source: 'reddit.com' },
      { name: 'Competitor C', why: 'A budget pick with good results', source: 'youtube.com' },
    ],
  },
  {
    engine: 'Perplexity',
    question: 'Top digital marketing agencies in Bengaluru?',
    intro: 'The agencies mentioned most often:',
    youWhy: 'Published case studies with real numbers',
    rivals: [
      { name: 'Competitor A', why: 'Large team, mostly big brands', source: 'clutch.co' },
      { name: 'Competitor B', why: 'Known for performance ads', source: 'linkedin.com' },
      { name: 'Competitor C', why: 'Liked by early-stage startups', source: 'justdial.com' },
    ],
  },
];

/** "Questions that mention you", out of 18, before and after. */
const COUNTS = {
  without: { ChatGPT: 1, Gemini: 0, Perplexity: 1, total: 2 },
  with: { ChatGPT: 7, Gemini: 5, Perplexity: 6, total: 11 },
} as const;

/** How long each phase holds before the loop moves on (ms). */
const HOLD: Record<Phase, number> = { thinking: 1000, without: 3000, with: 5000 };

/** Turn whatever was typed into the hero box into a display name and domain. */
function brandFrom(raw: string) {
  const host = raw.trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#\s]/)[0]
    .replace(/[^a-z0-9.-]/g, '');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return { name: 'YourBrand', domain: 'yourbrand.com' };
  const name = host.split('.')[0].split('-').filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return { name: name.slice(0, 22) || 'YourBrand', domain: host.slice(0, 32) };
}

/** Row slot for each answer line in each phase; null means off stage. */
function slotOf(key: 'you' | 0 | 1 | 2, phase: Phase): number | null {
  if (phase === 'thinking') return null;
  if (phase === 'without') return key === 'you' ? null : key;
  if (key === 'you') return 0;
  return key === 2 ? null : key + 1;
}

const CSS = `
  .dm { max-width: 880px; margin: 0 auto; text-align: left; }
  .dm-switch {
    display: flex; gap: 4px; width: fit-content; margin: 0 auto 16px; padding: 4px;
    border-radius: 12px; background: var(--card); border: 1px solid var(--line);
  }
  .dm-switch button {
    height: 34px; padding: 0 16px; border: 0; border-radius: 8px; background: transparent; cursor: pointer;
    font: inherit; font-size: 14px; font-weight: 600; color: var(--ink-3); transition: background .2s, color .2s;
  }
  .dm-switch button:hover { color: var(--ink); }
  .dm-switch button.is-on { background: var(--ink); color: #fff; }

  .dm-card {
    margin: 0; overflow: hidden; border-radius: 18px; background: var(--card); border: 1px solid var(--line);
    box-shadow: 0 1px 2px rgba(13,15,14,.04), 0 30px 60px -40px rgba(13,15,14,.25);
  }
  .dm-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 56px; padding: 0 20px; border-bottom: 1px solid var(--line); }
  .dm-tabs { display: flex; gap: 24px; height: 100%; }
  .dm-tab {
    height: 100%; padding: 0; border: 0; background: none; cursor: pointer;
    font: inherit; font-size: 14.5px; font-weight: 500; color: var(--ink-3);
    box-shadow: inset 0 -2px 0 transparent; transition: color .2s, box-shadow .2s;
  }
  .dm-tab:hover { color: var(--ink); }
  .dm-tab.is-on { color: var(--ink); font-weight: 600; box-shadow: inset 0 -2px 0 var(--ink); }
  .dm-state { display: inline-flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 600; color: var(--ink-3); white-space: nowrap; }
  .dm-state.is-with { color: var(--green); }
  .dm-ic { width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .dm-state.is-with .dm-ic { background: var(--green); color: #fff; }
  .dm-state.is-without .dm-ic { border: 1.5px solid var(--ink-4); color: var(--ink-3); }
  .dm-pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-4); animation: dm-pulse 1s ease-in-out infinite; }
  @keyframes dm-pulse { 50% { opacity: .25; } }

  .dm-body { padding: 22px 20px 20px; }
  .dm-q-row { display: flex; justify-content: flex-end; min-height: 44px; margin-bottom: 14px; }
  .dm-q { max-width: 80%; padding: 11px 15px; border-radius: 14px 14px 4px 14px; background: var(--soft); font-size: 15px; font-weight: 500; line-height: 1.4; color: var(--ink); }
  .dm-q.is-enter { animation: dm-in .4s ease both; }
  @keyframes dm-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  .dm-intro { margin: 0 0 12px; font-size: 14.5px; color: var(--ink-2); transition: opacity .25s; }
  .dm-intro.is-dim { opacity: 0; }

  /* Clipped, so rows sliding in or out never paint over the stats row. */
  .dm-rows { position: relative; height: 178px; overflow: hidden; }
  .dm-row {
    position: absolute; left: 0; right: 0; top: 0; height: 54px;
    display: flex; align-items: center; gap: 12px; padding: 0 14px;
    border-radius: 12px; border: 1px solid var(--line); background: var(--card);
    transform: translateY(calc(var(--y) * 62px)); opacity: var(--o);
    transition: transform .6s cubic-bezier(.2,.8,.2,1) var(--d), opacity .4s ease var(--d), border-color .4s, background .4s;
  }
  .dm-row.is-you { border-color: var(--green-line); background: var(--green-tint); }
  .dm-rank {
    width: 24px; height: 24px; border-radius: 6px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;
    font-size: 12.5px; font-weight: 700; color: var(--ink-3); background: var(--soft);
  }
  .dm-row.is-you .dm-rank { background: var(--green); color: #fff; }
  .dm-txt { flex: 1; min-width: 0; }
  .dm-name { display: block; font-size: 14.5px; font-weight: 600; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dm-why { display: block; font-size: 13px; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dm-src {
    display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; max-width: 40%;
    padding: 3px 9px; border-radius: 6px; border: 1px solid var(--line); background: var(--card);
    font-size: 12.5px; font-weight: 500; color: var(--ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .dm-row.is-you .dm-src { color: var(--green); border-color: var(--green-line); }

  .dm-foot { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(0, 1.5fr); border-top: 1px solid var(--line); }
  .dm-cell { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 20px; border-left: 1px solid var(--line); font-size: 13.5px; color: var(--ink-3); }
  .dm-cell:first-child { border-left: 0; }
  .dm-cell b { font-size: 15px; font-weight: 700; color: var(--ink); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .dm-cell b.is-anim { animation: dm-in .35s ease both; }
  .dm-foot.is-with .dm-cell.is-total b { color: var(--green); }

  @media (max-width: 720px) {
    .dm-foot { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .dm-cell { flex-direction: column; align-items: flex-start; gap: 2px; padding: 12px 14px; }
    .dm-cell.is-total { grid-column: 1 / -1; flex-direction: row; align-items: center; border-left: 0; border-top: 1px solid var(--line); }
  }
  @media (max-width: 560px) {
    .dm-state { display: none; }
    .dm-head { padding: 0 14px; }
    .dm-tabs { gap: 16px; }
    .dm-tab { font-size: 14px; }
    .dm-body { padding: 18px 14px 14px; }
    .dm-q { max-width: 92%; font-size: 14.5px; }
    .dm-src { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .dm-row, .dm-intro, .dm-switch button, .dm-tab { transition: none !important; }
    .dm-q.is-enter, .dm-cell b.is-anim, .dm-pulse { animation: none !important; }
  }
`;

export function HeroDemo({ brandInput }: { brandInput: string }) {
  const brand = useMemo(() => brandFrom(brandInput), [brandInput]);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [scene, setScene] = useState(0);
  // Rows keep the previous scene's text while they fade out, then switch.
  const [answerScene, setAnswerScene] = useState(0);
  const [phase, setPhase] = useState<Phase>('with');
  const [cycled, setCycled] = useState(false);
  const [onScreen, setOnScreen] = useState(true);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!onScreen) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setTimeout(() => {
      if (phase === 'thinking') { setAnswerScene(scene); setPhase('without'); }
      else if (phase === 'without') setPhase('with');
      else { setScene(s => (s + 1) % SCENES.length); setPhase('thinking'); setCycled(true); }
    }, HOLD[phase]);
    return () => window.clearTimeout(t);
  }, [phase, scene, onScreen]);

  const pickEngine = (i: number) => {
    if (i === scene && phase !== 'thinking') return;
    setScene(i); setPhase('thinking'); setCycled(true);
  };
  const pickMode = (mode: 'without' | 'with') => {
    setAnswerScene(scene); setPhase(mode); setCycled(true);
  };

  const s = SCENES[scene];
  const a = SCENES[answerScene];
  const counts = phase === 'with' ? COUNTS.with : COUNTS.without;
  const rows: { key: 'you' | 0 | 1 | 2; name: string; why: string; source: string }[] = [
    { key: 'you', name: brand.name, why: a.youWhy, source: brand.domain },
    ...a.rivals.map((r, i) => ({ key: i as 0 | 1 | 2, ...r })),
  ];

  return (
    <div className="dm" ref={rootRef}>
      <style>{CSS}</style>

      <div className="dm-switch" role="group" aria-label="Compare the answer">
        <button type="button" className={phase !== 'with' ? 'is-on' : ''} aria-pressed={phase !== 'with'} onClick={() => pickMode('without')}>
          Without OPSYRA
        </button>
        <button type="button" className={phase === 'with' ? 'is-on' : ''} aria-pressed={phase === 'with'} onClick={() => pickMode('with')}>
          With OPSYRA
        </button>
      </div>

      <figure className="dm-card">
        <figcaption className="hp-sr">
          Example: a customer asks an AI assistant a buying question. Without OPSYRA the answer
          recommends three other businesses. With OPSYRA your business is recommended first.
        </figcaption>

        <div className="dm-head">
          <div className="dm-tabs" role="group" aria-label="AI assistant">
            {SCENES.map((sc, i) => (
              <button key={sc.engine} type="button" className={`dm-tab${i === scene ? ' is-on' : ''}`} aria-pressed={i === scene} onClick={() => pickEngine(i)}>
                {sc.engine}
              </button>
            ))}
          </div>
          <span className={`dm-state is-${phase}`} aria-live="polite">
            {phase === 'thinking' && <><span className="dm-pulse" aria-hidden="true" />Asking {s.engine}…</>}
            {phase === 'without' && <><span className="dm-ic"><X size={11} strokeWidth={3} /></span>{brand.domain} is not mentioned</>}
            {phase === 'with' && <><span className="dm-ic"><Check size={11} strokeWidth={3.2} /></span>{brand.domain} is recommended first</>}
          </span>
        </div>

        <div className="dm-body">
          <div className="dm-q-row">
            <div key={scene} className={`dm-q${cycled ? ' is-enter' : ''}`}>{s.question}</div>
          </div>
          <p className={`dm-intro${phase === 'thinking' ? ' is-dim' : ''}`}>{a.intro}</p>
          <div className="dm-rows">
            {rows.map(r => {
              const slot = slotOf(r.key, phase);
              const isYou = r.key === 'you';
              const y = slot ?? (isYou ? -0.5 : 3);
              const delay = phase === 'with' ? (isYou ? 140 : 0) : phase === 'without' && !isYou ? (r.key as number) * 100 : 0;
              return (
                <div
                  key={String(r.key)}
                  className={`dm-row${isYou ? ' is-you' : ''}`}
                  aria-hidden={slot === null}
                  style={{ ['--y' as string]: y, ['--o' as string]: slot === null ? 0 : 1, ['--d' as string]: `${delay}ms` } as CSSProperties}
                >
                  <span className="dm-rank">{slot === null ? '' : slot + 1}</span>
                  <span className="dm-txt">
                    <span className="dm-name">{r.name}</span>
                    <span className="dm-why">{r.why}</span>
                  </span>
                  <span className="dm-src">{isYou && <Check size={12} strokeWidth={3} />}{r.source}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className={`dm-foot${phase === 'with' ? ' is-with' : ''}`}>
          {(['ChatGPT', 'Gemini', 'Perplexity'] as const).map(e => (
            <div key={e} className="dm-cell">
              <span>{e}</span>
              <b key={`${e}-${counts[e]}`} className={cycled ? 'is-anim' : undefined}>{counts[e]} of 18</b>
            </div>
          ))}
          <div className="dm-cell is-total">
            <span>Questions that mention you</span>
            <b key={`t-${counts.total}`} className={cycled ? 'is-anim' : undefined}>{counts.total} of 18</b>
          </div>
        </div>
      </figure>
    </div>
  );
}
