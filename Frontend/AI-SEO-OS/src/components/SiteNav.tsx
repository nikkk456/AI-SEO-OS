/**
 * SiteNav: the public site's navigation bar.
 *
 * Light and minimal: one ink colour, one accent green, no gradients. Built for
 * the redesigned homepage and self-contained (own stylesheet and tokens, scoped
 * to .sn rather than the global theme), so other public pages can adopt it.
 *
 * Every destination is a real <a href>: the dropdowns and the mobile sheet are
 * always in the markup and only hidden with CSS, so the prerendered HTML hands
 * crawlers the full link graph even though people only see it on demand.
 *
 * Open/closed state is keyed to the pathname it was opened on, so a route
 * change closes everything without an effect resetting state after the fact.
 */
import { useEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight, BookOpen, ChevronDown, Eye, Gift, IndianRupee, Lightbulb, ListChecks,
  Menu, Newspaper, Scale, Search, Sparkles, Star, Workflow, X, type LucideIcon,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { BrandWordmark } from './BrandWordmark';
import { SITE_FONTS_IMPORT, FONT_SANS } from './siteFonts';

interface MenuLink { label: string; desc: string; to: string; icon: LucideIcon }
interface MenuGroup {
  id: 'product' | 'compare' | 'learn';
  label: string;
  links: MenuLink[];
  footer: { text: string; cta: string; to: string };
}

const GROUPS: MenuGroup[] = [
  {
    id: 'product',
    label: 'Product',
    links: [
      { label: 'AI Visibility Tracker', desc: 'See if ChatGPT, Gemini and Perplexity mention you', to: '/ai-visibility-tracker', icon: Eye },
      { label: 'AEO Platform', desc: 'Fix every page so AI can quote it', to: '/answer-engine-optimization-tool', icon: Sparkles },
      { label: 'How it works', desc: 'Three steps, nothing to install', to: '/#how-it-works', icon: Workflow },
      { label: 'Free audit', desc: 'Check your website at no cost', to: '/auth?plan=free', icon: Gift },
    ],
    footer: { text: 'New here? See what AI says about you first.', cta: 'Start free', to: '/auth?plan=free' },
  },
  {
    id: 'compare',
    label: 'Compare',
    links: [
      { label: 'OPSYRA vs Profound', desc: 'Where each one wins, side by side', to: '/opsyra-vs-profound', icon: Scale },
      { label: 'Profound alternatives', desc: 'Six options, sorted by why people switch', to: '/profound-alternatives', icon: ListChecks },
      { label: 'Best AEO tools in 2026', desc: 'An honest roundup of the category', to: '/blog/best-aeo-tools', icon: Star },
      { label: 'Best AEO tools in India', desc: 'Compared on what they do and how they bill', to: '/blog/aeo-tools-india', icon: IndianRupee },
    ],
    footer: { text: 'Plans in rupees, from ₹1,499 a month.', cta: 'See pricing', to: '/pricing' },
  },
  {
    id: 'learn',
    label: 'Learn',
    links: [
      { label: 'Blog', desc: 'Plain-English guides to AI search', to: '/blog', icon: Newspaper },
      { label: 'What is AEO?', desc: 'The basics, explained simply', to: '/blog/what-is-answer-engine-optimization', icon: Lightbulb },
      { label: 'AEO vs SEO', desc: 'What changes and what stays the same', to: '/blog/aeo-vs-seo', icon: BookOpen },
      { label: 'Free AI visibility check', desc: 'Three ways to check, at no cost', to: '/blog/free-ai-visibility-checker', icon: Search },
    ],
    footer: { text: 'Written by the people who build OPSYRA.', cta: 'All articles', to: '/blog' },
  },
];

const CSS = `
  ${SITE_FONTS_IMPORT}

  .sn {
    --ink: #0d0f0e; --ink-2: #3f4542; --ink-3: #6b716e; --line: #e4e5e1; --soft: #f1f2ef; --green: #15803d;
    --brand-wordmark-main: #103a28;
    position: sticky; top: 0; z-index: 1010; font-family: ${FONT_SANS};
  }
  .sn .brand-logo { filter: none !important; }
  .sn-bar {
    background: rgba(247,247,245,.86); border-bottom: 1px solid transparent;
    -webkit-backdrop-filter: saturate(180%) blur(14px); backdrop-filter: saturate(180%) blur(14px);
    transition: border-color .25s ease, background .25s ease;
  }
  .sn-bar.is-scrolled, .sn.is-sheet .sn-bar { border-bottom-color: var(--line); background: rgba(247,247,245,.94); }
  .sn-in { max-width: 1200px; height: 68px; margin: 0 auto; padding: 0 24px; display: flex; align-items: center; gap: 12px; }
  .sn-brand { display: flex; align-items: center; gap: 10px; flex-shrink: 0; text-decoration: none; }

  .sn-links { display: flex; align-items: center; gap: 2px; margin: 0 auto; }
  .sn-item { position: relative; }
  .sn-link, .sn-trigger {
    display: inline-flex; align-items: center; gap: 4px; height: 36px; padding: 0 12px;
    border: 0; border-radius: 8px; background: none; cursor: pointer; white-space: nowrap;
    font-family: inherit; font-size: 15px; font-weight: 500; color: var(--ink-2); text-decoration: none;
    transition: color .15s, background .15s;
  }
  .sn-link:hover, .sn-trigger:hover, .sn-item.is-open .sn-trigger { color: var(--ink); background: var(--soft); }
  .sn-link.is-active, .sn-trigger.is-active { color: var(--ink); font-weight: 600; }
  .sn-trigger svg { color: var(--ink-3); transition: transform .2s ease; }
  .sn-item.is-open .sn-trigger svg { transform: rotate(180deg); }

  .sn-panel {
    position: absolute; top: calc(100% + 10px); left: 50%; width: 540px; padding: 8px;
    background: #fff; border: 1px solid var(--line); border-radius: 16px;
    box-shadow: 0 24px 56px rgba(13,15,14,.1), 0 2px 6px rgba(13,15,14,.04);
    opacity: 0; visibility: hidden; transform: translate(-50%, 6px);
    transition: opacity .15s ease, transform .2s ease, visibility 0s linear .2s;
  }
  .sn-panel::before { content: ''; position: absolute; left: 0; right: 0; top: -12px; height: 12px; }
  .sn-item.is-open .sn-panel { opacity: 1; visibility: visible; transform: translate(-50%, 0); transition: opacity .15s ease, transform .2s ease, visibility 0s; }
  .sn-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; }
  .sn-mitem { display: flex; align-items: flex-start; gap: 12px; padding: 12px; border-radius: 12px; text-decoration: none; transition: background .15s; }
  .sn-mitem:hover, .sn-mitem:focus-visible { background: var(--soft); outline: none; }
  .sn-micon {
    width: 34px; height: 34px; border-radius: 9px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;
    background: var(--soft); color: var(--ink); border: 1px solid var(--line);
  }
  .sn-mitem:hover .sn-micon { background: #fff; color: var(--green); }
  .sn-mtitle { display: block; font-size: 14px; font-weight: 600; color: var(--ink); margin-bottom: 2px; }
  .sn-mdesc { display: block; font-size: 13px; line-height: 1.45; color: var(--ink-3); }
  .sn-pfoot {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    margin-top: 6px; padding: 12px 14px; border-radius: 11px; background: var(--soft);
    font-size: 13px; color: var(--ink-2);
  }
  .sn-pfoot a { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; font-weight: 600; color: var(--ink); text-decoration: none; }
  .sn-pfoot a:hover { color: var(--green); }

  .sn-actions { display: flex; align-items: center; gap: 6px; }
  .sn-login {
    display: inline-flex; align-items: center; height: 38px; padding: 0 12px; border-radius: 8px;
    font-size: 15px; font-weight: 500; color: var(--ink-2); text-decoration: none; transition: color .15s, background .15s;
  }
  .sn-login:hover { color: var(--ink); background: var(--soft); }
  .sn-cta {
    display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 16px; border-radius: 10px;
    background: var(--ink); color: #fff; font-size: 14.5px; font-weight: 600; text-decoration: none; white-space: nowrap;
    transition: background .15s, transform .15s;
  }
  .sn-cta:hover { background: #262a28; }
  .sn-cta svg { transition: transform .15s; }
  .sn-cta:hover svg { transform: translateX(2px); }
  .sn-burger {
    display: none; width: 40px; height: 40px; border-radius: 10px; cursor: pointer; flex-shrink: 0;
    align-items: center; justify-content: center; background: #fff; border: 1px solid var(--line); color: var(--ink);
  }

  .sn-sheet {
    position: fixed; inset: 68px 0 0 0; z-index: 1005; overflow-y: auto; padding: 8px 20px 36px;
    background: #f7f7f5; font-family: ${FONT_SANS};
    opacity: 0; visibility: hidden; transition: opacity .18s ease, visibility 0s linear .18s;
  }
  .sn-sheet.is-open { opacity: 1; visibility: visible; transition: opacity .18s ease, visibility 0s; }
  .sn-sheet-in { max-width: 560px; margin: 0 auto; }
  .sn-sheet-label { margin: 22px 4px 6px; font-size: 12px; font-weight: 600; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); }
  .sn-sheet .sn-mitem { padding: 10px 6px; }
  .sn-sheet-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .sn-chip { padding: 10px 16px; border-radius: 10px; border: 1px solid var(--line); background: #fff; font-size: 15px; font-weight: 600; color: var(--ink); text-decoration: none; }
  .sn-sheet-cta { display: flex; flex-direction: column; gap: 10px; margin-top: 28px; }
  .sn-sheet-cta .sn-cta { height: 50px; justify-content: center; font-size: 16px; }
  .sn-sheet-cta .sn-login { height: 48px; justify-content: center; border: 1px solid var(--line); background: #fff; border-radius: 10px; }

  .sn a:focus-visible, .sn button:focus-visible { outline: 2px solid var(--green); outline-offset: 2px; }

  @media (max-width: 1040px) {
    .sn-links, .sn-login-desk { display: none; }
    .sn-burger { display: inline-flex; }
    .sn-actions { margin-left: auto; }
  }
  @media (max-width: 420px) {
    .sn-in { padding: 0 16px; }
    .sn-cta-desk { padding: 0 13px; font-size: 14px; }
    .sn-cta-desk svg { display: none; }
  }
  @media (max-width: 340px) { .sn-cta-desk { display: none; } }
  @media (prefers-reduced-motion: reduce) { .sn-panel, .sn-sheet, .sn-cta svg { transition: none !important; } }
`;

/** Hash links stay plain anchors: the router does not scroll to a fragment. */
function NavHref({ to, className, onClick, children }: {
  to: string; className?: string; onClick?: () => void; children: ReactNode;
}) {
  if (to.includes('#')) return <a href={to} className={className} onClick={onClick}>{children}</a>;
  return <Link to={to} className={className} onClick={onClick}>{children}</Link>;
}

function MenuItem({ link, onPick }: { link: MenuLink; onPick: () => void }) {
  const Icon = link.icon;
  return (
    <NavHref to={link.to} className="sn-mitem" onClick={onPick}>
      <span className="sn-micon"><Icon size={16} strokeWidth={2} /></span>
      <span>
        <span className="sn-mtitle">{link.label}</span>
        <span className="sn-mdesc">{link.desc}</span>
      </span>
    </NavHref>
  );
}

export function SiteNav() {
  const { pathname } = useLocation();
  const navRef = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const [scrolled, setScrolled] = useState(false);
  // Remember WHERE a menu was opened; navigating away makes it read as closed.
  const [menu, setMenu] = useState<{ id: MenuGroup['id']; path: string } | null>(null);
  const [sheetPath, setSheetPath] = useState<string | null>(null);
  const openId = menu && menu.path === pathname ? menu.id : null;
  const sheetOpen = sheetPath === pathname;

  const openMenu = (id: MenuGroup['id']) => {
    window.clearTimeout(closeTimer.current);
    setMenu({ id, path: pathname });
  };
  const closeMenuSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setMenu(null), 140);
  };
  const closeAll = () => {
    window.clearTimeout(closeTimer.current);
    setMenu(null);
    setSheetPath(null);
  };
  const toggleMenu = (id: MenuGroup['id']) => (openId === id ? setMenu(null) : openMenu(id));

  // A hairline appears under the bar once the page has moved.
  useEffect(() => {
    let raf = 0;
    const measure = () => { raf = 0; setScrolled(window.scrollY > 4); };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(measure); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', onScroll); };
  }, []);

  // Escape closes everything; a press outside the bar closes a dropdown.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenu(null); setSheetPath(null); }
    };
    const onDown = (e: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      window.clearTimeout(closeTimer.current);
    };
  }, []);

  // The page must not scroll underneath the open mobile sheet.
  useEffect(() => {
    if (!sheetOpen) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = prev; };
  }, [sheetOpen]);

  const onItemBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMenu(null);
  };
  const groupActive = (g: MenuGroup) =>
    g.links.some(l => !l.to.includes('#') && !l.to.startsWith('/auth') && l.to === pathname);
  const toTop = () => {
    closeAll();
    if (pathname === '/') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const dropProps = { openId, onOpen: openMenu, onLeave: closeMenuSoon, onToggle: toggleMenu, onBlur: onItemBlur, onPick: closeAll };

  return (
    <header className={`sn${sheetOpen ? ' is-sheet' : ''}`}>
      <style>{CSS}</style>
      <nav ref={navRef} aria-label="Main" className={`sn-bar${scrolled ? ' is-scrolled' : ''}`}>
        <div className="sn-in">
          <Link to="/" aria-label="OPSYRA home" className="sn-brand" onClick={toTop}>
            <BrandLogo size={28} />
            <BrandWordmark size={16} />
          </Link>

          <div className="sn-links">
            <DropGroup group={GROUPS[0]} active={groupActive(GROUPS[0])} {...dropProps} />
            <DropGroup group={GROUPS[1]} active={groupActive(GROUPS[1])} {...dropProps} />
            <Link to="/pricing" className={`sn-link${pathname === '/pricing' ? ' is-active' : ''}`}>Pricing</Link>
            <DropGroup group={GROUPS[2]} active={groupActive(GROUPS[2])} {...dropProps} />
            <Link to="/about" className={`sn-link${pathname === '/about' ? ' is-active' : ''}`}>About</Link>
          </div>

          <div className="sn-actions">
            <Link to="/auth" className="sn-login sn-login-desk">Log in</Link>
            <Link to="/auth?plan=free" className="sn-cta sn-cta-desk" onClick={closeAll}>
              Start free <ArrowRight size={15} strokeWidth={2.2} />
            </Link>
            <button
              type="button"
              className="sn-burger"
              aria-label={sheetOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={sheetOpen}
              aria-controls="sn-sheet"
              onClick={() => setSheetPath(sheetOpen ? null : pathname)}
            >
              {sheetOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </nav>

      <div id="sn-sheet" className={`sn-sheet${sheetOpen ? ' is-open' : ''}`} inert={!sheetOpen}>
        <div className="sn-sheet-in">
          {GROUPS.map(g => (
            <div key={g.id}>
              <div className="sn-sheet-label">{g.label}</div>
              {g.links.map(l => <MenuItem key={l.to} link={l} onPick={closeAll} />)}
            </div>
          ))}
          <div className="sn-sheet-label">Company</div>
          <div className="sn-sheet-row">
            <Link to="/pricing" className="sn-chip" onClick={closeAll}>Pricing</Link>
            <Link to="/about" className="sn-chip" onClick={closeAll}>About</Link>
            <Link to="/contact" className="sn-chip" onClick={closeAll}>Contact</Link>
          </div>
          <div className="sn-sheet-cta">
            <Link to="/auth?plan=free" className="sn-cta" onClick={closeAll}>
              Check my website free <ArrowRight size={17} strokeWidth={2.2} />
            </Link>
            <Link to="/auth" className="sn-login" onClick={closeAll}>Log in</Link>
          </div>
        </div>
      </div>
    </header>
  );
}

function DropGroup({ group, openId, active, onOpen, onLeave, onToggle, onBlur, onPick }: {
  group: MenuGroup;
  openId: MenuGroup['id'] | null;
  active: boolean;
  onOpen: (id: MenuGroup['id']) => void;
  onLeave: () => void;
  onToggle: (id: MenuGroup['id']) => void;
  onBlur: (e: FocusEvent<HTMLDivElement>) => void;
  onPick: () => void;
}) {
  const open = openId === group.id;
  const panelId = `sn-panel-${group.id}`;
  const lastPointer = useRef('');
  // Hover-to-open is for a real mouse only: a tap fires an emulated enter AND a
  // click, which would open the menu and immediately toggle it shut. A mouse
  // click on a menu that hover already opened keeps it open; keyboard (detail
  // 0) and touch clicks toggle.
  const onTriggerClick = (detail: number) => {
    if (detail !== 0 && lastPointer.current === 'mouse' && open) return;
    onToggle(group.id);
  };
  return (
    <div
      className={`sn-item${open ? ' is-open' : ''}`}
      onPointerEnter={e => { if (e.pointerType === 'mouse') onOpen(group.id); }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') onLeave(); }}
      onBlur={onBlur}
    >
      <button
        type="button"
        className={`sn-trigger${active ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-controls={panelId}
        onPointerDown={e => { lastPointer.current = e.pointerType; }}
        onClick={e => onTriggerClick(e.detail)}
      >
        {group.label} <ChevronDown size={14} strokeWidth={2.2} />
      </button>
      <div id={panelId} className="sn-panel">
        <div className="sn-grid">
          {group.links.map(l => <MenuItem key={l.to} link={l} onPick={onPick} />)}
        </div>
        <div className="sn-pfoot">
          <span>{group.footer.text}</span>
          <Link to={group.footer.to} onClick={onPick}>
            {group.footer.cta} <ArrowRight size={14} strokeWidth={2.2} />
          </Link>
        </div>
      </div>
    </div>
  );
}
