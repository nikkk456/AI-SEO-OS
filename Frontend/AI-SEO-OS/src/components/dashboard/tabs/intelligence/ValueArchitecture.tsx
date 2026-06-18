/**
 * ValueArchitecture — three cards covering the offer / problem / outcome
 * triangle the AI synthesised from the site:
 *
 *   - Core Offers          (the products / services)
 *   - Pain Points Solved   (the problems they address)
 *   - Conversion Goals     (what the site wants visitors to do)
 *
 * A fourth card (Value Propositions) appears when present.
 */
import { Package, Target, Sparkles, Gem, type LucideIcon } from 'lucide-react';
import type { BusinessUnderstanding } from '../../../../lib/api';
import { Card, SectionHeader, useFadeIn } from '../_primitives';

interface Props {
  bu: BusinessUnderstanding;
}

export function ValueArchitecture({ bu }: Props) {
  const ref = useFadeIn(160);
  const offers = bu.core_offers ?? [];
  const pains  = bu.pain_points ?? [];
  const goals  = bu.conversion_goals ?? [];
  const value  = (bu.raw_analysis?.value_propositions as string[] | undefined) ?? [];

  // Render nothing if none of the four lists is populated.
  if (!offers.length && !pains.length && !goals.length && !value.length) return null;

  return (
    <div
      ref={ref}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gap: 14,
      }}>
        <ItemList
          eyebrow="What"
          title="Core Offers"
          subtitle="Products and services the site sells."
          items={offers}
          Icon={Package}
          accent="var(--accent-info-text)"
        />
        <ItemList
          eyebrow="Why"
          title="Pain Points Solved"
          subtitle="The problems this business addresses."
          items={pains}
          Icon={Target}
          accent="var(--accent-danger-text)"
        />
        <ItemList
          eyebrow="Where to"
          title="Conversion Goals"
          subtitle="Primary actions visitors should take."
          items={goals}
          Icon={Sparkles}
          accent="var(--accent-success-text)"
        />
      </div>

      {value.length > 0 && (
        <ItemList
          eyebrow="How it wins"
          title="Value Propositions"
          subtitle="Why a customer should pick this over the alternative."
          items={value}
          Icon={Gem}
          accent="var(--accent-ai-text)"
          horizontal
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

interface ItemListProps {
  eyebrow: string;
  title: string;
  subtitle?: string;
  items: string[];
  Icon: LucideIcon;
  accent: string;
  horizontal?: boolean;
}

function ItemList({ eyebrow, title, subtitle, items, Icon, accent, horizontal = false }: ItemListProps) {
  if (items.length === 0) return null;

  const fixedHeight = !horizontal;

  return (
    <Card
      padding={20}
      style={fixedHeight ? {
        height: 340,
        display: 'flex',
        flexDirection: 'column',
      } : undefined}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span style={{
          width: 34, height: 34, borderRadius: 9, flexShrink: 0,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: 'var(--surface-mute)', border: '1px solid var(--surface-border)',
          color: accent,
        }}>
          <Icon size={17} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <SectionHeader
            eyebrow={eyebrow}
            title={title}
            subtitle={subtitle}
            right={
              <span style={{
                padding: '3px 9px', fontSize: 11, fontWeight: 700,
                backgroundColor: 'var(--surface-mute)', color: 'var(--text-default)',
                borderRadius: 99, fontVariantNumeric: 'tabular-nums',
              }}>
                {items.length}
              </span>
            }
          />
        </div>
      </div>
      <div style={{
        display: horizontal ? 'grid' : 'flex',
        gridTemplateColumns: horizontal ? 'repeat(auto-fill, minmax(220px, 1fr))' : undefined,
        flexDirection: horizontal ? undefined : 'column',
        gap: 8,
        flex: fixedHeight ? 1 : undefined,
        overflowY: fixedHeight ? 'auto' : undefined,
        paddingRight: fixedHeight ? 2 : undefined,
      }}>
        {items.map((item, i) => (
          <div
            key={i}
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              padding: '10px 12px',
              backgroundColor: 'var(--surface-mute)',
              border: '1px solid var(--surface-border)',
              borderRadius: 9,
              flexShrink: 0,
            }}
          >
            <div style={{
              width: 4, alignSelf: 'stretch', borderRadius: 99,
              backgroundColor: accent, flexShrink: 0,
            }} />
            <div style={{
              fontSize: 13, color: 'var(--text-default)', lineHeight: 1.5,
              flex: 1, minWidth: 0,
            }}>
              {item}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
