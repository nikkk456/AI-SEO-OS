/**
 * BillingTab — the agency's plan, what it has used, and how to buy more.
 *
 * AGENCY_MODE_BUILD_PLAN.md §12. Three jobs, in the order an agency owner
 * cares about them:
 *
 *   1. **Am I about to run out?** The pooled meters are the top of the screen,
 *      because "12 / 40 articles" decides whether today's work can happen.
 *   2. **Buy more without talking to us.** Extra sites and seats renew monthly;
 *      article and pitch packs are one-off. Both go straight to Razorpay.
 *   3. **What have I been charged?** Renewal date, live add-ons and receipts.
 *
 * Prices come from the server's catalogue, never hard-coded here — a price in
 * two places is a price that will disagree with itself. Everything is shown
 * ex-GST with the gross beside it, matching the pricing page and checkout.
 */
import { useCallback, useEffect, useState } from 'react';
import { CreditCard, Minus, Plus, X } from 'lucide-react';

import {
  buyAddon, buyCredits, cancelAddon, getAgencyBilling,
  openRazorpayCheckout, openRazorpayOrderCheckout, verifyAddon, verifyCredits,
  type AgencyBilling,
} from '../../lib/api';
import { shellTheme as T } from '../shell';

const METRIC_LABELS: Record<string, string> = {
  articles: 'AI articles',
  manual_recrawls: 'Manual re-crawls',
  page_restructures: 'Page restructures',
  aiv_runs: 'AI Visibility runs',
  pitch_audits: 'Pitch Mode audits',
};

