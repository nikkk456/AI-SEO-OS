/**
 * homeFaqs.ts: the homepage FAQ.
 *
 * One array feeds both the visible FAQ on "/" and the FAQPage JSON-LD that
 * seoRoutes.ts emits for it. The schema used to list four questions the page
 * never showed; Google requires FAQ markup to match visible content, and answer
 * engines lift these answers word for word, so the two must not be able to drift.
 *
 * Editing rules, same as the rest of the public copy: answer in the first
 * sentence, name OPSYRA, plain English, no em dashes. Prices come from
 * lib/plans.ts and are EXCLUSIVE of 18% GST, which checkout adds on top.
 */
import type { Faq } from './markdownContent';
import { PLAN_TIERS } from './plans';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const monthly = (id: string) => inr(PLAN_TIERS.find(t => t.id === id)?.monthly ?? 0);

export const HOME_FAQS: Faq[] = [
  {
    question: 'What is OPSYRA?',
    answer:
      'OPSYRA is an Answer Engine Optimization (AEO) platform that helps businesses get mentioned and recommended in AI answers from ChatGPT, Gemini, Perplexity and Google. It checks whether those AI assistants mention your website when customers ask buying questions, scores every page for how easily AI can quote it, writes the content you are missing, and checks again every week to show what changed. It is built in India and billed in rupees.',
  },
  {
    question: 'What is Answer Engine Optimization (AEO)?',
    answer:
      'Answer Engine Optimization, or AEO, is the work of getting your business quoted inside the answers AI assistants write, such as ChatGPT replies and Google AI Overviews, instead of only ranking in a list of links. It is also called Generative Engine Optimization (GEO). The goal is simple: when a customer asks an AI assistant a question in your category, your business is one of the sources it names.',
  },
  {
    question: 'How is AEO different from SEO?',
    answer:
      'SEO helps a page rank in a list of search results so people click on it. AEO helps your business get named inside the answer an AI assistant writes, where many people never click at all. You still need the SEO basics, because AI assistants rely on pages they can find and trust, but AEO adds new work: answering questions directly, clear page structure, and getting mentioned on the websites AI already trusts.',
  },
  {
    question: 'Which AI assistants does OPSYRA check?',
    answer:
      'OPSYRA asks your buyers\' questions to ChatGPT Search, Perplexity and Google\'s Gemini, and records whether your website was mentioned, where it appeared, and which websites were mentioned instead. The page fixes it recommends also help with Google AI Overviews and Microsoft Copilot, because they reward the same things: direct answers, clear structure and trusted sources.',
  },
  {
    question: 'How much does OPSYRA cost?',
    answer:
      `OPSYRA has a free audit that needs no card. Paid plans start at ${monthly('audit')} a month for a full audit of one website, then ${monthly('starter')} a month for Starter and ${monthly('pro')} a month for Growth, which covers all three AI engines and writes 20 articles a month. Prices are in Indian rupees plus 18% GST, and paying yearly saves 20%. Agency plans cover 10 to 60 client websites.`,
  },
  {
    question: 'Is OPSYRA cheaper than Profound and other AEO tools?',
    answer:
      `Yes, for the same kind of work. Profound's $99 starter plan covers ChatGPT only, and its $399 plan for three AI engines is about ₹35,000 a month before GST and card fees. OPSYRA Growth covers three AI engines for ${monthly('pro')} a month plus GST, and also scores every page, plans your content and writes the articles. Profound is still the better choice for large companies that need SOC 2 or single sign-on.`,
  },
  {
    question: 'Do I need technical skills to use OPSYRA?',
    answer:
      'No. You only need your website address. There is nothing to install and no code to add. OPSYRA explains every problem in plain English with an example you can copy, and on the Starter and Growth plans it writes the articles for you, so a founder or marketer can act on it without hiring an SEO specialist.',
  },
  {
    question: 'Can OPSYRA guarantee that ChatGPT will recommend my business?',
    answer:
      'No, and no honest tool can. AI assistants decide what to quote based on your content, your reputation and what other websites say about you. OPSYRA makes your pages easy for AI to quote, shows you which websites AI trusts in your category, and measures every week whether you are being mentioned, so you see real progress instead of guessing.',
  },
  {
    question: 'How long does it take to see results?',
    answer:
      'Technical fixes, like making your website readable to AI, can show up within days to a few weeks. New content and mentions on other websites usually take two to four months, because AI assistants need time to find and trust them. OPSYRA asks the same questions every week, so you can see the change as it happens.',
  },
  {
    question: 'Is there a free plan?',
    answer:
      'Yes. The OPSYRA free audit costs nothing and needs no card. It checks whether AI assistants mention your business, gives you an overall AI readiness score, and lists the top five pages to fix. You can upgrade any time for the full page by page report and a content plan.',
  },
];
