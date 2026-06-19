# Article Generation Flow — Complete Technical Reference

## Overview

When a user clicks "Generate Full Article Draft" in either the **Gap Analysis tab** or the **Content Plan (Roadmap) tab**, the system follows a full async pipeline:

```
Frontend Button Click
  → POST API (creates DB record, queues Celery task)
  → Frontend polls GET API every 3s
  → Celery worker calls OpenAI (gpt-5.4-mini)
  → LLM returns structured JSON article
  → DB persisted, status → "ready"
  → Frontend renders full article + schema
```

---

## 1. Frontend Entry Points

### A. Gap Analysis Tab

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/gaps/ValidatedGapsSection.tsx`
**Component:** `TopGapCard`

```tsx
// "Generate Full Article Draft" button
onClick={(e) => { e.stopPropagation(); setShowDraft(true); }}

// Modal triggered
<GapArticleDraftModal
  topicId={gap.topic_id}
  topicTitle={brief?.primary_keyword || gap.topic}
  onClose={() => setShowDraft(false)}
  onDraftReady={() => { /* refresh state */ }}
/>
```

### B. Content Plan Tab (Roadmap)

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/plan/WeekSection.tsx`
**Component:** `ContentBriefCard`

```tsx
// "Generate Full Article Draft" button
onClick={() => item.topic_id && setShowDraft(true)}

// Modal triggered
<GapArticleDraftModal
  topicId={item.topic_id}
  topicTitle={item.content_title}
  onClose={() => setShowDraft(false)}
  onDraftReady={onDraftReady}
/>
```

Both entry points funnel into the same `GapArticleDraftModal` component, passing a `topicId`.

---

## 2. Modal Layer

### GapArticleDraftModal

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/gaps/GapArticleDraftModal.tsx`

This wrapper modal handles the **initialization** logic before handing off to the display modal.

**Initialization sequence (useEffect on mount):**

```typescript
// 1. Check for existing draft
const existing = await getDraftByTopic(topicId);

if (existing?.status === 'ready') {
  // Reuse cached draft — no new generation needed
  setPlanId(existing.plan_id);
} else {
  // Start fresh generation
  const started = await generateDraftFromTopic(topicId);
  setPlanId(started.plan_id);
}
```

Once `planId` is set, renders:
```tsx
<ArticleDraftModal planId={planId} onClose={onClose} onDraftReady={onDraftReady} />
```

### ArticleDraftModal (Polling + Display)

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/plan/ArticleDraftModal.tsx`

**Polling logic:**
```typescript
const poll = useCallback(async () => {
  for (let i = 0; i < 40; i++) {          // Max 40 attempts
    const d = await getDraft(planId).catch(() => null);
    if (!d) break;
    setDraft(d);
    if (d.status === 'ready') { onDraftReady?.(); return; }
    if (d.status === 'failed') return;
    await sleep(3000);                      // Poll every 3 seconds = max 2 minutes
  }
}, [planId]);
```

**Display states:**
- `generating` → Animated spinner
- `ready` → Full article: meta bar, H1, introduction, sections, FAQ, conclusion, author note, schema JSON-LD
- `failed` → Error message + retry button

---

## 3. API Layer

**File:** `Frontend/AI-SEO-OS/src/lib/api.ts`

**Base URL:** `/api/v1/content-generation`

| Function | Method + Endpoint | Purpose |
|----------|-------------------|---------|
| `generateDraftFromTopic(topicId)` | `POST /drafts/from-topic/{topic_id}` | Start generation from a validated gap topic |
| `generateDraft(planId)` | `POST /drafts/{plan_id}` | Start generation from a content plan item |
| `getDraft(planId)` | `GET /drafts/{plan_id}` | Poll draft status by plan ID |
| `getDraftByTopic(topicId)` | `GET /drafts/by-topic/{topic_id}` | Poll draft status by topic ID |

All calls include a `Bearer` token in the `Authorization` header.

Both POST endpoints return **HTTP 202** immediately — generation is async.

---

## 4. Backend API Routes

