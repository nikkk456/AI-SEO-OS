/**
 * Cancellation & Refund Policy: public legal page (/refund-policy).
 * OPSYRA sells digital SaaS subscriptions and one-time digital reports (no
 * physical goods), so there is nothing to physically "return"; this is the
 * return/refund policy Razorpay requires. Review with a legal professional.
 */
import { LegalLayout } from './LegalLayout';
import { LEGAL } from './legalInfo';

export default function RefundPolicyPage() {
  return (
    <LegalLayout
      tag="Legal"
      title="Cancellation & Refund Policy"
      intro={`${LEGAL.brand} provides digital software-as-a-service and digital reports. As there are no physical goods to ship or return, this policy explains how cancellations and refunds work for our subscriptions and one-time purchases.`}
    >
      <h2>1. Overview</h2>
      <p>
        {LEGAL.brand} offers (a) recurring <strong>subscription plans</strong> (e.g. Starter, Growth, PRO) and
        (b) one-time <strong>digital products</strong> such as an Audit report. Because our products are digital
        and delivered electronically, there is no physical item to return. This policy sets out when you can
        cancel and when you may be eligible for a refund. All payments are processed in Indian Rupees (₹) via
        Razorpay and are inclusive of applicable 18% GST as shown at checkout.
      </p>

      <h2>2. Cancelling a subscription</h2>
      <ul>
        <li>You can cancel your subscription at any time from your account or by emailing <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>.</li>
        <li>On cancellation, your plan will <strong>not auto-renew</strong> for the next billing cycle.</li>
        <li>You retain access to the paid features until the <strong>end of the current paid billing period</strong>.</li>
        <li>Cancelling stops future charges; it does not, by itself, trigger a refund for the current cycle (see below).</li>
      </ul>

      <h2>3. Refunds on subscriptions</h2>
      <p>
        Subscription fees are generally <strong>non-refundable</strong> for the current billing cycle once that
        cycle has begun, including partially used periods. We do not provide pro-rated refunds for the unused
        portion of a billing cycle after cancellation.
      </p>
      <p>We may, at our discretion, issue a refund in cases such as:</p>
      <ul>
        <li><strong>Duplicate or accidental charges</strong> caused by a payment or system error;</li>
        <li><strong>Verified technical failure</strong> on our side that prevents you from using the core Service and that we are unable to resolve within a reasonable time;</li>
        <li><strong>An eligible refund request made within 7 days</strong> of a first-time purchase where the Service has not been substantially used (for example, no audits run, no content generated, no reports downloaded).</li>
      </ul>

      <h2>4. One-time products (Audit reports)</h2>
      <p>
        One-time digital products are delivered/generated immediately after purchase. Because the value is
        delivered on generation, these purchases are <strong>non-refundable once the report has been generated
        or made available</strong>. If a technical failure prevents your report from being generated and we
        cannot deliver it, you are entitled to a full refund of that purchase.
      </p>

      <h2>5. Free tier &amp; trials</h2>
      <p>
        Free teaser audits and free-tier features are provided at no cost and are therefore not eligible for any
        refund.
      </p>

      <h2>6. How to request a refund</h2>
      <ul>
        <li>Email <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a> from your registered account email.</li>
        <li>Include your registered email, the plan/product, the transaction/payment ID, the date, and the reason for the request.</li>
        <li>We aim to review and respond to refund requests within <strong>3 to 5 business days</strong>.</li>
      </ul>

      <h2>7. Refund processing &amp; timelines</h2>
      <p>
        Approved refunds are processed to the <strong>original payment method</strong> via Razorpay. Once
        approved, we initiate the refund within <strong>5 to 7 business days</strong>. After it is initiated, it
        typically takes a further <strong>5 to 10 business days</strong> for the amount to reflect in your account,
        depending on your bank or card issuer. Any applicable taxes already remitted will be handled in
        accordance with law.
      </p>

      <h2>8. Failed or duplicate payments</h2>
      <p>
        If you were charged but your subscription/product was not activated, or you were charged more than once
        for the same purchase, contact us with the transaction details and we will verify and refund the
        erroneous amount.
      </p>

      <h2>9. Chargebacks</h2>
      <p>
        If you believe a charge is incorrect, please contact us first so we can resolve it quickly. Initiating a
        chargeback without contacting us may lead to suspension of your Account pending resolution.
      </p>

      <h2>10. Price changes</h2>
      <p>
        We may change plan prices or features. Any change applies to future billing cycles only and will be
        communicated with reasonable notice. Continuing your subscription after a price change takes effect
        constitutes acceptance of the new price.
      </p>

      <h2>11. Contact</h2>
      <p>
        For any cancellation or refund question, contact:
      </p>
      <p>
        <strong>{LEGAL.entity}</strong><br />
        Email: <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a><br />
        Address: {LEGAL.address}
      </p>

      <div className="lg-note">
        This document is a general template and does not constitute legal advice. Please have it reviewed by a
        qualified legal professional and complete all bracketed details before publishing.
      </div>
    </LegalLayout>
  );
}
