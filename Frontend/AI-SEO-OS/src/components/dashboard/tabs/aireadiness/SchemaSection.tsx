/**
 * SchemaSection — "Technical setup" (developer-facing, demoted to the bottom).
 *
 * 4-tile coverage summary, then collapsed-by-default disclosures:
 *   - "Schema code" : priority pages with copy-paste JSON-LD.
 *   - "Trust signal details" : the raw E-E-A-T pass/fail signal breakdown.
 *
 * The plain-English, client-facing version of these fixes already lives in the
 * Action Plan and Page Health sections — this is the raw reference for whoever
 * manages the site.
 */
import { useState } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import type { SchemaAuditReport, EEATReport } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';
import { signalLabel } from './readinessScore';

// ---------------------------------------------------------------------------
// Trust signal guide — what each signal means and how to fix it
// ---------------------------------------------------------------------------

interface SignalGuide {
  label: string;
  what: string;
  how: string;
}

const TRUST_SIGNAL_GUIDE: Record<string, SignalGuide> = {
  about_page: {
    label: 'About Page Quality',
    what: 'Your About page tells AI who you are — it should include your company story, team, and mission. A thin About page won\'t convince AI engines you\'re a credible source.',
    how: 'Write a detailed About page (300+ words) covering your founding story, team, mission, and what makes you unique.',
  },
  about_page_quality: {
    label: 'About Page Quality',
    what: 'Your About page tells AI who you are — it should include your company story, team, and mission. A thin About page won\'t convince AI engines you\'re a credible source.',
    how: 'Write a detailed About page (300+ words) covering your founding story, team, mission, and what makes you unique.',
  },
  team_page: {
    label: 'Team Page',
    what: 'A Team page lists the real people behind your business with names, roles, and photos. AI engines use this to verify there are genuine experts behind your content.',
    how: 'Create a /team page with headshots, names, titles, and short bios for key team members.',
  },
  author_byline: {
    label: 'Author Bylines',
    what: 'Author bylines display the name of whoever wrote each article. AI engines use this to attribute content to real, named experts.',
    how: 'Add a visible "By [Name]" line near the article title or at the top of every blog post.',
  },
  author_bylines: {
    label: 'Author Bylines',
    what: 'Author bylines display the name of whoever wrote each article. AI engines use this to attribute content to real, named experts.',
    how: 'Add a visible "By [Name]" line near the article title or at the top of every blog post.',
  },
  author_pages: {
    label: 'Author Pages',
    what: 'Dedicated author profile pages show credentials, bios, and other articles by each writer, confirming they are real subject-matter experts.',
    how: 'Create an individual page for each author at /author/[name] with their credentials, experience, and links to their articles.',
  },
  contact_page: {
    label: 'Contact Page',
    what: 'A contact page proves your business is reachable and legitimate — a key trust signal for both AI engines and visitors.',
    how: 'Add a /contact page with an email address, contact form, and ideally a phone number or business address.',
  },
  privacy_policy: {
    label: 'Privacy Policy',
    what: 'A privacy policy is legally required in most jurisdictions and signals to AI that your site is professionally operated.',
    how: 'Add a /privacy-policy page. Many website builders include a generator for this.',
  },
  terms_page: {
    label: 'Terms of Service',
    what: 'Terms of service set the rules for using your site — another marker of a properly run, professional business.',
    how: 'Add a /terms page. Many legal template sites offer free starter templates.',
  },
  authority_links: {
    label: 'Authority Citations',
    what: 'Linking out to reputable external sources (research papers, news outlets, industry bodies) signals your content is fact-based, not just opinion.',
    how: 'Add 2–3 outbound links to authoritative sources in key articles (e.g. government sites, academic papers, major publications).',
  },
  outbound_citations: {
    label: 'Authority Citations',
    what: 'Linking out to reputable external sources signals your content is fact-based and well-researched.',
    how: 'Add 2–3 outbound links to authoritative sources in key articles (e.g. government sites, academic papers, major publications).',
  },
  organization_schema: {
    label: 'Org Schema Homepage',
    what: 'Organization schema is structured data in your homepage HTML that tells search engines your name, logo, URL, and social links in a machine-readable format.',
    how: 'Add a JSON-LD Organization block to your homepage <head> with @type: Organization, name, url, logo, and sameAs social profiles.',
  },
  date_visibility: {
    label: 'Date Visibility',
    what: 'Showing publish and update dates on articles tells AI how fresh your content is. Undated content is often skipped when AI selects sources.',
    how: 'Display the publish date and "Last updated" date visibly on all articles, ideally in ISO 8601 format in the HTML.',
  },
  credentials_mentioned: {
    label: 'Credentials Mentioned',
    what: 'Mentioning specific qualifications, certifications, or years of experience makes AI more likely to treat your content as expert advice.',
    how: 'Weave relevant credentials into author bios and key articles (e.g. "10 years in digital marketing", "Certified financial planner").',
  },
  https: {
    label: 'HTTPS',
    what: 'HTTPS encrypts the connection between your site and visitors. It is a basic trust and security requirement — sites without it are flagged as insecure.',
    how: 'Install an SSL certificate through your hosting provider. Most modern hosts offer free SSL via Let\'s Encrypt.',
  },
  no_broken_links: {
    label: 'No Broken Links',
    what: 'Broken links signal poor site maintenance. AI engines penalise sites that link to non-existent pages, as it suggests content may be outdated.',
    how: 'Run a broken link checker (e.g. Screaming Frog, Broken Link Checker) monthly and fix or remove dead links.',
  },
  physical_address: {
    label: 'Physical Address',
    what: 'A physical address — even just a city — confirms your business is real and not anonymous, which boosts trust for local and service businesses.',
    how: 'Add your business address to your contact page and/or footer. If privacy is a concern, a city + country is sufficient.',
  },
  social_profiles: {
    label: 'Social Profiles',
    what: 'Linking to your official social media profiles helps AI engines verify your brand identity across the web.',
    how: 'Add links to your LinkedIn, Twitter/X, Facebook, and other profiles in your site footer or About page.',
  },
  external_reviews: {
    label: 'External Reviews',
    what: 'Third-party reviews or ratings (Google, Trustpilot, G2) show independent validation of your business — powerful for E-E-A-T.',
    how: 'Embed a reviews widget or link to your Google/Trustpilot profile. Display star ratings prominently.',
  },
  testimonials: {
    label: 'Testimonials',
    what: 'Customer testimonials provide social proof and help AI understand your real-world impact and reputation.',
    how: 'Add a testimonials section with named quotes, company, and ideally a photo. Video testimonials score even higher.',
  },
  certifications: {
    label: 'Credentials Mentioned',
    what: 'Displaying industry certifications or professional credentials establishes expertise in your field.',
    how: 'Add certification badges, membership logos, or award mentions to your About page or homepage.',
  },
  freshness: {
    label: 'Date Visibility',
    what: 'Regularly updated content tells AI your information is current and reliable — stale content is often skipped.',
    how: 'Update key pages at least quarterly and display the "Last updated" date visibly on every article.',
  },
};

