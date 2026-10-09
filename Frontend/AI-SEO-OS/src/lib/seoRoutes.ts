/**
 * seoRoutes.ts — per-route metadata for every public URL.
 *
 * Both the prerender step and the sitemap generator read this list, so a page
 * can never be prerendered without a canonical or land in the sitemap without
 * a title. Adding a public route means adding it here.
 */
import {
  SITE_URL, WEBSITE_ID, ORGANIZATION_ID, absolute, breadcrumbSchema, faqSchema, softwareSchema,
  organizationSchema, AUTHOR, type SeoMeta,
} from './seo';
import { posts } from './blog';
import { solutions } from './solutions';
import { authors, authorByName } from './authors';
// Rendered visibly on the homepage too: one source, so markup matches content.
import { HOME_FAQS } from './homeFaqs';
import { PRICING_FAQS } from './pricingFaqs';

/** Stable @id for a person, referenced from every article they wrote. */
const personId = (slug: string) => `${SITE_URL}/#person-${slug}`;

/** Static marketing and legal routes. */
const staticRoutes: SeoMeta[] = [
  {
    path: '/',
    title: 'OPSYRA: AI SEO & Answer Engine Optimization (AEO) Platform',
    description:
      'OPSYRA checks if ChatGPT, Gemini and Perplexity recommend your business, fixes your pages and writes the content. Free audit, plans from ₹1,499/mo.',
    keywords:
      'AEO platform, answer engine optimization, generative engine optimization, AI SEO tool, AI visibility tracking, ChatGPT SEO, Perplexity SEO, Google AI Overviews',
    changefreq: 'weekly',
    priority: '1.0',
    schema: [softwareSchema, faqSchema(HOME_FAQS)],
  },
  {
    path: '/pricing',
    title: 'Pricing: AEO & AI SEO Plans from Rs 1,499/month | OPSYRA',
    description:
      'OPSYRA pricing in rupees: free audit, Audit ₹1,499/mo, Starter ₹3,499, Growth ₹8,499 and agency plans, all plus GST. See what each plan includes.',
    keywords: 'OPSYRA pricing, AEO tool pricing, AI SEO tool cost India, answer engine optimization pricing',
    changefreq: 'monthly',
    priority: '0.8',
    schema: [
      breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Pricing', path: '/pricing' }]),
      // Rendered visibly on /pricing from the same array.
      faqSchema(PRICING_FAQS),
    ],
  },
  {
    path: '/about',
    title: 'About OPSYRA: Who Builds It and Why',
    description:
      'OPSYRA is an AI SEO and Answer Engine Optimization platform built by Nikhil Mishra. What the product measures, the thesis behind it, and how to get in touch.',
    keywords: 'about OPSYRA, Nikhil Mishra, OPSYRA founder, AEO platform India',
    changefreq: 'monthly',
    priority: '0.7',
    schema: [
      breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'About', path: '/about' }]),
      {
        '@type': 'Person',
        '@id': `${SITE_URL}/about#person`,
        name: AUTHOR.name,
        jobTitle: AUTHOR.jobTitle,
        url: AUTHOR.url,
        worksFor: { '@id': `${SITE_URL}/#organization` },
        knowsAbout: [
          'Answer Engine Optimization',
          'Generative Engine Optimization',
          'Technical SEO',
          'Structured data',
        ],
        sameAs: [...AUTHOR.sameAs],
      },
      { ...organizationSchema, '@id': `${SITE_URL}/about#org-detail` },
    ],
  },
  {
    path: '/blog',
    title: 'AEO & AI Search Blog | OPSYRA',
    description:
      'Practical writing on Answer Engine Optimization, AI Overviews, GEO and technical SEO, tested against real crawler behaviour rather than guesswork.',
    keywords: 'AEO blog, answer engine optimization guide, GEO blog, AI search optimization, AI SEO articles',
    changefreq: 'weekly',
    priority: '0.9',
    schema: [
      breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Blog', path: '/blog' }]),
      {
        '@type': 'Blog',
        '@id': `${SITE_URL}/blog#blog`,
        name: 'The OPSYRA Blog',
        url: absolute('/blog'),
        publisher: { '@id': `${SITE_URL}/#organization` },
        description:
          'Field notes on Answer Engine Optimization, AI Overviews and technical SEO.',
      },
    ],
  },
  {
    path: '/contact',
    title: 'Contact OPSYRA: Talk to the Team',
    description:
      'Get in touch with OPSYRA about the platform, agency plans, or a question about your own AI search visibility. Email support@opsyra.in.',
    changefreq: 'yearly',
    priority: '0.5',
    schema: [
      breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Contact', path: '/contact' }]),
      {
        '@type': 'ContactPage',
        '@id': `${SITE_URL}/contact#page`,
        url: absolute('/contact'),
        about: { '@id': `${SITE_URL}/#organization` },
      },
    ],
  },
  {
    path: '/terms',
    title: 'Terms & Conditions | OPSYRA',
    description: 'The terms governing use of the OPSYRA platform and its subscription plans.',
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: '/privacy',
    title: 'Privacy Policy | OPSYRA',
    description: 'How OPSYRA collects, stores and processes data from your account and the websites you analyse.',
    changefreq: 'yearly',
    priority: '0.3',
  },
  {
    path: '/refund-policy',
    title: 'Cancellation & Refund Policy | OPSYRA',
    description: 'How OPSYRA handles subscription cancellations, billing periods and refund requests.',
    changefreq: 'yearly',
    priority: '0.3',
  },
];