**File:** `apps/api/routes/content_generation.py`

### POST /drafts/from-topic/{topic_id}

```python
@router.post("/drafts/from-topic/{topic_id}", status_code=202)
async def create_draft_from_topic(topic_id, current_user, db):
```

**Step-by-step logic:**
1. Verify the `Topic` record exists and belongs to the current user's website
2. Convert the topic's `content_brief` into `ContentPlan` fields using `_brief_to_plan_fields()`:

```python
def _brief_to_plan_fields(brief: dict, topic: Topic) -> dict:
    schema = brief.get("schema_to_implement")
    return {
        "content_title":   brief.get("primary_keyword") or topic.canonical_name,
        "content_type":    brief.get("content_format") or "guide",
        "target_topic":    topic.canonical_name or topic.name,
        "target_funnel_stage": brief.get("funnel_stage") or "TOFU",
        "target_intent":   topic.intent or "informational",
        "zero_click_risk": "medium",
        "schema_to_implement": [schema] if isinstance(schema, str) else (schema or ["Article"]),
        "answer_first_opening_suggestion": brief.get("answer_first_opening"),
        "faq_questions_to_include": [],
        "estimated_citability_score_target": 70,
        "source_topic_id": topic.id,       # Links back to topic for enrichment later
        "week_number": topic.gap_rank or 1,
    }
```

3. Reuse or create a `ContentPlan` row
4. Check for an existing **ready** draft — if found, return it (idempotent)
5. Delete any **failed** or **stuck-generating** drafts to allow restart
6. Create new `ArticleDraft` record with `status='generating'`
7. Dispatch Celery task: `generate_article_draft.delay(str(draft_id))`
8. Return `{ draft_id, topic_id, plan_id, status: 'generating' }`

### POST /drafts/{plan_id}

Same as above but skips the topic→plan conversion step. Used when generating from an existing `ContentPlan` item directly.

### GET /drafts/{plan_id}

Returns current draft state:
- `generating` → `{ draft_id, plan_id, status, model_used, generated_at }`
- `ready` → Full response (meta + article + schema_jsonld)
- `failed` → `{ status: 'failed', error_message }`
- Not found → `{ status: 'not_started', plan_id }`

### GET /drafts/by-topic/{topic_id}

Same as above, but locates the draft via `ContentPlan.source_topic_id = topic_id`.

---

## 5. Celery Worker Task

**File:** `apps/worker/tasks/draft_generation.py`

```python
@celery_app.task(
    name="apps.worker.tasks.draft_generation.generate_article_draft",
    bind=True,
    max_retries=1,      # Retry once on failure
    time_limit=120,     # Hard 2-minute kill limit
)
def generate_article_draft(self, draft_id: str) -> dict:
    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        try:
            generate_and_save(db, uuid.UUID(draft_id))
            return {"status": "ok", "draft_id": draft_id}
        except Exception as exc:
            logger.error("Draft generation task failed", draft_id=draft_id, error=str(exc))
            raise self.retry(exc=exc, countdown=5)   # Retry after 5 seconds
```

**Retry policy:** 1 retry, 5-second delay before retry. If both attempts fail, the draft is marked `status='failed'`.

---

## 6. Article Draft Generator — The Core LLM Call

**File:** `modules/content_generation/article_draft_generator.py`

### System Prompt

```
You are an elite AEO/SEO content writer. Your articles are specifically
engineered to be cited by Google AI Overviews, ChatGPT, Perplexity, and Gemini
while also ranking in traditional organic search and driving real clicks.

WRITING PRINCIPLES — non-negotiable:
1. ANSWER-FIRST: The opening paragraph must answer the core query directly in
the first 2 sentences. No preamble, no "in this article we will explore".
2. CITATION-READY: Every factual claim is in its own clear sentence.
AI engines extract sentences, not paragraphs — write accordingly.
3. QUESTION HEADINGS: All H2s must be phrased as questions real users type
("How does X work?", "What is the best Y for Z?"). Never use vague headers like "Overview".
4. STRUCTURE FOR SKIMMING: Use bullet points, numbered steps, or comparison
tables in at least one section. Dense prose alone does not rank.
5. BRAND VOICE: Write as if you are the company — first person plural ("we", "our
platform"), not a third-party reviewer.
6. NO FILLER: Every sentence must earn its place. No padding, no "in conclusion
we have learned that".
7. E-E-A-T SIGNALS: Where author_signal_needed is true, include a 1-sentence
author expertise note at the end.

OUTPUT: Return ONLY valid JSON matching the schema provided. No markdown fences.
No explanation outside the JSON.
```