function inr(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

interface Props {
  /** Buyer details for the Razorpay prefill. */
  email?: string;
  companyName?: string;
  /** Caps changed — the portfolio and Clients screens show them too. */
  onChanged: () => void;
}

export function BillingTab({ email, companyName, onChanged }: Props) {
  const [data, setData] = useState<AgencyBilling | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getAgencyBilling());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load billing');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (!data) {
    return (
      <Card>
        <span style={{ color: error ? T.danger : 'var(--text-muted)' }}>
          {error ?? 'Loading billing…'}
        </span>
      </Card>
    );
  }

  const { plan, limits, usage, addons, catalogue, can_buy: canBuy } = data;

  async function purchaseAddon(kind: 'extra_sites' | 'extra_seats', quantity: number) {
    setBusy(kind); setError(null); setNotice(null);
    try {
      const started = await buyAddon(kind, quantity);
      await openRazorpayCheckout({
        keyId: started.razorpay_key_id,
        subscriptionId: started.subscription_id,
        email: email ?? '', name: companyName ?? '', companyName,
        onSuccess: async (resp) => {
          try {
            await verifyAddon(resp);
            setNotice('Added. Your limits are updated.');
            await load();
            onChanged();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Payment could not be verified');
          } finally {
            setBusy(null);
          }
        },
        onDismiss: () => setBusy(null),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start checkout');
      setBusy(null);
    }
  }

  async function purchasePack(metric: string, packs: number, label: string) {
    setBusy(metric); setError(null); setNotice(null);
    try {
      const started = await buyCredits(metric, packs);
      await openRazorpayOrderCheckout({
        keyId: started.razorpay_key_id,
        orderId: started.order_id,
        amount: started.amount,
        description: `${started.units} × ${label}`,
        email, name: companyName,
        onSuccess: async (resp) => {
          try {
            const res = await verifyCredits(resp);
            setNotice(`${res.units} credits added — ${res.balance} now available.`);
            await load();
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Payment could not be verified');
          } finally {
            setBusy(null);
          }
        },
        onDismiss: () => setBusy(null),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start checkout');
      setBusy(null);
    }
  }

  async function stopAddon(id: string) {
    setError(null); setNotice(null);
    try {
      await cancelAddon(id);
      setNotice('That add-on will stop at the end of the current cycle. You keep the capacity until then.');
      await load();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel that add-on');
    }
  }

  const renews = plan.current_period_end
    ? new Date(plan.current_period_end).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 1040 }}>
      {!canBuy && (
        <Banner tone="muted">
          You can see the plan and usage. Only the workspace owner can change
          the plan or buy add-ons.
        </Banner>
      )}
      {error && <Banner tone="danger">{error}</Banner>}
      {notice && <Banner tone="ok">{notice}</Banner>}

      {/* Plan */}
      <Card>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center',
                      justifyContent: 'space-between' }}>
          <div>
            <Eyebrow>Current plan</Eyebrow>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-strong)', marginTop: 4 }}>
              {planName(plan.tier)}
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-muted)', marginLeft: 10 }}>
                {plan.billing_period === 'annual' ? 'billed yearly' : 'billed monthly'}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 5 }}>
              {plan.status === 'active' ? 'Active' : plan.status ?? 'Inactive'}
              {renews ? ` · renews ${renews}` : ''}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 22 }}>
            <Stat label="Client sites" value={limits.websites === null ? '∞' : String(limits.websites)} />
            <Stat label="Team seats" value={limits.seats === null ? '∞' : String(limits.seats)} />
          </div>
        </div>
      </Card>

      {/* Usage meters */}
      <Card>
        <Eyebrow>This month</Eyebrow>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: 16, marginTop: 14 }}>
          {Object.entries(usage).map(([metric, meter]) => (
            <Meter key={metric} label={METRIC_LABELS[metric] ?? metric} meter={meter} />
          ))}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 14, lineHeight: 1.6 }}>
          Allowances are pooled across every client site and reset on the 1st.
          Top-up credits are used only once the month's allowance is gone.
        </div>
      </Card>

      {/* Buy more — hidden entirely for a role that cannot buy. A disabled
          purchase button is a dead control; the banner above says why once,
          the same way the Team screen handles a strategist. */}
      {canBuy && (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
        <Card>
          <Eyebrow>Add capacity · renews monthly</Eyebrow>
          {catalogue.recurring.map(item => (
            <BuyRow
              key={item.kind}
              title={item.label}
              price={`${inr(item.price_ex_gst)} / ${item.unit} / month`}
              gross={`${inr(item.price_gross)} incl. GST`}
              max={item.max_quantity}
              disabled={!canBuy || busy === item.kind}
              busy={busy === item.kind}
              cta="Add"
              onBuy={(qty) => purchaseAddon(item.kind, qty)}
            />
          ))}
        </Card>

        <Card>
          <Eyebrow>Top up · one-off</Eyebrow>
          {catalogue.packs.map(pack => (
            <BuyRow
              key={pack.metric}
              title={`${pack.units_per_pack} × ${pack.label}`}
              price={`${inr(pack.price_ex_gst)} per pack`}
              gross={`${inr(pack.price_gross)} incl. GST · never expires`}
              max={pack.max_packs}
              disabled={!canBuy || busy === pack.metric}
              busy={busy === pack.metric}
              cta="Buy"
              onBuy={(packs) => purchasePack(pack.metric, packs, pack.label)}
            />
          ))}
        </Card>
      </div>
      )}

      {/* Live add-ons */}
      {addons.length > 0 && (
        <Card>
          <Eyebrow>Your add-ons</Eyebrow>
          <div style={{ marginTop: 10 }}>
            {addons.map(a => (
              <div key={a.id} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0',
                borderTop: '1px solid var(--surface-border)',
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, color: 'var(--text-strong)' }}>
                    {a.quantity} × {a.label}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    {inr(a.monthly_ex_gst)}/month + GST
                    {a.cancel_requested
                      ? ' · ends at the current cycle'
                      : a.live ? '' : ` · ${a.status}`}
                  </div>
                </div>
                {a.live && !a.cancel_requested && canBuy && (
                  <button onClick={() => stopAddon(a.id)} style={ghostButton} title="Stop renewing">
                    <X size={13} /> Stop
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Receipts */}
      {data.purchases.length > 0 && (
        <Card>
          <Eyebrow>Top-up receipts</Eyebrow>
          <div style={{ marginTop: 10 }}>
            {data.purchases.map(p => (
              <div key={p.id} style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0',
                borderTop: '1px solid var(--surface-border)', fontSize: 12.5,
              }}>
                <span style={{ flex: 1, color: 'var(--text-strong)' }}>
                  {p.units} × {p.label}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>
                  {p.purchased_at
                    ? new Date(p.purchased_at).toLocaleDateString('en-IN',
                        { day: 'numeric', month: 'short', year: 'numeric' })
                    : '—'}
                </span>
                <span style={{ color: 'var(--text-strong)', fontWeight: 600, minWidth: 80, textAlign: 'right' }}>
                  {inr(p.amount_inr)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function planName(tier: string): string {
  return {
    agency_studio: 'Studio', agency_pro: 'Agency', agency_network: 'Network',
    agency: 'Agency (legacy)',
  }[tier] ?? tier;
}

function Meter({ label, meter }: { label: string; meter: AgencyBilling['usage'][string] }) {
  const limit = meter.limit;
  const unlimited = limit === null;
  const pct = limit === null || limit === 0
    ? 0
    : Math.min(100, Math.round((meter.used / limit) * 100));
  const nearlyOut = limit !== null && limit > 0 && meter.remaining !== null
    && meter.remaining <= Math.max(1, Math.round(limit * 0.1));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{label}</span>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: nearlyOut ? T.danger : 'var(--text-strong)' }}>
          {meter.used} / {unlimited ? '∞' : meter.limit}
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 4, background: T.surfaceSoft, overflow: 'hidden', marginTop: 6 }}>
        <div style={{
          width: `${pct}%`, height: '100%',
          background: nearlyOut ? T.danger : T.green, transition: 'width .3s',
        }} />
      </div>
      {meter.credits > 0 && (
        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 5 }}>
          + {meter.credits} top-up credit{meter.credits === 1 ? '' : 's'}
        </div>
      )}
    </div>
  );
}

function BuyRow({
  title, price, gross, max, disabled, busy, cta, onBuy,
}: {
  title: string; price: string; gross: string; max: number;
  disabled: boolean; busy: boolean; cta: string; onBuy: (qty: number) => void;
}) {
  const [qty, setQty] = useState(1);
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
      padding: '14px 0', borderTop: '1px solid var(--surface-border)',
    }}>
      <div style={{ flex: 1, minWidth: 150 }}>
        <div style={{ fontSize: 13.5, color: 'var(--text-strong)', fontWeight: 600 }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{price}</div>
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 1 }}>{gross}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <Stepper onClick={() => setQty(q => Math.max(1, q - 1))} disabled={disabled || qty <= 1}>
          <Minus size={12} />
        </Stepper>
        <span style={{ minWidth: 22, textAlign: 'center', fontSize: 13, fontWeight: 600,
                       color: 'var(--text-strong)' }}>{qty}</span>
        <Stepper onClick={() => setQty(q => Math.min(max, q + 1))} disabled={disabled || qty >= max}>
          <Plus size={12} />
        </Stepper>
      </div>
      <button
        onClick={() => onBuy(qty)} disabled={disabled}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '8px 14px', fontSize: 12.5, fontWeight: 600,
          background: T.green, color: 'var(--on-green)', border: 'none', borderRadius: 8,
          cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
        }}
      >
        <CreditCard size={13} /> {busy ? 'Opening…' : cta}
      </button>
    </div>
  );
}

function Stepper({
  children, onClick, disabled,
}: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick} disabled={disabled}
      style={{
        width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'transparent', color: 'var(--text-secondary)',
        border: `1px solid ${T.border}`, borderRadius: 7,
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.4 : 1,
      }}
    >
      {children}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Eyebrow>{label}</Eyebrow>
      <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-strong)', marginTop: 4 }}>
        {value}
      </div>
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, letterSpacing: '0.08em',
      textTransform: 'uppercase', color: 'var(--text-muted)',
    }}>
      {children}
    </div>
  );
}

const ghostButton: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 6,
  padding: '7px 12px', fontSize: 12, fontWeight: 600,
  background: 'transparent', color: T.textSecondary,
  border: `1px solid ${T.border}`, borderRadius: 8, cursor: 'pointer',
};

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
