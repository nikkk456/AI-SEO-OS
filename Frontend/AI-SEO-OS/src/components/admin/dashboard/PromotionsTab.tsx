/**
 * PromotionsTab — admin CRUD for coupon codes + the promotional FOMO banner.
 *
 * Folded in from the old standalone AdminPromotionsPage and re-themed against the
 * shared surface/accent tokens so it renders in dark + light. Coupons map a typed
 * code to a Razorpay Offer (the offer is what actually discounts the sub); the
 * banner drives the site-wide FOMO strip + countdown.
 */
import { useState, useEffect } from 'react';
import { Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { LogoLoader } from '../../LogoLoader';
import {
  listCoupons, createCoupon, updateCoupon, deleteCoupon,
  listPromoBanners, createPromoBanner, updatePromoBanner, deletePromoBanner,
  type Coupon, type CouponInput, type PromoBanner, type PromoBannerInput,
} from '../../../lib/adminApi';

const TIERS = ['audit', 'starter', 'pro', 'agency'];

// ── datetime-local <-> ISO helpers ──────────────────────────────────────────
function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

// ── shared themed styles ─────────────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '9px 11px', fontSize: 13, boxSizing: 'border-box',
  backgroundColor: 'var(--surface-2)', border: '1px solid var(--surface-border)',
  borderRadius: 8, color: 'var(--text-strong)', outline: 'none', fontFamily: 'inherit',
};
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '0.04em',
  textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 5,
};
const cardStyle: React.CSSProperties = {
  backgroundColor: 'var(--surface)', border: '1px solid var(--surface-border)', borderRadius: 14, padding: 20,
};
const btnPrimary: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', fontSize: 13,
  fontWeight: 700, backgroundColor: 'var(--shell-green)', color: 'var(--on-green)', border: 'none',
  borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
};
const btnGhost: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', fontSize: 12.5,
  fontWeight: 600, backgroundColor: 'transparent', color: 'var(--text-muted)',
  border: '1px solid var(--surface-border)', borderRadius: 8, cursor: 'pointer', fontFamily: 'inherit',
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label style={labelStyle}>{label}</label>{children}</div>;
}

function SectionTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 800, color: 'var(--text-strong)' }}>{title}</h2>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>{sub}</p>
    </div>
  );
}

const isUnauthorized = (e: unknown) => e instanceof Error && e.message === 'UNAUTHORIZED';

// =============================================================================
// Coupon editor
// =============================================================================

const EMPTY_COUPON: CouponInput = {
  code: '', label: '', razorpay_offer_id: '', discount_type: 'percent',
  discount_value: 0, applies_to_tiers: null, max_redemptions: null,
  valid_from: null, valid_until: null, active: true,
};