/** One SeoMeta per published article, derived from its frontmatter. */
const blogRoutes: SeoMeta[] = posts.map(post => {
  const url = absolute(`/blog/${post.slug}`);
  const article: Record<string, unknown> = {
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    headline: post.title,
    description: post.description,
    url,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    datePublished: post.datePublished,
    dateModified: post.dateModified,
    author: authorByName(post.author)
      ? {
          '@type': 'Person',
          '@id': personId(authorByName(post.author)!.slug),
          name: post.author,
          url: absolute(`/authors/${authorByName(post.author)!.slug}`),
        }
      : { '@type': 'Person', name: post.author },
    publisher: { '@id': `${SITE_URL}/#organization` },
    image: `${SITE_URL}/Logo.png`,
    inLanguage: 'en',
    keywords: post.keywords.join(', '),
    articleSection: post.category,
    wordCount: post.body.trim().split(/\s+/).length,
    isPartOf: { '@id': `${SITE_URL}/blog#blog` },
  };

  return {
    path: `/blog/${post.slug}`,
    title: `${post.seoTitle ?? post.title} | OPSYRA`,
    description: post.description,
    keywords: post.keywords.join(', '),
    ogType: 'article' as const,
    changefreq: 'monthly' as const,
    priority: '0.8',
    lastmod: post.dateModified,
    schema: [
      article,
      breadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/blog' },
        { name: post.title, path: `/blog/${post.slug}` },
      ]),
      ...(post.faqs.length ? [faqSchema(post.faqs)] : []),
    ],
  };
});

/**
 * Category landing pages served at the root (/ai-visibility-tracker, …).
 *
 * These carry WebPage + FAQPage rather than BlogPosting: they are product pages
 * targeting a category term, not dated editorial, and marking them as articles
 * would misrepresent them. Priority is 0.9 — above articles, below the homepage.
 */
const solutionRoutes: SeoMeta[] = solutions.map(page => {
  const url = absolute(`/${page.slug}`);
  return {
    path: `/${page.slug}`,
    title: page.seoTitle ?? page.title,
    description: page.description,
    keywords: page.keywords.join(', '),
    changefreq: 'monthly' as const,
    priority: '0.9',
    lastmod: page.dateModified,
    schema: [
      {
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        url,
        name: page.title,
        description: page.description,
        isPartOf: { '@id': WEBSITE_ID },
        about: { '@id': `${SITE_URL}/#software` },
        primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE_URL}/Logo.png` },
        dateModified: page.dateModified,
        inLanguage: 'en',
      },
      softwareSchema,
      breadcrumbSchema([
        { name: 'Home', path: '/' },
        { name: page.title, path: `/${page.slug}` },
      ]),
      ...(page.faqs.length ? [faqSchema(page.faqs)] : []),
    ],
  };
});

/**
 * One page per author. ProfilePage + Person, with the Person given a stable
 * @id that every article's `author` node references — so "who wrote this" is an
 * explicit edge in the graph rather than a name string an engine has to match.
 */
const authorRoutes: SeoMeta[] = authors.map(author => ({
  path: `/authors/${author.slug}`,
  title: `${author.name}, ${author.role} at OPSYRA`,
  description: author.short,
  keywords: [author.name, 'OPSYRA', ...author.expertise].join(', '),
  changefreq: 'monthly' as const,
  priority: '0.6',
  schema: [
    breadcrumbSchema([
      { name: 'Home', path: '/' },
      { name: 'About', path: '/about' },
      { name: author.name, path: `/authors/${author.slug}` },
    ]),
    {
      '@type': 'ProfilePage',
      '@id': `${absolute(`/authors/${author.slug}`)}#profile`,
      url: absolute(`/authors/${author.slug}`),
      mainEntity: { '@id': personId(author.slug) },
      isPartOf: { '@id': WEBSITE_ID },
    },
    {
      '@type': 'Person',
      '@id': personId(author.slug),
      name: author.name,
      jobTitle: author.role,
      url: absolute(`/authors/${author.slug}`),
      worksFor: { '@id': ORGANIZATION_ID },
      description: author.short,
      knowsAbout: author.expertise,
      knowsLanguage: author.languages.map(l => l.name),
      sameAs: [author.linkedin, ...(author.sameAs ?? [])],
    },
  ],
}));

export const seoRoutes: SeoMeta[] = [
  ...staticRoutes, ...solutionRoutes, ...authorRoutes, ...blogRoutes,
];

const byPath = new Map(seoRoutes.map(r => [r.path, r]));

export function seoFor(path: string): SeoMeta | undefined {
  // Tolerate a trailing slash from a pasted or prerendered URL.
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return byPath.get(clean);
}
