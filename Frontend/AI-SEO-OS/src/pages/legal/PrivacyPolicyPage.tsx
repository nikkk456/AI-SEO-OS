/**
 * Privacy Policy: public legal page (/privacy).
 * Aligned to India's DPDP Act, 2023 and the IT (SPDI) Rules, 2011 for an
 * India-based SaaS acting as a Data Fiduciary. Review with a legal professional.
 */
import { LegalLayout } from './LegalLayout';
import { LEGAL } from './legalInfo';

export default function PrivacyPolicyPage() {
  return (
    <LegalLayout
      tag="Legal"
      title="Privacy Policy"
      intro={`This Privacy Policy explains what personal data ${LEGAL.brand} collects, why we collect it, how we use and protect it, and the rights you have over it.`}
    >
      <h2>1. Who we are</h2>
      <p>
        <strong>{LEGAL.entity}</strong> (“{LEGAL.brand}”, “we”, “us”, “our”) operates the platform at{' '}
        <a href={LEGAL.site}>{LEGAL.site}</a>. For the personal data we process about our account holders and
        website visitors, we act as the <strong>Data Fiduciary</strong> under India’s Digital Personal Data
        Protection Act, 2023 (“DPDP Act”). This Policy should be read together with our{' '}
        <a href="/terms">Terms &amp; Conditions</a>.
      </p>

      <h2>2. Information we collect</h2>
      <h3>a. Information you provide</h3>
      <ul>
        <li><strong>Account data</strong>: your name and business email address (verified by OTP).</li>
        <li><strong>Billing data</strong>: plan selection and billing details. Payments are processed by Razorpay; we receive transaction status and limited metadata, <strong>not</strong> your full card/bank details.</li>
        <li><strong>Website data you submit</strong>: the domains/URLs you add for analysis and any settings you configure.</li>
        <li><strong>Communications</strong>: messages you send us (e.g. support or contact requests).</li>
      </ul>
      <h3>b. Information we collect automatically</h3>
      <ul>
        <li><strong>Crawled content</strong>: publicly available page content and metadata from the websites you submit, gathered to perform audits and analysis.</li>
        <li><strong>Usage &amp; device data</strong>: log data, IP address, browser/device type, and how you interact with the Platform.</li>
        <li><strong>Cookies &amp; similar technologies</strong>: used for authentication, preferences (e.g. theme), and to keep the Service secure and working.</li>
        <li><strong>Push subscriptions</strong>: if you opt in, the web-push token needed to send you notifications.</li>
      </ul>
      <h3>c. Information from third parties</h3>
      <ul>
        <li><strong>Google Search Console</strong>: if you connect it, we access the search-performance data you authorise via OAuth. You can revoke this access at any time.</li>
        <li><strong>Payment partner</strong>: transaction confirmations from Razorpay.</li>
      </ul>

      <h2>3. Why we use your data (purposes)</h2>
      <ul>
        <li>To create and manage your Account and verify your identity;</li>
        <li>To provide the Service: crawl, audit, score, analyse, track AI visibility, and generate recommendations and content;</li>
        <li>To process payments, subscriptions, renewals, and invoices (with GST);</li>
        <li>To send service messages, security alerts, and (where you opt in) product notifications;</li>
        <li>To provide customer support and respond to your requests;</li>
        <li>To maintain security, prevent fraud and abuse, and debug issues;</li>
        <li>To comply with legal obligations and enforce our Terms.</li>
      </ul>

      <h2>4. Legal basis &amp; consent</h2>
      <p>
        We process personal data based on your <strong>consent</strong> (given at sign-up and when you enable
        specific features), to <strong>perform our contract</strong> with you, to meet <strong>legal
        obligations</strong>, and for our <strong>legitimate interests</strong> in operating and securing the
        Service. Where processing relies on consent, you may withdraw it at any time (see “Your rights”);
        withdrawal does not affect processing already carried out.
      </p>

      <h2>5. Cookies</h2>
      <p>
        We use strictly necessary cookies for login and security, and functional cookies to remember your
        preferences. You can control cookies through your browser settings, but disabling essential cookies may
        prevent the Service from working correctly.
      </p>

      <h2>6. Service providers &amp; sub-processors</h2>
      <p>
        We share personal data only with trusted service providers who help us run the Service, under
        appropriate confidentiality and data-protection obligations. These include:
      </p>
      <ul>
        <li><strong>Razorpay</strong>: payment processing;</li>
        <li><strong>OpenAI</strong> and <strong>Google (Gemini)</strong>: AI model processing for analysis and content generation;</li>
        <li><strong>DataForSEO</strong>: search and keyword data;</li>
        <li><strong>Email/notification providers</strong>: transactional email (e.g. OTP, welcome, alerts) and web push;</li>
        <li><strong>Cloud hosting &amp; infrastructure</strong>: to host and operate the Platform.</li>
      </ul>
      <p>
        We <strong>do not sell</strong> your personal data. We may disclose data if required by law, to protect
        our rights, or in connection with a business transfer (e.g. merger or acquisition), subject to this Policy.
      </p>

      <h2>7. International data transfers</h2>
      <p>
        Some of our service providers (such as certain AI providers) may process data on servers located outside
        India. Where data is transferred internationally, we take reasonable steps to ensure it is handled in
        line with applicable law and this Policy.
      </p>

      <h2>8. Data retention</h2>
      <p>
        We retain personal data only for as long as necessary to provide the Service, comply with legal,
        tax, and accounting obligations, resolve disputes, and enforce our agreements. When data is no longer
        required, we delete or anonymise it. You may request deletion of your Account data as described below.
      </p>

      <h2>9. Data security</h2>
      <p>
        We implement reasonable technical and organisational safeguards, including encryption in transit,
        access controls, and secure authentication, to protect personal data against unauthorised access,
        alteration, disclosure, or destruction. No method of transmission or storage is 100% secure, but we work
        to protect your information and will notify affected users and authorities of a personal-data breach as
        required by law.
      </p>

      <h2>10. Your rights</h2>
      <p>Subject to applicable law (including the DPDP Act), you have the right to:</p>
      <ul>
        <li><strong>Access</strong> a summary of the personal data we process about you;</li>
        <li><strong>Correct, complete, or update</strong> inaccurate or incomplete data;</li>
        <li><strong>Erase</strong> your personal data where it is no longer required;</li>
        <li><strong>Withdraw consent</strong> for processing that relies on it;</li>
        <li><strong>Nominate</strong> another individual to exercise your rights in the event of death or incapacity;</li>
        <li><strong>Grievance redressal</strong>: raise a complaint with us and, if unresolved, with the Data Protection Board of India.</li>
      </ul>
      <p>
        To exercise any of these rights, email us at <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>. We may
        need to verify your identity before acting on a request.
      </p>

      <h2>11. Children</h2>
      <p>
        The Service is intended for businesses and users aged 18 and above. We do not knowingly collect personal
        data from children. If you believe a child has provided us data, contact us so we can delete it.
      </p>

      <h2>12. Changes to this Policy</h2>
      <p>
        We may update this Privacy Policy from time to time. The “Last updated” date reflects the latest
        revision, and material changes will be communicated where appropriate. Continued use of the Service after
        changes take effect constitutes acceptance.
      </p>

      <h2>13. Grievance Officer &amp; contact</h2>
      <p>
        In accordance with the DPDP Act and the Information Technology Act, 2000 and rules thereunder, our
        Grievance Officer can be reached at:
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