function CouponForm({ initial, onSave, onCancel }: {
  initial: CouponInput; onSave: (d: CouponInput) => Promise<void>; onCancel: () => void;
}) {
  const [d, setD] = useState<CouponInput>(initial);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (patch: Partial<CouponInput>) => setD(prev => ({ ...prev, ...patch }));

  const toggleTier = (t: string) => {
    const cur = d.applies_to_tiers ?? [];
    const next = cur.includes(t) ? cur.filter(x => x !== t) : [...cur, t];
    set({ applies_to_tiers: next.length ? next : null });
  };

  const save = async () => {
    setErr(null);
    if (!d.code?.trim()) { setErr('Code is required'); return; }
    if (!d.razorpay_offer_id?.trim()) { setErr('A Razorpay offer id is required for the coupon to discount anything'); return; }
    setSaving(true);
    try { await onSave({ ...d, code: d.code.trim().toUpperCase() }); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Failed to save'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ ...cardStyle, border: '1px solid var(--shell-green)', marginBottom: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        <Field label="Code"><input style={inputStyle} value={d.code} placeholder="LAUNCH50" onChange={e => set({ code: e.target.value.toUpperCase() })} /></Field>
        <Field label="Label (shown to user)"><input style={inputStyle} value={d.label ?? ''} placeholder="Launch offer — 50% off" onChange={e => set({ label: e.target.value })} /></Field>
      </div>

      <Field label="Razorpay offer id (create the Offer in the Razorpay dashboard first)">
        <input style={inputStyle} value={d.razorpay_offer_id ?? ''} placeholder="offer_xxxxxxxxxxxx" onChange={e => set({ razorpay_offer_id: e.target.value })} />
      </Field>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, margin: '14px 0' }}>
        <Field label="Discount type">
          <select style={inputStyle} value={d.discount_type} onChange={e => set({ discount_type: e.target.value as 'percent' | 'flat' })}>
            <option value="percent">Percent (%)</option>
            <option value="flat">Flat (₹)</option>
          </select>
        </Field>
        <Field label={d.discount_type === 'flat' ? 'Amount (₹) — display' : 'Percent (%) — display'}>
          <input style={inputStyle} type="number" value={d.discount_value ?? 0} onChange={e => set({ discount_value: Number(e.target.value) })} />
        </Field>
        <Field label="Max redemptions (blank = ∞)">
          <input style={inputStyle} type="number" value={d.max_redemptions ?? ''} onChange={e => set({ max_redemptions: e.target.value ? Number(e.target.value) : null })} />
        </Field>
      </div>

      <Field label="Applies to (none selected = all plans)">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
          {TIERS.map(t => {
            const on = (d.applies_to_tiers ?? []).includes(t);
            return (
              <button key={t} type="button" onClick={() => toggleTier(t)} style={{
                padding: '6px 12px', fontSize: 12, fontWeight: 600, borderRadius: 99, cursor: 'pointer',
                textTransform: 'capitalize', fontFamily: 'inherit',
                backgroundColor: on ? 'var(--accent-success-bg)' : 'var(--surface-mute)',
                color: on ? 'var(--accent-success-text)' : 'var(--text-muted)',
                border: `1px solid ${on ? 'var(--accent-success-border)' : 'var(--surface-border)'}`,
              }}>{t}</button>
            );
          })}
        </div>
      </Field>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: '14px 0' }}>
        <Field label="Valid from (optional)"><input style={inputStyle} type="datetime-local" value={isoToLocalInput(d.valid_from)} onChange={e => set({ valid_from: localInputToIso(e.target.value) })} /></Field>
        <Field label="Valid until (optional)"><input style={inputStyle} type="datetime-local" value={isoToLocalInput(d.valid_until)} onChange={e => set({ valid_until: localInputToIso(e.target.value) })} /></Field>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-default)', cursor: 'pointer', marginBottom: 16 }}>
        <input type="checkbox" checked={d.active ?? true} onChange={e => set({ active: e.target.checked })} />
        Active
      </label>

      {err && <div style={{ color: 'var(--accent-danger-text)', fontSize: 12.5, marginBottom: 12 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button style={btnPrimary} onClick={save} disabled={saving}><Check size={15} />{saving ? 'Saving…' : 'Save coupon'}</button>
        <button style={btnGhost} onClick={onCancel}><X size={15} />Cancel</button>
      </div>
    </div>
  );
}

function CouponRow({ c, onEdit, onDelete }: { c: Coupon; onEdit: () => void; onDelete: () => void }) {
  const discount = c.discount_type === 'flat' ? `₹${c.discount_value} off` : `${c.discount_value}% off`;
  const expired = c.valid_until && new Date(c.valid_until) < new Date();
  const tag = (bg: string, border: string, text: string, label: string) => (
    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, backgroundColor: bg, border: `1px solid ${border}`, color: text }}>{label}</span>
  );
  return (
    <div style={{ ...cardStyle, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-strong)', fontFamily: 'monospace' }}>{c.code}</span>
          {tag('var(--accent-success-bg)', 'var(--accent-success-border)', 'var(--accent-success-text)', discount)}
          {!c.active && tag('var(--surface-mute)', 'var(--surface-border)', 'var(--text-faint)', 'INACTIVE')}
          {expired && tag('var(--accent-danger-bg)', 'var(--accent-danger-border)', 'var(--accent-danger-text)', 'EXPIRED')}
          {!c.razorpay_offer_id && tag('var(--accent-warning-bg)', 'var(--accent-warning-border)', 'var(--accent-warning-text)', 'NO OFFER')}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
          {c.label || '—'} · used {c.times_redeemed}{c.max_redemptions != null ? `/${c.max_redemptions}` : ''}
          {c.applies_to_tiers ? ` · ${c.applies_to_tiers.join(', ')}` : ' · all plans'}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <button style={{ ...btnGhost, padding: '7px 10px' }} onClick={onEdit}><Pencil size={14} /></button>
        <button style={{ ...btnGhost, padding: '7px 10px', color: 'var(--accent-danger-text)', borderColor: 'var(--accent-danger-border)' }} onClick={onDelete}><Trash2 size={14} /></button>
      </div>
    </div>
  );
}