### User Prompt (Full Template)

The user prompt is built by `_build_prompt(brief: dict, business_context: str)`:

```
Generate a complete, publish-ready article using the brief below.

--- CONTENT BRIEF ---
Title: {content_title}
Target Keyword: {target_keyword}
Related Keywords: {related_keywords}
Content Format: {aeo_content_format}
Funnel Stage: {target_funnel_stage}
Search Intent: {target_intent}
Zero-Click Risk: {zero_click_risk}
Schema to Implement: {schema_types}
Citability Target: {estimated_citability_score_target}/100
Author Signal Needed: {author_signal_needed}

[ONLY if gap-originated — from Topic.content_brief]
--- ENTITY CLUSTER: REQUIRED COVERAGE ---
Entities: {entity_cluster}
Instruction: {entity_cluster_coverage_instruction}

--- AEO WRITING STRATEGY ---
[If aeo_classification.type == 'citation']:
  "Write in answer-first format throughout. Every section must contain at
  least one direct-answer sentence. Structure for AI snippet extraction."

[If aeo_classification.type == 'click_protection']:
  "This topic has low zero-click risk. Write to earn the click — use curiosity
  gaps, tease depth, and make the value proposition clear in the intro."

--- REQUIRED OPENING PARAGRAPH (use this as the introduction) ---
{answer_first_opening_suggestion}

--- REQUIRED FAQ QUESTIONS (include ALL of these, then add 1-2 more) ---
{faq_questions_to_include}

--- BUSINESS CONTEXT ---
{business_context}

--- OUTPUT JSON SCHEMA ---
{
  "meta": {
    "title_tag": "50-60 char SEO title (must include target keyword)",
    "meta_description": "150-160 char meta description (keyword + CTA)",
    "slug": "url-friendly-slug-from-keyword",
    "estimated_word_count": 1400,
    "estimated_citability_score": 75
  },
  "article": {
    "h1": "Engaging H1 headline (different from title tag, can be longer)",
    "introduction": "The answer-first opening paragraph — minimum 60 words",
    "sections": [
      {
        "heading": "H2 heading phrased as a question",
        "content": "2-4 paragraphs. At least ONE section must contain bullet list, numbered steps, or comparison table."
      }
    ],
    "faq": [
      { "question": "...", "answer": "1-3 sentence direct answer" }
    ],
    "conclusion": "Final paragraph — summarise key takeaway and include specific CTA",
    "author_note": "If author_signal_needed: one sentence author bio. Otherwise: empty string."
  }
}

WORD COUNT TARGET: 1,300–1,600 words across introduction + sections + conclusion.
```

### Brief Enrichment (Gap-Originated Drafts)

When the draft originates from a validated gap topic (`plan.source_topic_id` is set), the `Topic.content_brief` JSON is merged into the brief before the LLM call:

```python
if plan.source_topic_id:
    topic = db.get(Topic, plan.source_topic_id)
    if topic and topic.content_brief:
        tb = topic.content_brief
        brief["entity_cluster"]                      = tb.get("entity_cluster") or []
        brief["entity_cluster_coverage_instruction"] = tb.get("entity_cluster_coverage_instruction") or ""
        brief["aeo_classification"]                  = tb.get("aeo_classification") or {}
        brief["conversion_logic"]                    = tb.get("conversion_logic") or ""
        # Override keyword/format if topic has richer data
        if tb.get("primary_keyword"):
            brief["target_keyword"] = tb["primary_keyword"]
        if tb.get("content_format"):
            brief["aeo_content_format"] = tb["content_format"]
```

