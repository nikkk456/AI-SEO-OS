/**
 * BrandingTab — the agency's white-label settings (Phase 6).
 *
 * AGENCY_MODE_BUILD_PLAN.md §9: logo + ONE accent colour + a display name. The
 * agency's clients see these in their portal, on the invite page and email,
 * and on every PDF report — with no OPSYRA marks anywhere.
 *
 * The colour previews LIVE: while the picker moves, the whole app re-themes via
 * BrandThemeProvider, so the agency judges the real thing rather than a swatch.
 * The preview is dropped on leaving the tab; what persists is what was saved.
 *
 * Every colour here comes from the existing shell tokens, so this screen is
 * itself re-themed by the setting it edits.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImagePlus, Palette, Trash2 } from 'lucide-react';

import {
  deleteBrandLogo, getBranding, updateBranding, uploadBrandLogo,
  type BrandingSettings,
} from '../../lib/api';
import { derivePalette, isValidAccent } from '../../lib/branding';
import { useBrand } from '../BrandThemeProvider';
import { shellTheme as T } from '../shell';

const DEFAULT_ACCENT = '#00d97e';
const ACCEPT = 'image/png,image/webp,image/jpeg';

interface Props {
  /** Called after a save so /me (and therefore the live theme) refreshes. */
  onSaved: () => void;
  orgName: string;
}