function CouponsSection({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => listCoupons().then(setCoupons)
    .catch(e => { if (isUnauthorized(e)) onUnauthorized(); else setErr('Failed to load coupons'); })
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const toInput = (c: Coupon): CouponInput => ({
    code: c.code, label: c.label, razorpay_offer_id: c.razorpay_offer_id,
    discount_type: c.discount_type, discount_value: c.discount_value,
    applies_to_tiers: c.applies_to_tiers, max_redemptions: c.max_redemptions,
    valid_from: c.valid_from, valid_until: c.valid_until, active: c.active,
  });

  const handleSave = async (id: string | 'new', d: CouponInput) => {
    try {
      if (id === 'new') await createCoupon(d); else await updateCoupon(id, d);
    } catch (e) {
      if (isUnauthorized(e)) { onUnauthorized(); return; }
      throw e;
    }
    setEditing(null); load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this coupon?')) return;
    try { await deleteCoupon(id); } catch (e) { if (isUnauthorized(e)) { onUnauthorized(); return; } setErr('Failed to delete coupon'); return; }
    load();
  };

  return (
    <section style={{ marginBottom: 44 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionTitle title="Coupon codes" sub="Map a code to a Razorpay Offer. Customers enter it on the payment page." />
        {editing !== 'new' && <button style={btnPrimary} onClick={() => setEditing('new')}><Plus size={15} />New coupon</button>}
      </div>

      {editing === 'new' && <CouponForm initial={EMPTY_COUPON} onSave={d => handleSave('new', d)} onCancel={() => setEditing(null)} />}
      {err && <div style={{ color: 'var(--accent-danger-text)', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {loading ? (
        <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}><LogoLoader size={40} label="Loading…" /></div>
      ) : coupons.length === 0 && editing !== 'new' ? (
        <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-faint)', fontSize: 14 }}>No coupons yet.</div>
      ) : (
        coupons.map(c => editing === c.id
          ? <CouponForm key={c.id} initial={toInput(c)} onSave={d => handleSave(c.id, d)} onCancel={() => setEditing(null)} />
          : <CouponRow key={c.id} c={c} onEdit={() => setEditing(c.id)} onDelete={() => handleDelete(c.id)} />)
      )}
    </section>
  );
}

// =============================================================================
// Promo banner editor
// =============================================================================

const EMPTY_BANNER: PromoBannerInput = {
  enabled: false, headline: '', subtext: '', coupon_code: '', image_url: '',
  cta_text: '', cta_link: '', starts_at: null, ends_at: null,
};

function BannerPreview({ b }: { b: PromoBannerInput }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 14, padding: '12px 18px', borderRadius: 12,
      background: 'linear-gradient(90deg, var(--accent-success-bg), var(--accent-ai-bg))',
      border: '1px solid var(--accent-success-border)',
    }}>
      {b.image_url ? <img src={b.image_url} alt="" style={{ height: 38, borderRadius: 8, objectFit: 'cover' }} /> : null}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-strong)' }}>{b.headline || 'Your headline here'}</div>
        {b.subtext && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{b.subtext}</div>}
      </div>
      {b.coupon_code && <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'monospace', padding: '4px 10px', borderRadius: 8, background: 'var(--surface-mute)', color: 'var(--shell-green)' }}>{b.coupon_code}</span>}
      {b.cta_text && <span style={{ ...btnPrimary, padding: '7px 14px' }}>{b.cta_text}</span>}
      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-strong)', fontFamily: 'monospace' }}>00:12:34:56</span>
    </div>
  );
}

