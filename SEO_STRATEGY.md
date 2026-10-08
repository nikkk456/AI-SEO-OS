# OPSYRA — Search & AI Visibility Strategy

> **Owner:** Nikhil Mishra
> **Started:** 24 September 2026
> **Status:** Phase 1 (technical foundation) built, awaiting deploy
> **Domain:** opsyra.in

---

## The situation, measured

A search for **OPSYRA** on Google returns *"These are results for OPSTRA"* — the brand does not exist as an entity. That is a symptom, not the disease. Three measurements taken on 24 September 2026 explain it:

| Check | Result |
|---|---|
| `curl -A "GPTBot/1.0" https://opsyra.in/pricing` → body text | **0 bytes** |
| Canonical tag on `/pricing`, `/aeo-geo`, `/contact` | **all `https://opsyra.in/`** |
| `https://opsyra.in/this-page-does-not-exist-12345` | **HTTP 200** |
| Internal `<a href>` links in nav and footer | **0** |
| Third-party mentions of "OPSYRA" in AEO listicles | **0** |

Read together: the site was unreadable to AI crawlers, told Google that six of its seven pages were duplicates of the homepage, returned success for every nonsense URL, had no internal link graph, and had no external corroboration for its name.

Nothing about content strategy mattered until those were fixed.

---

## Phase 1 — Technical foundation ✅ BUILT

*Status: complete in the working tree, not yet deployed. See "Deploying" below.*

### What changed

**Prerendering.** The Vite build now emits one real HTML file per public route (`scripts/prerender.mjs`). A second SSR bundle (`src/entry-ssg.tsx`) renders only the public marketing pages — deliberately excluding the auth and admin providers — and the output is injected into the template.

| Page | Crawler-visible text, before → after |
|---|---|
| `/` | 0 → 24,859 chars |
| `/pricing` | 0 → 18,326 chars |
| `/aeo-geo` | 0 → 13,583 chars |
| `/blog/what-is-answer-engine-optimization` | n/a → 11,816 chars |

**Per-route metadata.** `src/lib/seoRoutes.ts` is now the single registry for every public URL's title, description, canonical, Open Graph and JSON-LD. The prerender bakes it into `<head>`; the `<Seo />` component re-applies it after client-side navigation. Every page now has a correct self-referencing canonical.

**Structured data.** One `@graph` per page with cross-referenced `@id`s: `Organization` (with `alternateName` and `sameAs` for entity disambiguation), `WebSite`, `SoftwareApplication`, plus `BlogPosting`, `BreadcrumbList` and `FAQPage` where relevant. FAQ schema is parsed from each article's own visible `## FAQ` section, so markup and content physically cannot drift.

**Internal link graph.** Nav and footer were `<button onClick>` and `<div onClick>` — invisible to crawlers. Now real anchors via `<Link>`. An article page carries ~25 internal links where it previously had zero.

**Serving layer** (`deploy/nginx-opsyra.conf`): directory-index serving for prerendered routes, a genuine 404 instead of blanket HTTP 200, `robots.txt` / `llms.txt` / `sitemap.xml` served as real files, and app routes (`/dashboard`, `/auth`, `/admin`, …) served a separate **empty noindex shell** so signed-in users never see a flash of marketing copy.

**Crawler files.** `llms.txt` generated from the route registry (it previously returned the HTML shell with a 200). `robots.txt` explicitly allows the 15 answer-engine user agents, with a comment recording why. Sitemap regenerated from the same registry with honest `lastmod`.

**Regression guard.** The build prints a warning for any route that renders under 500 characters, has no description, or has a title or description long enough to truncate in search results. A page that silently stops rendering will show up in the deploy log.

### Content shipped

Five articles, ~1,600–2,200 words each, all with answer-first openings, question-shaped H2s with anchor ids, visible author bylines and FAQ sections that feed `FAQPage` schema:

| Article | Targets |
|---|---|
| `what-is-answer-engine-optimization` | "what is AEO" — the definitional pillar |
| `aeo-vs-seo` | "AEO vs SEO" — high-volume comparison |
| `javascript-sites-invisible-to-ai-crawlers` | "GPTBot javascript", "React AI SEO" — **contains original data; the link-bait piece** |
| `how-to-check-if-ai-cites-your-site` | "track ChatGPT citations" — maps directly to the product |
| `schema-markup-for-ai-search` | "schema for AI search" — reference/utility content |
| `llms-txt-explained` | "llms.txt" — low competition, rising demand |