export function BrandingTab({ onSaved, orgName }: Props) {
  const { setPreviewAccent } = useBrand();
  const [data, setData] = useState<BrandingSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [name, setName] = useState('');
  const [accent, setAccent] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const adopt = useCallback((b: BrandingSettings) => {
    setData(b);
    setEnabled(b.enabled);
    setName(b.name && b.name !== orgName ? b.name : '');
    setAccent(b.accent_hex ?? '');
  }, [orgName]);

  useEffect(() => {
    getBranding().then(adopt).catch(e => setError(e.message));
  }, [adopt]);

  // Live preview while editing; always cleared on the way out.
  const accentValid = accent === '' || isValidAccent(accent);
  useEffect(() => {
    setPreviewAccent(accent && isValidAccent(accent) ? accent : null);
  }, [accent, setPreviewAccent]);
  useEffect(() => () => setPreviewAccent(null), [setPreviewAccent]);

  if (!data) {
    return (
      <Card>
        <span style={{ color: error ? T.danger : 'var(--text-muted)' }}>
          {error ?? 'Loading branding…'}
        </span>
      </Card>
    );
  }

  const readOnly = !data.can_edit;
  const dirty =
    enabled !== data.enabled ||
    (name.trim() || null) !== (data.name && data.name !== orgName ? data.name : null) ||
    (accent || null) !== data.accent_hex;

  async function save() {
    if (!accentValid) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      adopt(await updateBranding({
        enabled,
        name: name.trim() || null,
        accent_hex: accent || null,
      }));
      onSaved();
      setNotice(enabled
        ? 'Saved. Your clients now see your brand.'
        : 'Saved. Branding is off — clients see the standard look.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save branding');
    } finally {
      setSaving(false);
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setUploading(true); setError(null); setNotice(null);
    try {
      // setData, NOT adopt: the logo saves on its own, and resetting the form
      // from the server copy here would silently throw away an accent or name
      // the agency has typed but not saved yet.
      setData(await uploadBrandLogo(file));
      onSaved();
      setNotice('Logo updated.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload the logo');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeLogo() {
    setError(null); setNotice(null);
    try {
      setData(await deleteBrandLogo());   // see onFile — keep unsaved edits
      onSaved();
      setNotice('Logo removed.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the logo');
    }
  }

  const shownAccent = accent && isValidAccent(accent) ? accent : DEFAULT_ACCENT;
  const pal = derivePalette(shownAccent);
  const adjusted =
    accent && isValidAccent(accent) &&
    (pal.dark['--shell-green'] !== accent.toLowerCase() ||
     pal.light['--shell-green'] !== accent.toLowerCase());
  const displayName = name.trim() || orgName;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 940 }}>
      {readOnly && (
        <Banner tone="muted">
          Only an owner or admin can change the agency's branding.
        </Banner>
      )}
      {data.enabled && !data.active && (
        <Banner tone="warn">
          Branding is switched on but your current plan doesn't include
          white-labelling, so clients see the standard look.
        </Banner>
      )}
      {error && <Banner tone="danger">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
        {/* Settings */}
        <Card>
          <label style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
            cursor: readOnly ? 'default' : 'pointer',
          }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-strong)' }}>
                White-label client portal
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.5 }}>
                Your logo and colour on client logins, invites and PDF reports.
              </div>
            </div>
            <Toggle checked={enabled} disabled={readOnly} onChange={setEnabled} />
          </label>

          <Label>Brand name</Label>
          <input
            value={name} disabled={readOnly} maxLength={128}
            onChange={e => setName(e.target.value)}
            placeholder={orgName}
            style={inputStyle}
          />
          <Hint>Leave blank to use “{orgName}”.</Hint>

          <Label>Accent colour</Label>
          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <input
              type="color" aria-label="Accent colour picker"
              value={shownAccent} disabled={readOnly}
              onChange={e => setAccent(e.target.value)}
              style={{
                width: 44, height: 40, padding: 2, borderRadius: 8,
                border: `1px solid ${T.border}`, background: T.surfaceSoft,
                cursor: readOnly ? 'default' : 'pointer',
              }}
            />
            <input
              aria-label="Accent colour hex"
              value={accent} disabled={readOnly}
              onChange={e => setAccent(e.target.value.trim())}
              placeholder={DEFAULT_ACCENT}
              style={{ ...inputStyle, marginTop: 0, fontFamily: 'ui-monospace, monospace',
                       borderColor: accentValid ? T.border : T.danger }}
            />
            {accent && !readOnly && (
              <button onClick={() => setAccent('')} style={ghostButton} title="Use the default colour">
                Reset
              </button>
            )}
          </div>
          {!accentValid && <Hint danger>Use a hex colour like #1a73e8.</Hint>}
          {adjusted && (
            <Hint>
              Adjusted slightly in {pal.dark['--shell-green'] !== accent.toLowerCase() ? 'dark' : 'light'} mode
              so text in your colour stays readable.
            </Hint>
          )}

          <Label>Logo</Label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
            <div style={{
              width: 120, height: 52, borderRadius: 8, flexShrink: 0,
              border: `1px dashed ${T.borderStrong}`, background: T.surfaceSoft,
              display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
            }}>
              {data.logo_url
                ? <img src={data.logo_url} alt="" style={{ maxWidth: 108, maxHeight: 40, objectFit: 'contain' }} />
                : <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>No logo</span>}
            </div>
            {!readOnly && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  onClick={() => fileRef.current?.click()} disabled={uploading}
                  style={ghostButton}
                >
                  <ImagePlus size={13} /> {uploading ? 'Uploading…' : data.logo_url ? 'Replace' : 'Upload'}
                </button>
                {data.logo_url && (
                  <button onClick={removeLogo} style={ghostButton} title="Remove logo">
                    <Trash2 size={13} />
                  </button>
                )}
                <input
                  ref={fileRef} type="file" accept={ACCEPT} hidden
                  onChange={e => void onFile(e.target.files?.[0])}
                />
              </div>
            )}
          </div>
          <Hint>PNG, WebP or JPEG, up to 512 KB. A wide logo on a transparent background works best.</Hint>

          {!readOnly && (
            <button
              onClick={save} disabled={saving || !dirty || !accentValid}
              style={{
                marginTop: 22, display: 'flex', alignItems: 'center', gap: 7,
                padding: '10px 18px', fontSize: 13, fontWeight: 600,
                background: T.green, color: 'var(--on-green)',
                border: 'none', borderRadius: 8,
                cursor: saving || !dirty || !accentValid ? 'default' : 'pointer',
                opacity: saving || !dirty || !accentValid ? 0.55 : 1,
              }}
            >
              <Palette size={14} /> {saving ? 'Saving…' : 'Save branding'}
            </button>
          )}
        </Card>

        {/* Preview — renders with the LIVE accent, in the current theme. */}
        <Card>
          <div style={{
            fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
            textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 12,
          }}>
            What your client sees · preview
          </div>
          <div style={{
            border: `1px solid ${T.border}`, borderRadius: 10, overflow: 'hidden',
            background: T.bg,
          }}>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 9, padding: '12px 14px',
              borderBottom: `1px solid ${T.border}`, background: T.sidebar,
            }}>
              {data.logo_url && (
                <img src={data.logo_url} alt="" style={{ height: 22, maxWidth: 110, objectFit: 'contain' }} />
              )}
              <span style={{ fontSize: 13, fontWeight: 800, color: T.textStrong }}>{displayName}</span>
            </div>
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12, color: T.textSecondary }}>AI Search Readiness</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 30, fontWeight: 800, color: T.green }}>72</span>
                <span style={{ fontSize: 12, color: T.textMuted }}>/ 100</span>
                <span style={{
                  marginLeft: 8, fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999,
                  background: T.greenSofter, color: T.green,
                }}>+6 this month</span>
              </div>
              <div style={{ height: 6, borderRadius: 4, background: T.surfaceSoft, overflow: 'hidden' }}>
                <div style={{ width: '72%', height: '100%', background: T.green }} />
              </div>
              {/* A picture of a button, not a button: this card only previews
                  the look. A clickable control here that did nothing read as
                  broken. The real download is "Export PDF" on each site. */}
              <span aria-hidden style={{
                alignSelf: 'flex-start', padding: '8px 14px', fontSize: 12, fontWeight: 700,
                background: T.green, color: 'var(--on-green)', borderRadius: 7,
                cursor: 'default', userSelect: 'none',
              }}>
                Download report
              </span>
            </div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 12, lineHeight: 1.55 }}>
            {enabled
              ? 'Clients see no OPSYRA marks. The PDF report (Export PDF on any client site) uses this logo, name and colour.'
              : 'Turn branding on to apply this to client logins, invites and PDF reports.'}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Toggle({
  checked, disabled, onChange,
}: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch" aria-checked={checked} aria-label="White-label client portal"
      disabled={disabled}
      onClick={e => { e.preventDefault(); onChange(!checked); }}
      style={{
        width: 40, height: 22, borderRadius: 999, flexShrink: 0, position: 'relative',
        border: `1px solid ${checked ? T.green : T.borderStrong}`,
        background: checked ? T.green : T.surfaceSoft,
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1,
        transition: 'background 0.15s',
      }}
    >
      <span style={{
        position: 'absolute', top: 2, left: checked ? 20 : 2,
        width: 16, height: 16, borderRadius: '50%',
        background: checked ? 'var(--on-green)' : T.textMuted,
        transition: 'left 0.15s',
      }} />
    </button>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', marginTop: 6, padding: '10px 12px', fontSize: 13,
  background: T.surfaceSoft, color: T.textPrimary,
  border: `1px solid ${T.border}`, borderRadius: 8, outline: 'none',
};

