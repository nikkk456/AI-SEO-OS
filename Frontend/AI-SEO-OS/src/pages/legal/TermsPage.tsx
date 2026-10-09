/**
 * Terms & Conditions: public legal page (/terms).
 * Template tailored to OPSYRA: an India-based, subscription SaaS that performs
 * AI-driven SEO/AEO analysis and AI content generation, billed via Razorpay.
 * Review with a legal professional before relying on it.
 */
import { LegalLayout } from './LegalLayout';
import { LEGAL } from './legalInfo';

export default function TermsPage() {
  return (
    <LegalLayout
      tag="Legal"
      title="Terms & Conditions"
      intro={`These Terms govern your access to and use of ${LEGAL.brand} and the services available at ${LEGAL.site}. Please read them carefully. By creating an account or using the platform, you agree to be bound by them.`}
    >
      <h2>1. About these Terms</h2>
      <p>
        These Terms &amp; Conditions (“Terms”) are a legally binding agreement between you (“you”, “your”,
        the “Customer”) and <strong>{LEGAL.entity}</strong> (“{LEGAL.brand}”, “we”, “us”, “our”), operating the
        website and platform at <a href={LEGAL.site}>{LEGAL.site}</a> (the “Platform” or “Service”). By
        registering for an account, purchasing a plan, or otherwise using the Service, you acknowledge that
        you have read, understood, and agree to be bound by these Terms and by our{' '}
        <a href="/privacy">Privacy Policy</a> and <a href="/refund-policy">Cancellation &amp; Refund Policy</a>,
        which are incorporated by reference.
      </p>
      <p>If you do not agree with these Terms, you must not use the Service.</p>

      <h2>2. Definitions</h2>
      <ul>
        <li><strong>“Account”</strong>: the registered account you create to access the Service.</li>
        <li><strong>“Subscription”</strong>: a recurring paid plan (e.g. Starter, Growth, PRO) or a one-time paid product (e.g. an Audit report).</li>
        <li><strong>“Your Website”</strong>: any website, domain, or web property you submit to the Service for analysis.</li>
        <li><strong>“Output”</strong>: reports, audits, scores, recommendations, and AI-generated content the Service produces for you.</li>
      </ul>

      <h2>3. Eligibility</h2>
      <p>
        You must be at least 18 years old and capable of forming a binding contract. If you use the Service on
        behalf of a business or other entity, you represent that you are authorised to bind that entity to these
        Terms, and “you” refers to that entity.
      </p>

      <h2>4. Accounts &amp; registration</h2>
      <ul>
        <li>You must register using a valid <strong>business email address</strong> and complete email (OTP) verification.</li>
        <li>You agree to provide accurate, current, and complete information and to keep it up to date.</li>
        <li>You are responsible for safeguarding your login credentials and for all activity under your Account.</li>
        <li>You must notify us promptly at <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a> of any unauthorised use or security breach.</li>
      </ul>

      <h2>5. The Service</h2>
      <p>
        {LEGAL.brand} provides AI-driven search, Answer Engine Optimization (AEO) and Generative Engine
        Optimization (GEO) intelligence. This includes crawling and analysing Your Website, scoring its
        AI-readiness, tracking visibility across supported AI answer engines, generating content
        recommendations, and producing AI-assisted content. Features, limits, and supported engines depend on
        your plan and may change over time.
      </p>
      <p>
        <strong>No results guarantee.</strong> Search rankings, AI citations, and visibility outcomes depend on
        many factors outside our control (search engines, AI providers, your implementation, competition, and
        algorithm changes). We do <strong>not</strong> warrant or guarantee any specific ranking, traffic,
        citation, revenue, or business result.
      </p>

      <h2>6. Authorisation to analyse Your Website</h2>
      <p>
        You represent and warrant that you own, or are otherwise authorised to submit and analyse, every
        website and domain you add to the Service, and that doing so does not violate any third party’s rights
        or any applicable law or website terms. You are solely responsible for any website you submit.
      </p>

      <h2>7. Plans, billing &amp; taxes</h2>
      <ul>
        <li>Paid plans are billed in Indian Rupees (₹) through our payment partner, <strong>Razorpay</strong>. We do not store your full card or banking details.</li>
        <li>All prices are <strong>exclusive of taxes</strong>. <strong>18% GST</strong> (and any other applicable taxes) is added at checkout; you will see the full breakdown (base + GST = total payable) before paying.</li>
        <li><strong>Subscriptions auto-renew</strong> at the end of each billing cycle (monthly or annual) at the then-current price, unless cancelled before renewal. By subscribing, you authorise recurring charges via Razorpay until you cancel.</li>
        <li>One-time products (such as an Audit report) are charged once and are not recurring.</li>
        <li>We may change prices or plan features; changes apply to future billing cycles and we will give reasonable notice where required.</li>
      </ul>
      <p>
        Cancellations and refunds are governed by our <a href="/refund-policy">Cancellation &amp; Refund Policy</a>.
      </p>

      <h2>8. Free and trial offerings</h2>
      <p>
        We may offer a free teaser audit or free-tier features. These are provided “as is”, may be limited or
        rate-controlled, and may be modified or withdrawn at any time without notice. We may run certain
        cost-bearing features (such as AI Visibility) only once or on a limited basis for free accounts.
      </p>

      <h2>9. Acceptable use</h2>
      <p>You agree not to:</p>
      <ul>
        <li>Use the Service for any unlawful, infringing, deceptive, or harmful purpose;</li>
        <li>Submit websites you do not own or are not authorised to analyse;</li>
        <li>Reverse-engineer, scrape, resell, sublicense, or create derivative platforms from the Service except as expressly permitted;</li>
        <li>Circumvent plan limits, billing, security, or access controls (including admin areas);</li>
        <li>Upload malware, attempt unauthorised access, or disrupt the Service or its infrastructure;</li>
        <li>Use the Service to generate content that is illegal, defamatory, infringing, or that you are not entitled to publish.</li>
      </ul>
      <p>We may suspend or terminate Accounts that violate this section.</p>

      <h2>10. AI-generated content</h2>
      <p>
        Parts of the Output are produced using artificial intelligence and third-party AI models. AI Output may
        be inaccurate, incomplete, or outdated and must be <strong>independently reviewed and edited by you</strong>
        before publication or reliance. You are solely responsible for how you use the Output, including ensuring
        it is accurate, non-infringing, and compliant with applicable laws. As between you and us, you own the
        final Output you generate for Your Website, subject to your compliance with these Terms and the terms of
        the underlying AI providers.
      </p>

      <h2>11. Intellectual property</h2>
      <p>
        The Platform, including its software, design, models, scoring methodology, and branding, is owned by
        {' '}{LEGAL.brand} and protected by intellectual property laws. We grant you a limited, non-exclusive,
        non-transferable, revocable licence to use the Service for your internal business purposes during your
        subscription. You retain ownership of the data and content you submit (“Your Data”), and you grant us a
        licence to host, process, and analyse Your Data to provide the Service.
      </p>

      <h2>12. Third-party services</h2>
      <p>
        The Service relies on third-party providers, including payment processing (Razorpay), AI models (such as
        OpenAI and Google Gemini), data providers (such as DataForSEO), email delivery, and optional Google
        Search Console integration. Your use of those features may also be subject to the relevant third party’s
        terms. We are not responsible for third-party services, and their availability may affect the Service.
      </p>

      <h2>13. Suspension &amp; termination</h2>
      <p>
        You may cancel your Subscription at any time as described in the{' '}
        <a href="/refund-policy">Cancellation &amp; Refund Policy</a>. We may suspend or terminate your access
        for breach of these Terms, non-payment, suspected fraud or abuse, or as required by law. On termination,
        your right to use the Service ends; certain provisions (including payment, IP, disclaimers, and liability)
        survive.
      </p>

      <h2>14. Disclaimers</h2>
      <p>
        The Service is provided on an <strong>“as is” and “as available”</strong> basis without warranties of any
        kind, whether express or implied, including fitness for a particular purpose, accuracy, non-infringement,
        or uninterrupted/error-free operation. We do not warrant any particular SEO, ranking, traffic, or
        AI-visibility outcome.
      </p>

      <h2>15. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, {LEGAL.brand} and its officers, employees, and partners shall not
        be liable for any indirect, incidental, special, consequential, or punitive damages, or for loss of
        profits, revenue, data, or goodwill. Our total aggregate liability arising out of or relating to the
        Service shall not exceed the amount you actually paid to us for the Service in the
        <strong> three (3) months</strong> preceding the event giving rise to the claim.
      </p>

      <h2>16. Indemnification</h2>
      <p>
        You agree to indemnify and hold harmless {LEGAL.brand} from any claims, damages, liabilities, and
        expenses arising out of your use of the Service, Your Data, any website you submit, your Output, or your
        breach of these Terms or any law.
      </p>

      <h2>17. Changes to the Service or Terms</h2>
      <p>
        We may modify the Service or these Terms from time to time. Material changes will be notified by updating
        the “Last updated” date and, where appropriate, by email or in-product notice. Continued use after
        changes take effect constitutes acceptance.
      </p>

      <h2>18. Governing law &amp; jurisdiction</h2>
      <p>
        These Terms are governed by the laws of {LEGAL.jurisdiction}. Subject to applicable law, the courts at
        {' '}{LEGAL.governingCity} shall have exclusive jurisdiction over any dispute arising out of or relating
        to these Terms or the Service.
      </p>

      <h2>19. Grievance &amp; contact</h2>
      <p>
        For any questions, complaints, or grievances regarding these Terms or the Service, contact:
      </p>
      <p>
        <strong>{LEGAL.entity}</strong><br />
        Grievance Officer: {LEGAL.grievanceOfficer}<br />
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