interface Props {
  schemaAudit: SchemaAuditReport;
  eeat?: EEATReport | null;
}

export function SchemaSection({ schemaAudit, eeat }: Props) {
  const ref = useFadeIn(240);
  const s = schemaAudit.summary;
  const hasPriority = schemaAudit.priority_pages_to_fix.length > 0;
  const [codeOpen, setCodeOpen] = useState(false);
  const [trustOpen, setTrustOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const trustSignals = eeat ? Object.entries(eeat.breakdown) : [];

  return (
    <div ref={ref}>
      <Card padding={24}>
        <SectionHeader
          eyebrow="Technical Setup"
          title="For your developer"
          subtitle="Hand these to whoever manages your site. Structured data and trust signals help AI understand and cite your pages."
        />

        {/* 4-tile stat row */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 10,
        }}>
          <StatTile value={`${s.schema_coverage_percent}%`} label="Schema Coverage"
            fg="var(--accent-teal-text)" bg="var(--accent-teal-bg)" />
          <StatTile value={s.pages_with_valid_schema} label="Pages with Schema"
            fg="var(--accent-success-text)" bg="var(--accent-success-bg)" />
          <StatTile value={s.pages_needing_faq_schema} label="Need FAQ Schema"
            fg="var(--accent-warning-text)" bg="var(--accent-warning-bg)" />
          <StatTile value={s.pages_needing_article_schema} label="Need Article Schema"
            fg="var(--accent-info-text)" bg="var(--accent-info-bg)" />
        </div>

        {/* Schema code disclosure */}
        {hasPriority && (
          <div style={{ marginTop: 16 }}>
            <Disclosure
              open={codeOpen}
              onToggle={() => setCodeOpen(o => !o)}
              label={`Schema code for ${schemaAudit.priority_pages_to_fix.length} ${schemaAudit.priority_pages_to_fix.length === 1 ? 'page' : 'pages'}`}
              hint="Copy-paste JSON-LD"
            />
            {codeOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {schemaAudit.priority_pages_to_fix.map(page => (
                  <SchemaPageCard key={page.url} page={page} />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Trust signal details disclosure */}
        {trustSignals.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <Disclosure
              open={trustOpen}
              onToggle={() => setTrustOpen(o => !o)}
              label="Trust signal details"
              hint={`${trustSignals.filter(([, p]) => p > 0).length}/${trustSignals.length} present`}
              onInfoClick={() => setGuideOpen(true)}
            />
            {trustOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {trustSignals.map(([key, pts]) => (
                  <span key={key} style={{
                    padding: '5px 11px', fontSize: 11, fontWeight: 600, borderRadius: 99,
                    backgroundColor: pts > 0 ? 'var(--accent-success-bg)' : 'var(--accent-danger-bg)',
                    border: `1px solid ${pts > 0 ? 'var(--accent-success-border)' : 'var(--accent-danger-border)'}`,
                    color: pts > 0 ? 'var(--accent-success-text)' : 'var(--accent-danger-text)',
                    display: 'inline-flex', alignItems: 'center', gap: 4,
                  }}>
                    {pts > 0 ? <Check size={12} /> : <X size={12} />} {signalLabel(key)}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {guideOpen && (
          <TrustSignalGuideModal
            signals={trustSignals}
            onClose={() => setGuideOpen(false)}
          />
        )}

        {!hasPriority && trustSignals.length === 0 && (
          <div style={{
            marginTop: 16, padding: '16px 18px',
            backgroundColor: 'var(--surface-mute)',
            border: '1px dashed var(--surface-border)',
            borderRadius: 8, fontSize: 12, color: 'var(--text-faint)',
          }}>
            No technical fixes outstanding — schema coverage looks healthy.
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Disclosure({ open, onToggle, label, hint, onInfoClick }: {
  open: boolean; onToggle: () => void; label: string; hint?: string; onInfoClick?: () => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button
        onClick={onToggle}
        style={{
          display: 'flex', alignItems: 'center', gap: 10, flex: 1,
          padding: '11px 14px',
          backgroundColor: 'var(--surface-mute)',
          border: '1px solid var(--surface-border)',
          borderRadius: 10, cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ fontSize: 12, color: 'var(--text-faint)', flexShrink: 0 }}>
          {open ? '▲' : '▼'}
        </span>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
          {label}
        </span>
        {hint && (
          <span style={{ fontSize: 11, color: 'var(--text-faint)', flexShrink: 0 }}>
            {hint}
          </span>
        )}
      </button>
      {onInfoClick && (
        <button
          onClick={onInfoClick}
          title="What do these signals mean?"
          style={{
            flexShrink: 0,
            width: 32, height: 32,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            backgroundColor: 'var(--surface-mute)',
            border: '1px solid var(--surface-border)',
            borderRadius: 8, cursor: 'pointer',
            fontSize: 13, fontWeight: 700,
            color: 'var(--accent-teal-text)',
            transition: 'background-color 0.15s, border-color 0.15s',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'var(--accent-teal-bg)';
            (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--accent-teal-text)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLButtonElement).style.backgroundColor = 'var(--surface-mute)';
            (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--surface-border)';
          }}
        >
          ?
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trust signal guide modal
// ---------------------------------------------------------------------------

function TrustSignalGuideModal({ signals, onClose }: {
  signals: [string, number][];
  onClose: () => void;
}) {
  const passing = signals.filter(([, pts]) => pts > 0);
  const failing = signals.filter(([, pts]) => pts <= 0);

  const getGuide = (key: string): SignalGuide => {
    return TRUST_SIGNAL_GUIDE[key] ?? {
      label: signalLabel(key),
      what: 'This signal helps AI engines understand the trustworthiness and expertise behind your content.',
      how: 'Review your site to ensure this element is present, accurate, and up to date.',
    };
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        backgroundColor: 'rgba(0,0,0,0.65)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 24,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 680,
          maxHeight: '85vh',
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--surface-border)',
          borderRadius: 16,
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '18px 22px',
          borderBottom: '1px solid var(--surface-border)',
          flexShrink: 0,
        }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-strong)' }}>
              Trust Signal Guide
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              What each signal means and how to improve it
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              width: 30, height: 30,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              backgroundColor: 'var(--surface-mute)',
              border: '1px solid var(--surface-border)',
              borderRadius: 6, cursor: 'pointer',
              fontSize: 16, color: 'var(--text-muted)',
            }}
          >
            ×
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ overflowY: 'auto', padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>

          {failing.length > 0 && (
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-danger-text)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                Needs attention — {failing.length} missing
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {failing.map(([key]) => {
                  const g = getGuide(key);
                  return <SignalGuideCard key={key} guide={g} status="fail" />;
                })}
              </div>
            </div>
          )}

          {passing.length > 0 && (
            <div style={{ marginTop: failing.length > 0 ? 16 : 0 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent-success-text)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>
                Already present — {passing.length} signals
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {passing.map(([key]) => {
                  const g = getGuide(key);
                  return <SignalGuideCard key={key} guide={g} status="pass" />;
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: '12px 22px',
          borderTop: '1px solid var(--surface-border)',
          flexShrink: 0,
          fontSize: 11, color: 'var(--text-faint)',
        }}>
          These signals are based on the E-E-A-T framework (Experience, Expertise, Authoritativeness, Trustworthiness) used by Google and other AI engines to evaluate content quality.
        </div>
      </div>
    </div>
  );
}

function SignalGuideCard({ guide, status }: { guide: SignalGuide; status: 'pass' | 'fail' }) {
  const [open, setOpen] = useState(status === 'fail');

  const accent = status === 'pass'
    ? { bg: 'var(--accent-success-bg)', border: 'var(--accent-success-border)', text: 'var(--accent-success-text)', Icon: Check }
    : { bg: 'var(--accent-danger-bg)', border: 'var(--accent-danger-border)', text: 'var(--accent-danger-text)', Icon: X };

  return (
    <div style={{
      border: `1px solid ${accent.border}`,
      borderRadius: 10, overflow: 'hidden',
      backgroundColor: 'var(--surface)',
    }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 10, width: '100%',
          padding: '10px 14px',
          backgroundColor: accent.bg,
          border: 'none', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <span style={{ display: 'inline-flex', color: accent.text, flexShrink: 0 }}>
          <accent.Icon size={14} strokeWidth={2.5} />
        </span>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--text-strong)' }}>
          {guide.label}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-faint)', flexShrink: 0 }}>
          {open ? '▲' : '▼'}
        </span>
      </button>

      {open && (
        <div style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
              What it means
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              {guide.what}
            </div>
          </div>
          {status === 'fail' && (
            <div style={{
              padding: '10px 12px',
              backgroundColor: 'var(--surface-mute)',
              borderRadius: 8,
              border: '1px solid var(--surface-border)',
            }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-teal-text)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>
                How to fix it
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-strong)', lineHeight: 1.6 }}>
                {guide.how}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SchemaPageCard({ page }: { page: SchemaAuditReport['priority_pages_to_fix'][number] }) {
  const [open, setOpen] = useState(false);
  const hasCode = page.generated_schema && page.generated_schema.length > 0;

  return (
    <div style={{
      backgroundColor: 'var(--surface)',
      border: '1px solid var(--surface-border)',
      borderRadius: 10, overflow: 'hidden',
    }}>
      <div
        onClick={() => hasCode && setOpen(o => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '10px 14px',
          backgroundColor: 'var(--surface-mute)',
          borderBottom: open ? '1px solid var(--surface-border)' : undefined,
          cursor: hasCode ? 'pointer' : 'default',
          userSelect: 'none',
        }}
      >
        <span style={{
          flex: 1, fontSize: 12, color: 'var(--text-strong)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
        }}>
          {page.url}
        </span>
        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
          {page.recommended_schema.map(s => (
            <span key={s} style={{
              padding: '2px 8px', fontSize: 10, fontWeight: 600,
              backgroundColor: 'var(--accent-info-bg)', color: 'var(--accent-info-text)',
              border: '1px solid var(--accent-info-border)',
              borderRadius: 99,
            }}>
              {s}
            </span>
          ))}
        </div>
        {hasCode && (
          <span style={{ fontSize: 12, color: 'var(--text-faint)', flexShrink: 0 }}>
            {open ? '▲' : '▼'}
          </span>
        )}
      </div>

      {open && hasCode && (
        <div style={{ padding: 12 }}>
          {page.generated_schema!.map((block, i) => (
            <CodeBlock key={i} block={block} />
          ))}
        </div>
      )}
    </div>
  );
}

function CodeBlock({ block }: { block: NonNullable<SchemaAuditReport['priority_pages_to_fix'][number]['generated_schema']>[number] }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(block.html_snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div style={{ marginBottom: 8, backgroundColor: '#0f172a', borderRadius: 8, overflow: 'hidden' }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '8px 14px',
        backgroundColor: '#1e293b',
        borderBottom: '1px solid #334155',
      }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: '#a5f3fc' }}>
          {block.schema_type}
        </span>
        <button
          onClick={handleCopy}
          style={{
            padding: '4px 10px', fontSize: 11,
            backgroundColor: copied ? '#16a34a' : '#334155',
            color: '#fff', border: 'none', borderRadius: 5,
            cursor: 'pointer', fontWeight: 600,
            transition: 'background-color 0.2s',
            display: 'inline-flex', alignItems: 'center', gap: 4,
          }}
        >
          {copied ? <><Check size={12} /> Copied</> : 'Copy'}
        </button>
      </div>
      <pre style={{
        margin: 0, padding: 14,
        color: '#e2e8f0', fontSize: 11,
        fontFamily: 'ui-monospace, SF Mono, Monaco, Menlo, monospace',
        overflow: 'auto', maxHeight: 240, lineHeight: 1.5,
      }}>
        {block.html_snippet}
      </pre>
      {block.notes.length > 0 && (
        <div style={{ padding: '8px 14px', backgroundColor: '#0c1424', borderTop: '1px solid #334155' }}>
          {block.notes.map((n, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#fbbf24', marginBottom: 2 }}>
              <AlertTriangle size={11} color="#fbbf24" />
              {n}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatTile({ value, label, fg, bg }: { value: number | string; label: string; fg: string; bg: string }) {
  return (
    <div style={{
      padding: '14px 12px', backgroundColor: bg,
      borderRadius: 10, textAlign: 'center',
    }}>
      <div style={{
        fontSize: 26, fontWeight: 700, color: fg,
        letterSpacing: '-0.02em', lineHeight: 1,
        fontVariantNumeric: 'tabular-nums',
      }}>
        {value}
      </div>
      <div style={{
        marginTop: 6, fontSize: 10, fontWeight: 600,
        color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em',
      }}>
        {label}
      </div>
    </div>
  );
}