This means gap-originated articles get significantly richer prompts than plan-originated ones.

### LLM Call Parameters

```python
raw = self.llm.chat(
    prompt=prompt,          # User prompt (full brief)
    system=_SYSTEM,         # AEO writing persona
    temperature=0.4,        # Low randomness, consistent structure
    json_mode=True,         # Enforces JSON output
    model=settings.model_article_draft,   # "gpt-5.4-mini"
    max_tokens=4500,        # Enough for ~1,400 words + metadata
)
```

### Schema JSON-LD Builder

After the LLM call, `_build_schema_jsonld()` builds valid JSON-LD **programmatically** (not via LLM) to guarantee validity:

```python
base_schema = {
    "@context": "https://schema.org",
    "@type": primary_type,              # e.g., "Article", "HowTo", "FAQPage"
    "headline": meta.get("title_tag") or article.get("h1"),
    "description": meta.get("meta_description"),
    "mainEntityOfPage": {
        "@type": "WebPage",
        "@id": f"/{meta.get('slug')}",
    },
}
```

If `FAQPage` is in `schema_to_implement`, the output becomes an `@graph` containing both `Article` and `FAQPage` nodes with all FAQ Q&A pairs.

---

## 7. Database Persistence

**File:** `modules/content_generation/article_draft_generator.py` — `generate_and_save()`

After the LLM call succeeds:

```python
meta = result.get("meta", {})
draft.title_tag                   = meta.get("title_tag")
draft.meta_description            = meta.get("meta_description")
draft.slug                        = meta.get("slug")
draft.estimated_word_count        = meta.get("estimated_word_count")
draft.estimated_citability_score  = meta.get("estimated_citability_score")
draft.article_content             = result.get("article", {})
draft.schema_jsonld               = result.get("schema_jsonld", {})
draft.model_used                  = settings.model_article_draft
draft.generated_at                = datetime.now(timezone.utc)
draft.status                      = "ready"
db.commit()
```

On any exception:
```python
draft.status        = "failed"
draft.error_message = str(exc)
db.commit()
```

### ArticleDraft Table Schema

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID PK | Draft identifier |
| `content_plan_id` | UUID FK | One-to-one link to ContentPlan |
| `website_id` | UUID FK | Ownership |
| `status` | String(16) | `generating` / `ready` / `failed` |
| `error_message` | Text | Set on failure |
| `title_tag` | String(512) | SEO title (50–60 chars) |
| `meta_description` | String(512) | Meta description (150–160 chars) |
| `slug` | String(256) | URL slug |
| `estimated_word_count` | Integer | Predicted word count |
| `estimated_citability_score` | Integer | 0–100 AEO citability score |
| `article_content` | JSON | Full article: h1, intro, sections, faq, conclusion, author_note |
| `schema_jsonld` | JSON | Ready-to-paste JSON-LD markup |
| `model_used` | String(64) | Model that generated it |
| `generated_at` | DateTime | Completion timestamp |
| `created_at` | DateTime | Record creation timestamp |

### ContentPlan Table (Relevant Fields)

| Column | Type | Description |
|--------|------|-------------|
| `source_topic_id` | UUID FK | If gap-originated, links to Topic |
| `aeo_content_format` | String(32) | guide, how_to, comparison, case_study |
| `zero_click_risk` | String(8) | high / medium / low |
| `schema_to_implement` | JSON | e.g. `["Article", "FAQPage"]` |
| `answer_first_opening_suggestion` | Text | Pre-written opening paragraph |
| `faq_questions_to_include` | JSON | List of FAQ Q&A objects |
| `author_signal_needed` | Boolean | Whether to include author byline |
| `author_signal_reason` | Text | Reason for author signal |
| `estimated_citability_score_target` | Integer | Target score (default: 70) |

### Topic Table (Content Brief Field)

When a draft originates from a validated gap, `Topic.content_brief` (JSON) provides additional enrichment fields:

| Field | Description |
|-------|-------------|
| `entity_cluster` | List of key entities the article must cover |
| `entity_cluster_coverage_instruction` | Instructions on HOW to cover those entities |
| `aeo_classification` | `{ type: 'citation' | 'click_protection', reason: string }` |
| `conversion_logic` | Business conversion angle to weave in |
| `primary_keyword` | Overrides ContentPlan keyword if present |
| `content_format` | Overrides ContentPlan format if present |
| `answer_first_opening` | Pre-written opening paragraph |

---

## 8. Frontend Display (When `status === 'ready'`)

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/plan/ArticleDraftModal.tsx`

The modal renders the full article in sections:

1. **SEO Meta Bar** — `title_tag`, `meta_description`, `slug`, word count badge, citability score badge
2. **H1 Headline** — Large heading from `article.h1`
3. **Introduction** — Blue left-border styled block from `article.introduction`
4. **Sections** — H2 + content for each section in `article.sections[]`
5. **FAQ** — Card grid from `article.faq[]`
6. **Conclusion** — With CTA styling from `article.conclusion`
7. **Author Note** — If present from `article.author_note`
8. **Schema JSON-LD** — Collapsible code block from `schema_jsonld`

**Action buttons:**
- **Copy Full Article** — Copies all content as formatted markdown
- **Copy Schema JSON-LD** — Copies `<script type="application/ld+json">...</script>` block
- **Copy Title + Meta** — Copies both `title_tag` and `meta_description`

---

## 9. End-to-End Flow Summary

```
1.  USER clicks "Generate Full Article Draft"
        ↓
2.  GapArticleDraftModal mounts
    → GET /drafts/by-topic/{topicId}    (check cache)
    → if not ready: POST /drafts/from-topic/{topicId}
        ↓
3.  Backend (FastAPI):
    → Verifies ownership
    → Converts Topic.content_brief → ContentPlan row (if needed)
    → Creates ArticleDraft record (status='generating')
    → Celery: generate_article_draft.delay(draft_id)
    → Returns { draft_id, plan_id, status: 'generating' }
        ↓
4.  ArticleDraftModal begins polling
    → GET /drafts/{planId} every 3 seconds, up to 40 times (2 min max)
        ↓
5.  Celery Worker (draft_generation.py):
    → Calls generate_and_save(db, draft_id)
        ↓
6.  article_draft_generator.py:
    → Loads ContentPlan fields → builds brief dict
    → If source_topic_id: merges Topic.content_brief enrichments
    → Builds business_context from BusinessUnderstanding
    → Calls OpenAI gpt-5.4-mini
        system: AEO writing persona
        user:   Full content brief + business context + JSON schema
        temp:   0.4 | json_mode: True | max_tokens: 4500
    → Parses JSON response
    → Builds schema JSON-LD programmatically
    → Persists all fields to ArticleDraft (status='ready')
        ↓
7.  Frontend poll receives status='ready'
    → Renders full article: meta bar, H1, intro, sections, FAQ,
      conclusion, author note, schema JSON-LD
    → Copy buttons available
```

---

## 10. Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **Async (202 + polling)** | LLM generation takes 15–30s; HTTP timeout would fail synchronously |
| **Idempotency (cache ready drafts)** | Re-clicking doesn't waste API credits; returns instantly |
| **Delete failed/stuck and restart** | Cleaner than partial-update logic |
| **Schema JSON-LD built programmatically** | LLMs hallucinate schema syntax; code-built is guaranteed valid |
| **`temperature=0.4`** | Low enough for consistent structure, high enough for natural prose |
| **Gap-topic enrichment merged at generation time** | ContentPlan stores base fields; Topic.content_brief provides richer AEO signals without denormalizing the DB |
| **`max_tokens=4500`** | Allows ~1,400 words of article + all metadata fields within one call |
| **1 retry with 5s delay** | Handles transient OpenAI errors without abandoning silently |
| **2-minute hard time_limit** | Prevents Celery worker starvation from hung LLM calls |