const ghostButton: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6,
  padding: '8px 12px', fontSize: 12, fontWeight: 600,
  background: 'transparent', color: T.textSecondary,
  border: `1px solid ${T.border}`, borderRadius: 8, cursor: 'pointer',
};

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      marginTop: 18, fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
      textTransform: 'uppercase', color: T.textMuted,
    }}>
      {children}
    </div>
  );
}

function Hint({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <div style={{ fontSize: 11.5, marginTop: 6, lineHeight: 1.5, color: danger ? T.danger : 'var(--text-faint)' }}>
      {children}
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      background: 'var(--surface)', border: '1px solid var(--surface-border)',
      borderRadius: 10, padding: '18px 20px',
    }}>
      {children}
    </div>
  );
}

function Banner({
  tone, children,
}: { tone: 'ok' | 'warn' | 'danger' | 'muted'; children: React.ReactNode }) {
  const map = {
    ok: { bg: T.greenSoft, border: T.greenSofter, fg: T.green },
    warn: { bg: 'var(--accent-warn-bg, rgba(251,191,36,.10))',
            border: 'var(--accent-warn-border, rgba(251,191,36,.30))',
            fg: 'var(--accent-warn-text, #fbbf24)' },
    danger: { bg: T.dangerBg, border: T.dangerBorder, fg: T.danger },
    muted: { bg: 'var(--surface)', border: 'var(--surface-border)', fg: 'var(--text-muted)' },
  }[tone];
  return (
    <div style={{
      padding: '11px 15px', borderRadius: 9, fontSize: 12.5, lineHeight: 1.55,
      background: map.bg, border: `1px solid ${map.border}`, color: map.fg,
    }}>
      {children}
    </div>
  );
}
