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

/** Stable @id for a person, referenced from every article they wrote. */
const personId = (slug: string) => `${SITE_URL}/#person-${slug}`;

const HOME_FAQS = [
  {
    question: 'What is Answer Engine Optimization (AEO)?',
    answer:
      'Answer Engine Optimization means setting up your website so AI assistants such as ChatGPT, Perplexity, Gemini and Google AI Overviews can pull an answer from it and name you as the source. Normal SEO competes for a click on a link. AEO competes to be the website an AI quotes inside its answer.',
  },
  {
    question: 'How is AEO different from SEO?',
    answer:
      'SEO gets a page ranked in a list of links. AEO gets a passage quoted inside a generated answer. So the thing you optimise changes from the page to the section, and winning changes from a click to being named as a source. The two share most of the technical basics but differ on content structure, structured data and getting mentioned elsewhere.',
  },
  {
    question: 'How does OPSYRA measure AI visibility?',
    answer:
      'OPSYRA builds a fixed set of up to 18 buyer questions for your business, asks them to live AI engines including Perplexity and ChatGPT, and records whether your website was quoted, in what position, and which websites were quoted instead. Nothing is estimated. Every number comes from a real answer an engine gave.',
  },
  {
    question: 'How much does OPSYRA cost?',
    answer:
      'OPSYRA starts at 1,499 rupees a month for a full audit of one website. Starter and Growth add missing topic analysis, the 12 week publishing plan and article generation. Prices include GST and are billed in Indian rupees.',
  },
];

/** Static marketing and legal routes. */
const staticRoutes: SeoMeta[] = [
  {
    path: '/',
    title: 'OPSYRA: AI SEO & Answer Engine Optimization (AEO) Platform',
    description:
      'See how easily AI can quote each of your pages, find out whether ChatGPT and Perplexity actually name you, and get a 12 week plan to fix the gap.',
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
      'OPSYRA pricing in INR, GST inclusive. Audit from Rs 1,499/mo, Starter Rs 3,499, Growth Rs 8,499, plus agency plans. See what each tier unlocks.',
    keywords: 'OPSYRA pricing, AEO tool pricing, AI SEO tool cost India, answer engine optimization pricing',
    changefreq: 'monthly',
    priority: '0.8',
    schema: [
      breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Pricing', path: '/pricing' }]),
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
