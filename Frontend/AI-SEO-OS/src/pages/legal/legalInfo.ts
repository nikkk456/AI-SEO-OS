/**
 * Company and legal details used by the legal pages. Edit them here, in one
 * place. Items marked TODO must be replaced with your registered details.
 */
import { SUPPORT_EMAIL } from '../_shared';

export const LEGAL = {
  brand: 'OPSYRA',
  /** Registered legal entity name (e.g. "Opsyra Technologies Pvt. Ltd."). */
  entity: 'OPSYRA',                         // TODO: replace with registered legal name
  /** Registered place of business, required by Razorpay and the IT Rules. */
  address: '57A near chetna hospital rajeev colony, Gurgaon, Haryana 122001', // TODO
  email: SUPPORT_EMAIL,
  /** Person/role handling grievances (IT Rules, 2011 / DPDP). */
  grievanceOfficer: 'Nikhil Mishra', // TODO
  jurisdiction: 'India',
  /** City whose courts have exclusive jurisdiction. */
  governingCity: 'Gurgaon, Haryana',           // TODO
  site: 'https://opsyra.in',
  effectiveDate: '19 June 2026',
} as const;