function BannerForm({ initial, onSave, onCancel }: {
  initial: PromoBannerInput; onSave: (d: PromoBannerInput) => Promise<void>; onCancel: () => void;
}) {
  const [d, setD] = useState<PromoBannerInput>(initial);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (patch: Partial<PromoBannerInput>) => setD(prev => ({ ...prev, ...patch }));

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 500_000) { setErr('Image too large — keep banner images under 500 KB (or paste a URL).'); return; }
    const reader = new FileReader();
    reader.onload = () => set({ image_url: String(reader.result) });
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setErr(null);
    if (!d.headline?.trim()) { setErr('Headline is required'); return; }
    setSaving(true);
    try { await onSave(d); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Failed to save'); }
    finally { setSaving(false); }
  };

  return (
    <div style={{ ...cardStyle, border: '1px solid var(--shell-green)', marginBottom: 14 }}>
      <div style={{ marginBottom: 16 }}>
        <label style={labelStyle}>Live preview</label>
        <BannerPreview b={d} />
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 700, color: 'var(--text-strong)', cursor: 'pointer', marginBottom: 16 }}>
        <input type="checkbox" checked={d.enabled ?? false} onChange={e => set({ enabled: e.target.checked })} />
        Enabled (show on the site when within the live window)
      </label>

      <Field label="Headline"><input style={inputStyle} value={d.headline} placeholder="Launch Week — 50% off all plans" onChange={e => set({ headline: e.target.value })} /></Field>
      <div style={{ marginTop: 14 }}>
        <Field label="Subtext (optional)"><input style={inputStyle} value={d.subtext ?? ''} placeholder="Ends soon. Apply code at checkout." onChange={e => set({ subtext: e.target.value })} /></Field>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: '14px 0' }}>
        <Field label="Coupon code to show (optional)"><input style={inputStyle} value={d.coupon_code ?? ''} placeholder="LAUNCH50" onChange={e => set({ coupon_code: e.target.value.toUpperCase() })} /></Field>
        <Field label="CTA text (optional)"><input style={inputStyle} value={d.cta_text ?? ''} placeholder="Claim offer" onChange={e => set({ cta_text: e.target.value })} /></Field>
      </div>

      <Field label="CTA link (optional)"><input style={inputStyle} value={d.cta_link ?? ''} placeholder="/auth?plan=pro" onChange={e => set({ cta_link: e.target.value })} /></Field>

      <div style={{ margin: '14px 0' }}>
        <Field label="Banner image — paste a URL or upload (under 500 KB)">
          <input style={inputStyle} value={d.image_url?.startsWith('data:') ? '(uploaded image)' : (d.image_url ?? '')}
            placeholder="https://… or upload below"
            disabled={d.image_url?.startsWith('data:')}
            onChange={e => set({ image_url: e.target.value })} />
        </Field>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
          <input type="file" accept="image/*" onChange={e => onFile(e.target.files?.[0])} style={{ fontSize: 12, color: 'var(--text-muted)' }} />
          {d.image_url && <button style={{ ...btnGhost, padding: '6px 10px' }} onClick={() => set({ image_url: '' })}>Remove image</button>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 16 }}>
        <Field label="Starts at (optional)"><input style={inputStyle} type="datetime-local" value={isoToLocalInput(d.starts_at)} onChange={e => set({ starts_at: localInputToIso(e.target.value) })} /></Field>
        <Field label="Ends at — countdown target (optional)"><input style={inputStyle} type="datetime-local" value={isoToLocalInput(d.ends_at)} onChange={e => set({ ends_at: localInputToIso(e.target.value) })} /></Field>
      </div>

      {err && <div style={{ color: 'var(--accent-danger-text)', fontSize: 12.5, marginBottom: 12 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button style={btnPrimary} onClick={save} disabled={saving}><Check size={15} />{saving ? 'Saving…' : 'Save banner'}</button>
        <button style={btnGhost} onClick={onCancel}><X size={15} />Cancel</button>
      </div>
    </div>
  );
}

function BannerRow({ b, onEdit, onDelete, onToggle }: {
  b: PromoBanner; onEdit: () => void; onDelete: () => void; onToggle: () => void;
}) {
  const now = new Date();
  const live = b.enabled && (!b.starts_at || new Date(b.starts_at) <= now) && (!b.ends_at || new Date(b.ends_at) >= now);
  return (
    <div style={{ ...cardStyle, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-strong)' }}>{b.headline}</span>
          {live
            ? <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, backgroundColor: 'var(--accent-success-bg)', border: '1px solid var(--accent-success-border)', color: 'var(--accent-success-text)' }}>LIVE</span>
            : b.enabled
              ? <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, backgroundColor: 'var(--accent-warning-bg)', border: '1px solid var(--accent-warning-border)', color: 'var(--accent-warning-text)' }}>SCHEDULED / EXPIRED</span>
              : <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, backgroundColor: 'var(--surface-mute)', border: '1px solid var(--surface-border)', color: 'var(--text-faint)' }}>DISABLED</span>}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
          {b.coupon_code ? `${b.coupon_code} · ` : ''}{b.ends_at ? `ends ${new Date(b.ends_at).toLocaleString()}` : 'no end date'}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <button style={{ ...btnGhost, padding: '7px 12px' }} onClick={onToggle}>{b.enabled ? 'Disable' : 'Enable'}</button>
        <button style={{ ...btnGhost, padding: '7px 10px' }} onClick={onEdit}><Pencil size={14} /></button>
        <button style={{ ...btnGhost, padding: '7px 10px', color: 'var(--accent-danger-text)', borderColor: 'var(--accent-danger-border)' }} onClick={onDelete}><Trash2 size={14} /></button>
      </div>
    </div>
  );
}