Plus `/about`, built specifically as the brand-entity anchor: it states what OPSYRA is, spells the name out, explicitly disambiguates it from Opstra, and carries `Person` + `Organization` schema.

---

## The strategic read

**Do not compete head-on for "best AEO tools" this year.** That SERP is held by funded incumbents — Profound, Scrunch, Peec, AthenaHQ, Semrush, Ahrefs — and the AI answers for it are synthesised from listicles on airops.com, tryprofound.com, nogood.io and aimultiple.com. You cannot out-rank that from a standing start.

Three positions are actually winnable:

**1. The technical long tail.** "Why can't GPTBot see my React site", "does llms.txt work", "schema for AI overviews". Low competition, high intent, and answer engines *need* a citable source for them. This is where the article set is aimed.

**2. India + price.** Every incumbent prices in USD at enterprise rates. OPSYRA starts at ₹1,499. "AEO tool India", "affordable AI visibility tracking", "answer engine optimization pricing" are uncontested and commercially qualified.

**3. Measured vs. estimated.** Most competitors score on-page readiness and call it AI visibility. OPSYRA runs live query panels and records actual citations. That is a real, defensible product difference and it should be the spine of the positioning.

---

## Phase 2 — Off-page (⚠️ the part that actually decides commercial visibility)

**This is not optional, and I cannot do it for you.** When an AI engine answers "best AEO tools", it reads listicles and forums — not vendor homepages. On-page work makes you *citable*. Only this makes you *cited*.

Ordered by leverage:

### 2.1 Fix the entity problem (week 1–2)
The `sameAs` block claims LinkedIn, X, Instagram and Facebook. All four are now
linked in the site footer too — entity resolution works by corroboration, so a
profile claimed in schema but absent from the page weakens the claim. Keep the
company description **word-for-word identical** across all four profiles and
`/about`. Inconsistent descriptions actively prevent resolution.

### 2.2 Directories — corrected for an India-first target

My earlier advice said G2 and Capterra. **That was US-centric and you were right
to push back.** The corrected read:

| Platform | Worth it for India? | Why |
|---|---|---|
| **G2** | ⚠️ Yes, but not first | Indian buyer traffic is thin, BUT AI engines cite g2.com heavily worldwide. Do it for the *citation*, not the leads. Free listing, ~2 hours. |
| **Capterra** | ❌ Skip for now | Same US skew, weaker AI citation footprint than G2. Revisit if you go global. |
| **Product Hunt** | ✅ **Do this** | Strong Indian founder community, durable high-authority backlink, and PH pages get cited by AI. You're already planning it. |
| **Crunchbase** | ✅ Do this | Free, and a primary entity source Google's Knowledge Graph reads. High value for the OPSYRA→OPSTRA problem specifically. |
| **AlternativeTo / SaaSHub** | ✅ Cheap win | Free, and they rank for "X alternative" queries — which is exactly the intent we now have pages for. |
| **IndiaSaaS / SaaSBoomi community** | ✅ India-specific | Where Indian SaaS buyers and founders actually are. |
| **LinkedIn company page** | ✅ Done | Already complete. |

**Order:** Crunchbase → Product Hunt → AlternativeTo → G2 (citation play only).

The point about G2 is worth being precise about: you are not listing there for
Indian traffic, which will be minimal. You are listing there because when an
answer engine is asked "best AEO tools" it reads g2.com, and a vendor absent
from that page is invisible to that synthesis regardless of geography.

### 2.3 Communities (ongoing)
Reddit (r/SEO, r/bigseo, r/juststart), Indie Hackers, relevant Slack and Discord groups. **Participate, do not promote** — Reddit threads are cited heavily by AI engines, and a promotional post gets removed and helps nothing. Answer questions in your actual area of expertise; mention the product only when it is genuinely the answer.

### 2.4 Original research (month 2–3)
The single strongest link magnet available to you, and you are uniquely positioned for it: **you already run citation panels across engines.** Publish the aggregate. *"We measured 500 sites across ChatGPT, Perplexity and AI Overviews — here is what actually gets cited."*

Nobody else can publish that dataset. It earns links, press and citations simultaneously, and it demonstrates the product rather than describing it.

---

## Phase 3 — Ongoing

- **Publishing cadence:** 2 articles/month minimum. Freshness is weighted harder by answer engines than by classic ranking.
- **Run your own product on opsyra.in weekly.** Dogfooding is both a QA loop and your own measurement.
- **Track the citation leaderboard** — the domains cited instead of you are your real off-page target list, and they will change.
- **Refresh top articles quarterly** and update `dateModified` *only when content genuinely changes*.

