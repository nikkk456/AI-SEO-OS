/**
 * Contact details shared by the public pages. The old PageNav / PageFooter /
 * SHARED_CSS lived here; every public page now uses components/SiteKit
 * (SiteNav, SiteFooter and the shared stylesheet) instead.
 */

/** Support email: shown on the contact page and linked from the footer. */
export const SUPPORT_EMAIL = 'support@opsyra.in';

/**
 * Official profiles. These are the same URLs listed in the Organization
 * `sameAs` array, and they have to match exactly: entity resolution works by
 * corroboration, so a profile claimed in schema but absent from the page (or
 * spelled differently) weakens the claim instead of supporting it.
 */
export const SOCIAL_LINKS = [
  { label: 'LinkedIn',  href: 'https://www.linkedin.com/company/opsyra/' },
  { label: 'X',         href: 'https://x.com/opsyraai' },
  { label: 'Instagram', href: 'https://www.instagram.com/opsyra.in' },
  { label: 'Facebook',  href: 'https://www.facebook.com/profile.php?id=61591154635569' },
] as const;