function BannersSection({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [banners, setBanners] = useState<PromoBanner[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => listPromoBanners().then(setBanners)
    .catch(e => { if (isUnauthorized(e)) onUnauthorized(); else setErr('Failed to load banners'); })
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const toInput = (b: PromoBanner): PromoBannerInput => ({
    enabled: b.enabled, headline: b.headline, subtext: b.subtext, coupon_code: b.coupon_code,
    image_url: b.image_url, cta_text: b.cta_text, cta_link: b.cta_link,
    starts_at: b.starts_at, ends_at: b.ends_at,
  });

  const handleSave = async (id: string | 'new', d: PromoBannerInput) => {
    try {
      if (id === 'new') await createPromoBanner(d); else await updatePromoBanner(id, d);
    } catch (e) {
      if (isUnauthorized(e)) { onUnauthorized(); return; }
      throw e;
    }
    setEditing(null); load();
  };
  const handleDelete = async (id: string) => {
    if (!confirm('Delete this banner?')) return;
    try { await deletePromoBanner(id); } catch (e) { if (isUnauthorized(e)) { onUnauthorized(); return; } setErr('Failed to delete banner'); return; }
    load();
  };
  const handleToggle = async (b: PromoBanner) => {
    try { await updatePromoBanner(b.id, { enabled: !b.enabled }); } catch (e) { if (isUnauthorized(e)) { onUnauthorized(); return; } setErr('Failed to update banner'); return; }
    load();
  };

  return (
    <section>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionTitle title="Promotional banner" sub="Site-wide FOMO strip with a live countdown. Only the live banner is shown to visitors." />
        {editing !== 'new' && <button style={btnPrimary} onClick={() => setEditing('new')}><Plus size={15} />New banner</button>}
      </div>

      {editing === 'new' && <BannerForm initial={EMPTY_BANNER} onSave={d => handleSave('new', d)} onCancel={() => setEditing(null)} />}
      {err && <div style={{ color: 'var(--accent-danger-text)', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {loading ? (
        <div style={{ padding: 40, display: 'flex', justifyContent: 'center' }}><LogoLoader size={40} label="Loading…" /></div>
      ) : banners.length === 0 && editing !== 'new' ? (
        <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-faint)', fontSize: 14 }}>No banners yet.</div>
      ) : (
        banners.map(b => editing === b.id
          ? <BannerForm key={b.id} initial={toInput(b)} onSave={d => handleSave(b.id, d)} onCancel={() => setEditing(null)} />
          : <BannerRow key={b.id} b={b} onEdit={() => setEditing(b.id)} onDelete={() => handleDelete(b.id)} onToggle={() => handleToggle(b)} />)
      )}
    </section>
  );
}

// =============================================================================
// Tab
// =============================================================================

export function PromotionsTab({ onUnauthorized }: { onUnauthorized: () => void }) {
  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800, color: 'var(--text-strong)' }}>Promotions</h1>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-muted)' }}>
          Manage coupon codes and the promotional banner. Coupons require a matching Razorpay Offer to actually discount a subscription.
        </p>
      </div>

      <CouponsSection onUnauthorized={onUnauthorized} />
      <BannersSection onUnauthorized={onUnauthorized} />
    </div>
  );
}