---

## Deploying this

The working tree is built and verified but **not committed and not deployed**. To ship:

```bash
# 1. Build (runs tsc, both bundles, prerender, sitemap, llms.txt)
cd Frontend/AI-SEO-OS && npm run build

# 2. Ship dist/ to /var/www/opsyra/dist on the server

# 3. Install the new nginx config — THIS IS REQUIRED.
#    Without it the old SPA fallback serves index.html for every route and
#    all of the prerendering is bypassed.
sudo cp deploy/nginx-opsyra.conf /etc/nginx/sites-available/opsyra.in
sudo nginx -t && sudo systemctl reload nginx
```

> ⚠️ **`deploy/nginx-opsyra.conf` is now the complete post-Certbot file** (port 80, www redirect and the HTTPS site). Copy it over the live file as-is. Do not hand-merge `location` rules into a Certbot-generated block: that drift is what left `www.opsyra.in` serving a duplicate site.

### Verify after deploy

```bash
# Body text must be non-zero
curl -s -A "GPTBot/1.0" https://opsyra.in/pricing | sed -n 's/.*<body>\(.*\)<\/body>.*/\1/p' | wc -c

# Canonicals must differ per route
for p in / /pricing /about /blog; do
  echo -n "$p -> "; curl -s "https://opsyra.in$p" | grep -o '<link rel="canonical"[^>]*>' | head -1
done

# Must be plain text, not HTML
curl -s https://opsyra.in/llms.txt | head -c 40

# Must be 404, not 200
curl -s -o /dev/null -w "%{http_code}\n" https://opsyra.in/nonexistent-12345
```

### Then, in Google Search Console
1. Submit `https://opsyra.in/sitemap.xml`.
2. Use **URL Inspection → Request Indexing** on `/`, `/about`, `/blog` and each article. This is the fastest path to initial indexation.
3. Watch Coverage for the pages that were previously canonicalised away — they should move from "Duplicate, Google chose different canonical" to "Indexed".
4. Set up Bing Webmaster Tools too. Bing's index feeds ChatGPT and Copilot, and it is routinely neglected.

---

## Indexing diagnosis — 8 October 2026

Search Console reported 7 URLs as **"Discovered – currently not indexed"**, all
with last crawl `1970-01-01` (Google has never fetched them): `/pricing`,
`/contact`, `/opsyra-vs-profound`, `/profound-alternatives`,
`/blog/best-aeo-tools`, `/authors/nikhil-mishra`, `/authors/sananda-roy`.

The pages themselves were fine: HTTP 200, self-canonical, `index,follow`, 5–22k
characters of prerendered text, ~200 ms TTFB. What was wrong was how the site
pointed at them:

| Defect | Effect | Fix |
|---|---|---|
| Footer linked `/blog/profound-alternatives` (a 404) from **every page** after the 25 Sep move to the root | A sitewide broken link, the first thing a crawler hits on each page | Footers corrected; nginx 301s the old URL |
| `/opsyra-vs-profound` and `/profound-alternatives` had **zero** internal links | Known to Google only via the sitemap, the weakest priority signal | Footer links, a "keep exploring" block on every solution page, contextual links from the two Profound write-ups |
| `https://www.opsyra.in` served the whole site with 200 | A second copy of every URL competing for the same crawl budget | 301 to the apex |
| `/pricing/` and `/pricing/index.html` returned 200 | Two more copies of every page | 301 to the clean URL |
| Nothing checked links at build time | The 404 shipped silently | `prerender.mjs` now **fails the build** on any broken internal link or orphan route |

`/pricing` and `/contact` have been "discovered" since July, when the site was a
SPA returning one homepage-canonical shell for every URL. Google rates a new,
unlinked domain on what it has seen, and it saw duplicates. That reputation
recovers only through re-crawling clean pages and through external links.
**The code fixes remove the blockers. They do not force a crawl.** Requesting
indexing in Search Console and the Phase 2 off-page work are what do that.

---

## What to expect, honestly

| Timeframe | Realistic outcome |
|---|---|
| Week 1–2 | Pages indexed as distinct URLs. Brand search for "OPSYRA" stops autocorrecting *if* the entity work in 2.1 is done in parallel. |
| Month 1–2 | Long-tail technical queries start ranking. First AI citations appear, almost certainly on informational queries first. |
| Month 3–6 | Commercial visibility — but **only** if Phase 2 happens. Content alone will not get you into "best AEO tools" answers. |

The technical work is done and it was the blocker. It is not the finish line — it is what makes the rest of the work capable of producing a result.
