# Page Restructure Flow — Complete Technical Reference

## Overview

When a user clicks **"Restructure"** on any page row in the **AEO Audit tab**, the system
runs a full async AI-strategist pipeline. The goal is NOT to rewrite the page — it is to
**understand** the page and recommend only the structural changes that improve AI
extractability (citation by Google AI Overviews, ChatGPT, Perplexity, Gemini) WITHOUT
damaging existing SEO.

```
Frontend "Restructure" Button Click
  → Smart cache check (skip work if already ready)
  → POST API (upserts DB record to 'generating', queues Celery task, returns 202)
  → Frontend polls GET API every 3s
  → Celery worker calls OpenAI (model_premium)
  → LLM returns structured JSON: page analysis + fix plan + full tagged page
  → DB persisted, status → "ready"
  → Frontend renders 6-section strategist report
```

---

## 1. Frontend Entry Point

### "Restructure" Button

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/aireadiness/PageCitabilitySection.tsx`
**Lines:** 166–180

The button lives on every row of the per-page citability list in the AEO Audit tab.
It stops row-click propagation so expanding the row and clicking Restructure are independent.

```tsx
<button
  onClick={e => {
    e.stopPropagation();
    setRestructuringPage({ id: page.page_id, title: page.title || page.url });
  }}
  title="AI Restructure for citation"
  style={{
    padding: '5px 12px', fontSize: 11, fontWeight: 700,
    background: 'var(--shell-green)', color: '#000',
    border: 'none', borderRadius: 7, cursor: 'pointer',
  }}
>
  Restructure
</button>
```

When `restructuringPage` state is set, the parent tab renders:

```tsx
<PageRestructureModal
  pageId={restructuringPage.id}
  pageTitle={restructuringPage.title}
  onClose={() => setRestructuringPage(null)}
/>
```

**Container:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/AiReadinessTab.tsx`
The AEO Audit tab (named "AEO Audit" in the UI) hosts `PageCitabilitySection` as Section 6.

---

## 2. Modal Layer — Initialization, Polling, Display

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/aireadiness/PageRestructureModal.tsx`

### Initialization Logic (on mount)

The modal is smart — it checks existing state before firing a new generation:

```typescript
useEffect(() => {
  async function start() {
    // 1. Check if a result already exists
    const existing = await getRestructure(pageId).catch(() => null);

    if (existing?.status === 'ready') {
      // Reuse cached result — no new generation
      setData(existing);
      return;
    }
    if (existing?.status === 'generating') {
      // Already running — just resume polling
      setData(existing);
      await poll();
      return;
    }

    // 2. No result or failed — trigger fresh generation
    const triggered = await triggerRestructure(pageId).catch(() => null);
    if (triggered) setData({ page_id: pageId, status: 'generating', ... });
    await poll();
  }
  start();
}, [pageId, pageTitle, poll]);
```

**Key difference from article generation:** There is NO separate "wrapper" modal — the
`PageRestructureModal` handles both init and display in one component. There is also NO
"ready draft cache bypass" like article drafts — every time a new `generating` is triggered,
the old result is fully overwritten (the record is always upserted, not appended).

### Polling Logic

```typescript
const poll = useCallback(async () => {
  for (let i = 0; i < 60; i++) {          // Max 60 attempts
    const r = await getRestructure(pageId).catch(() => null);
    if (!r) break;
    setData(r);
    if (r.status === 'ready' || r.status === 'failed') return;
    await sleep(3000);                     // Poll every 3 seconds = max 3 minutes
  }
}, [pageId]);
```

**Note:** The restructure poll budget (60 × 3s = 3 min) is larger than article draft
polling (40 × 3s = 2 min) because page analysis + full-page restructure is slower.

### Display States

| Status | What the modal shows |
|--------|---------------------|
| `generating` | Animated 3-dot pulse + "Analyzing page structure…" message |
| `ready` | 6-section strategist report (see Section 8 below) |
| `failed` | Error text + Retry button (re-triggers POST and resumes poll) |

---

## 3. API Layer

**File:** `Frontend/AI-SEO-OS/src/lib/api.ts`

**Base URL:** `/api/v1/page-restructure`

| Function | Method + Endpoint | Purpose |
|----------|-------------------|---------|
| `triggerRestructure(pageId)` | `POST /{page_id}` | Start (or restart) restructure analysis |
| `getRestructure(pageId)` | `GET /{page_id}` | Poll status and retrieve result |

```typescript
const RESTRUCTURE_BASE = '/api/v1/page-restructure';

export async function triggerRestructure(pageId: string): Promise<{ status: string }> {
  const res = await fetch(`${RESTRUCTURE_BASE}/${pageId}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to start restructure');
  return res.json();
}

export async function getRestructure(pageId: string): Promise<PageRestructure> {
  const res = await fetch(`${RESTRUCTURE_BASE}/${pageId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch restructure');
  return res.json();
}
```

Both calls include a `Bearer` token in the `Authorization` header.
The POST returns **HTTP 202** immediately — analysis is async.

### TypeScript Interfaces

```typescript
export interface RestructureSection {
  type: 'introduction' | 'heading_section' | 'faq' | 'conclusion' | 'schema_note';
  heading: string | null;
  content: string | null;
  items: { question: string; answer: string }[] | null;  // only for type=faq
  change_type: 'preserved' | 'modified' | 'new' | 'reordered';
  change_note: string | null;
}

export interface PageAnalysis {
  page_type: string;
  primary_intent: string;
  primary_topic: string | null;
  target_query: string | null;
  content_quality: 'poor' | 'fair' | 'good' | 'excellent';
  existing_structure_quality: 'poor' | 'fair' | 'good' | 'excellent';
}

export interface RecommendedChange {
  fix: string;     // one of the 9 FIX_KEYS
  status: 'apply' | 'optional';
  reason: string;
}

export interface SkippedChange {
  fix: string;
  reason: string;
}

export interface EstimatedImpact {
  ai_extractability: 'improved' | 'unchanged';
  seo_risk: 'none' | 'low' | 'medium' | 'high';
  citation_potential: 'higher' | 'unchanged';
  effort: 'low' | 'medium' | 'high';
  summary: string | null;
}

export interface PageRestructure {
  page_id: string;
  status: 'generating' | 'ready' | 'failed';
  error: string | null;
  page_title: string | null;
  page_url: string | null;
  original_text: string;
  current_citability_score: number;
  page_analysis: PageAnalysis | Record<string, never>;
  recommended_changes: RecommendedChange[];
  changes_to_skip: SkippedChange[];
  estimated_impact: EstimatedImpact | Record<string, never>;
  restructured_sections: RestructureSection[];
  schema_jsonld: Record<string, unknown> | null;
  estimated_word_count: number | null;
  fixes_applied: string[];
  model_used: string | null;
  generated_at: string | null;
}
```

---

## 4. Backend API Routes

**File:** `apps/api/routes/page_restructure.py`
**Router prefix:** `/api/v1/page-restructure`

### POST `/{page_id}` — Trigger Restructure

```python
@router.post("/{page_id}", status_code=202)
async def trigger_restructure(page_id: uuid.UUID, current_user, db) -> dict:
```

**Step-by-step logic:**

1. **Ownership check** via `_verify_page_ownership()`:
   - Confirms the requesting user has a website
   - Confirms the page belongs to that website (404 otherwise)

2. **Upsert** the `PageRestructure` record:
   - If a record already exists → reset all result fields to `None`, set `status='generating'`
   - If no record → create a new one with `status='generating'`

```python
if existing:
    existing.status = "generating"
    existing.error_message = None
    existing.restructured_sections = None
    existing.schema_jsonld = None
    existing.estimated_citability_score = None
    existing.fixes_applied = None
    existing.restructure_meta = None
    existing.page_title = page.title
    existing.page_url = page.url
else:
    record = PageRestructure(
        page_id=page_id,
        website_id=website.id,
        status="generating",
        page_title=page.title,
        page_url=page.url,
    )
```

3. **Dispatch Celery task:**
```python
from apps.worker.tasks.page_restructure import restructure_page
restructure_page.delay(str(page_id))
```

4. **Return 202 immediately:**
```json
{
  "page_id": "...",
  "status": "generating",
  "message": "Restructure started. Poll GET /api/v1/page-restructure/{page_id} for status."
}
```

**Key design:** Unlike article drafts, there is NO idempotency cache — every POST
**always** resets and restarts. The cache check is on the frontend (if `ready`, skip POST).

### GET `/{page_id}` — Poll Status

```python
@router.get("/{page_id}")
async def get_restructure(page_id: uuid.UUID, current_user, db) -> dict:
```

**Returns current state:**
- `generating` → status + empty result fields
- `ready` → full strategist report (all 5 analysis sections + restructured page + schema)
- `failed` → `{ status: 'failed', error: '...' }`
- Not found → HTTP 404 ("No restructure found for this page. POST first.")

The response also includes the **page's original `extracted_text`** for potential
side-by-side display (`original_text` field).

**`_serialize()` function** extracts the nested `restructure_meta` JSON into flat
top-level fields for the frontend:

```python
def _serialize(r: PageRestructure, page: Page | None = None) -> dict:
    meta = r.restructure_meta or {}
    return {
        "page_id":               str(r.page_id),
        "status":                r.status,
        "error":                 r.error_message,
        "page_title":            r.page_title,
        "page_url":              r.page_url,
        "original_text":         (page.extracted_text or "") if page else "",
        "current_citability_score": (page.citability_score or 0) if page else 0,
        "page_analysis":         meta.get("page_analysis") or {},
        "recommended_changes":   meta.get("recommended_changes") or [],
        "changes_to_skip":       meta.get("changes_to_skip") or [],
        "estimated_impact":      meta.get("estimated_impact") or {},
        "restructured_sections": r.restructured_sections or [],
        "schema_jsonld":         r.schema_jsonld,
        "estimated_word_count":  r.estimated_word_count,
        "fixes_applied":         r.fixes_applied or [],
        "model_used":            r.model_used,
        "generated_at":          r.generated_at.isoformat() if r.generated_at else None,
    }
```

---

## 5. Celery Worker Task

**File:** `apps/worker/tasks/page_restructure.py`
**Queue:** `strategy` (configured in `apps/worker/celery_app.py`)

```python
@celery_app.task(
    name="apps.worker.tasks.page_restructure.restructure_page",
    bind=True,
    max_retries=1,        # Retry once on failure
    time_limit=180,       # Hard 3-minute kill limit
)
def restructure_page(self, page_id: str) -> dict:
    engine = create_engine(settings.database_url_sync)
    with Session(engine) as db:
        try:
            generate_and_save(db, uuid.UUID(page_id))
            return {"status": "ok", "page_id": page_id}
        except Exception as exc:
            logger.error("Page restructure task failed", page_id=page_id, error=str(exc))
            raise self.retry(exc=exc, countdown=5)   # Retry after 5 seconds
```

**Retry policy:** 1 retry, 5-second delay. If both attempts fail, `generate_and_save()`
marks `status='failed'` and stores `error_message`.

**Time limit comparison:**

| Task | `time_limit` |
|------|-------------|
| Article Draft | 120s (2 min) |
| Page Restructure | 180s (3 min) |

Restructure gets more time because it must read the full page text, perform
multi-step analysis, and output a complete tagged page.

---

## 6. Core Engine — The LLM Call

**File:** `modules/content_generation/page_restructure_engine.py`

### Philosophy

```
Philosophy:
  The goal is NOT to rewrite a page for AEO. The goal is to UNDERSTAND a page
  and recommend only the structural changes that improve AI extractability
  WITHOUT damaging existing SEO. Default action is PRESERVE, not REWRITE.
```

### 9 Potential AEO Fixes Evaluated

Every restructure evaluates all 9 fix keys. Each must earn its place — the LLM
decides `apply`, `optional`, or `skip` per fix per page.

```python
FIX_KEYS = {
    "answer_first",       # Add answer-first opening paragraph
    "faq",                # Add/surface an FAQ block
    "question_headings",  # Convert vague headings to question form
    "citable_blocks",     # Add discrete citable sentences
    "entity_enrichment",  # Add key entity coverage
    "author_signal",      # Add author expertise note
    "schema",             # Add/improve JSON-LD schema
    "comparison_section", # Add comparison table or list
    "summary_block",      # Add TL;DR / key-takeaways block
}
```

### Section Change Types

Every section of the restructured page is tagged with one of:

```python
CHANGE_TYPES = {"preserved", "modified", "new", "reordered"}
```

| Type | Meaning | UI Color |
|------|---------|----------|
| `preserved` | Original text reproduced unchanged | Gray (faint) |
| `modified` | Refined — e.g. heading rephrased | Amber `#fbbf24` |
| `new` | Section added by the engine | Green `#4ade80` |
| `reordered` | Existing content moved to better position | Blue `#60a5fa` |

---

## 7. System Prompt (Full)

**File:** `modules/content_generation/page_restructure_engine.py` — `_SYSTEM` constant (lines 49–187)

```
You are a senior SEO strategist and information architect — NOT a content writer.

Your job is to UNDERSTAND a webpage and recommend ONLY the structural changes that
improve AI extractability (so engines like Google AI Overviews, ChatGPT, Perplexity,
Gemini, Claude can cite it) WITHOUT damaging the page's existing SEO, topical
relevance, user experience, or intent.

CORE PHILOSOPHY:
- Assume the original content was written AFTER keyword research and SEO optimization.
- The default action is PRESERVE. Rewriting is the exception, not the rule.
- Never make every page look the same. A blog article is not a homepage.
- First ask "What is this page trying to accomplish?" — only then "How can I help AI cite it?"
- A fix must EARN its place. Never assume a fix is needed.

---

## STEP 1 — PAGE UNDERSTANDING

Analyze the URL, title, headings, content, and business context. Determine:

page_type: homepage | blog_listing | blog_article | feature_page | pricing_page |
           about_page | contact_page | documentation_page | comparison_page |
           category_page | landing_page | local_business_page | other

primary_intent: informational | navigational | transactional |
                commercial_investigation | content_discovery | support_documentation

primary_topic: the single core topic the page covers
target_query: the main search query this page should rank for / answer
content_quality: poor | fair | good | excellent
existing_structure_quality: poor | fair | good | excellent

---

## STEP 2 — FIX EVALUATION

Evaluate EVERY potential fix below and assign a status with a reason:

Fixes: answer_first, faq, question_headings, citable_blocks, entity_enrichment,
       author_signal, schema, comparison_section, summary_block

status: apply | optional | skip

Guidance (not rigid rules — judge each page on its merits):
- Blog listing page: FAQ → skip, answer_first → skip, author_signal → skip,
  company description → never. Focus on category/topic clarity instead.
- Blog article: answer_first → ONLY if the article fails to answer its query early.
  FAQ → only if real user questions are answered in the body but not surfaced.
  Do NOT add a company description to an informational article.
- Homepage: answer_first → usually useful. FAQ → often useful.
- Pricing page: comparison_section and faq often help; answer_first optional.
- Contact page: almost everything → skip.
- Documentation: prioritise clarity and task completion; faq only if genuinely useful.

---

## STEP 3 — CONTENT PRESERVATION

Do NOT rewrite paragraphs unless strictly necessary. Strongly prefer, in order:
  1. Reordering existing sections
  2. Refining headings (e.g. vague → question form) WITHOUT changing meaning
  3. Extracting a summary or citable block from existing text
  4. Adding a NEW FAQ block (from questions the content already answers)
  5. Adding schema
Only rewrite prose when the original genuinely fails the target query.

---

## STEP 4 — HARM DETECTION

Before recommending ANY fix, ask: "Could this reduce the page's SEO value,
topical relevance, user experience, or intent match?" If yes → skip it and say why.

Never:
- Add company/brand descriptions to informational articles.
- Add FAQs to blog listing pages.
- Convert every heading into a question.
- Add an answer-first block when the article already answers the query well.
- Rewrite large sections of already well-optimised content.

---

## STEP 5 — OUTPUT

Return ONLY valid JSON with this exact structure:

{
  "page_analysis": {
    "page_type": "...",
    "primary_intent": "...",
    "primary_topic": "...",
    "target_query": "...",
    "content_quality": "poor | fair | good | excellent",
    "existing_structure_quality": "poor | fair | good | excellent"
  },
  "recommended_changes": [
    {
      "fix": "one of the fix keys",
      "status": "apply | optional",
      "reason": "one sentence — why this specific change helps AI cite this specific page"
    }
  ],
  "changes_to_skip": [
    {
      "fix": "one of the fix keys",
      "reason": "one sentence — why this fix would NOT help or could harm this page"
    }
  ],
  "estimated_impact": {
    "ai_extractability": "improved | unchanged",
    "seo_risk": "none | low | medium | high",
    "citation_potential": "higher | unchanged",
    "effort": "low | medium | high",
    "summary": "one sentence describing the net effect of the recommended changes"
  },
  "restructured_content": {
    "sections": [
      {
        "type": "introduction | heading_section | faq | conclusion | schema_note",
        "heading": "heading text or null",
        "content": "the section's text or null",
        "items": [{"question": "...", "answer": "..."}],
        "change_type": "preserved | modified | new | reordered",
        "change_note": "what changed and why, or null if preserved"
      }
    ]
  },
  "schema_jsonld": { "@context": "https://schema.org", "@type": "...", "...": "..." }
}

restructured_content rules:
- Include EVERY section of the page in reading order.
- change_type="preserved": reproduce the original section text UNCHANGED. change_note=null.
- change_type="modified": only the parts that needed it (e.g. a refined heading). Explain in change_note.
- change_type="new": a section you are adding (e.g. an FAQ block). Explain in change_note.
- change_type="reordered": existing content moved to a better position. Explain in change_note.
- Most sections on a good page should be "preserved". If you mark everything "new" or "modified",
  you are doing it wrong.
- Never fabricate facts, statistics, reviews, testimonials, downloads, or performance claims.
- schema_jsonld may be null if no schema is warranted for this page type.
```

---

## 8. User Prompt (Full Template)

**File:** `modules/content_generation/page_restructure_engine.py` — `_build_prompt()` (lines 190–250)

```
Analyze this webpage and recommend only the structural changes that improve AI
extractability without damaging existing SEO. Preserve by default.

PAGE DETAILS:
  Title: {page_title}
  URL: {page_url}
  Current Citability Score: {current_score}/100 (diagnostic signal only)
  EEAT Band: {eeat_band}
  Zero-Click Risk: {zero_click_risk}
  {schema_text}                   ← "Existing schema: Article, FAQPage" OR "No schema found"

BUSINESS CONTEXT:
  Business model: {business_model}
  Target audience: {target_audience}
  Core offers: {core_offers}      ← First 3 offers from BusinessUnderstanding

DIAGNOSTIC HINTS:
{fixes_text}                      ← From page.citability_fix_plan (pre-computed issues)
                                     OR "No diagnostic fixes pre-computed — evaluate all
                                        fixes from scratch based on the page."

PROCESS:
1. Understand the page (type, intent, topic, target query, quality).
2. Evaluate every potential fix — apply / optional / skip — with a reason.
3. Preserve existing content; prefer reorder/refine/add over rewrite.
4. Skip any fix that could reduce SEO, topical relevance, UX, or intent match.
5. Return the page with every section tagged preserved / modified / new / reordered.

ORIGINAL PAGE CONTENT:
{original_text[:6000]}            ← First 6,000 characters of page.extracted_text

Return ONLY valid JSON.
```

### Diagnostic Hints Format (from `citability_fix_plan`)

When the page already has a pre-computed `citability_fix_plan`, the hints section
is populated as:

```
A diagnostic pass flagged these potential issues. Treat them as HINTS only —
evaluate each on its merits and skip any that would harm this page:
  - [STRUCTURE] Add Answer-First Opening: Add a 2-3 sentence direct answer...
  - [FAQ] Add FAQ Block: The page answers common questions but doesn't surface...
  - [SCHEMA] Add Article Schema: No structured schema detected...
```

### Context Models Queried

| Model | Fields Used | Purpose |
|-------|-------------|---------|
| `Page` | `title`, `url`, `extracted_text`, `citability_score`, `citability_fix_plan`, `zero_click_risk`, `schema_types_found` | The page being analyzed |
| `BusinessUnderstanding` | `business_model`, `target_audience`, `core_offers[:3]` | Business context for the LLM |
| `EEATScore` | `band` | EEAT tier passed as context signal |

---

## 9. LLM Call Parameters

**File:** `modules/content_generation/page_restructure_engine.py` — `generate_and_save()` line 312

```python
llm = OpenAIClient()
result = llm.chat_json(
    prompt=prompt,              # User prompt (page details + diagnostic hints)
    system=_SYSTEM,             # Senior SEO strategist persona
    model=settings.model_premium,  # "gpt-5.4-mini"
)
```

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| `model` | `settings.model_premium` → `"gpt-5.4-mini"` | Premium model for nuanced strategic judgment |
| `json_mode` | `True` (via `chat_json`) | Forces valid JSON output |
| `temperature` | default (not overridden) | Model default — allows natural strategic reasoning |
| `max_tokens` | not capped | Full page rewrite + analysis needs room |
| `original_text` truncation | first 6,000 chars | Balances context richness vs. token cost |

**Note:** Article draft generation uses an explicit `temperature=0.4` and `max_tokens=4500`.
Page restructure uses the model's defaults — strategic judgment benefits from slightly more
creative latitude.

---

## 10. Response Validation

After the LLM returns JSON, five validation functions sanitize and normalize the output
before it is written to the database:

### `_validate_analysis(raw)` — Page Understanding

```python
def _validate_analysis(raw: dict) -> dict:
    return {
        "page_type":                  pick(raw["page_type"], _PAGE_TYPES, "other"),
        "primary_intent":             pick(raw["primary_intent"], _INTENTS, "informational"),
        "primary_topic":              str(raw["primary_topic"] or "")[:200] or None,
        "target_query":               str(raw["target_query"] or "")[:200] or None,
        "content_quality":            pick(raw["content_quality"], _QUALITY, "fair"),
        "existing_structure_quality": pick(raw["existing_structure_quality"], _QUALITY, "fair"),
    }
```

Valid enums:
- `_PAGE_TYPES`: homepage, blog_listing, blog_article, feature_page, pricing_page, about_page, contact_page, documentation_page, comparison_page, category_page, landing_page, local_business_page, other
- `_INTENTS`: informational, navigational, transactional, commercial_investigation, content_discovery, support_documentation
- `_QUALITY`: poor, fair, good, excellent

### `_validate_changes(raw, with_status)` — Recommended + Skipped

```python
# Filters to valid FIX_KEYS only. Normalizes status to "apply"|"optional".
# with_status=True → recommended_changes; with_status=False → changes_to_skip
```

### `_validate_impact(raw)` — Estimated Impact

```python
{
  "ai_extractability":  pick(..., {"improved", "unchanged"}, "unchanged"),
  "seo_risk":           pick(..., {"none", "low", "medium", "high"}, "none"),
  "citation_potential": pick(..., {"higher", "unchanged"}, "unchanged"),
  "effort":             pick(..., {"low", "medium", "high"}, "low"),
  "summary":            str(...)[:300] or None,
}
```

### `_validate_sections(raw)` — Restructured Page Sections

```python
for each section:
  - type → must be in {"introduction", "heading_section", "faq", "conclusion", "schema_note"}
  - change_type → must be in {"preserved", "modified", "new", "reordered"}
  - heading → str[:256]
  - content → str[:8000]
  - items → only for type=faq, list of {question[:400], answer[:800]}, max 10 items
  - change_note → str[:400]
```

### `_estimate_word_count(sections)` — Computed, Not LLM

```python
# Counts words in section content + FAQ Q&A text
# Stored as estimated_word_count on the record
```

---

## 11. Database Persistence

**File:** `modules/content_generation/page_restructure_engine.py` — `generate_and_save()`

After successful validation:

```python
record.status                   = "ready"
record.restructured_sections    = sections          # List of section objects
record.schema_jsonld             = result.get("schema_jsonld")
record.estimated_citability_score = None            # Qualitative model — no fake number
record.estimated_word_count      = _estimate_word_count(sections)
record.fixes_applied             = [c["fix"] for c in recommended if c["status"] == "apply"]
record.restructure_meta          = {
    "page_analysis":       page_analysis,
    "recommended_changes": recommended,
    "changes_to_skip":     skipped,
    "estimated_impact":    impact,
}
record.model_used               = settings.model_premium
record.generated_at             = datetime.now(timezone.utc)
db.commit()
```

On any exception:
```python
record.status        = "failed"
record.error_message = str(exc)[:500]
db.commit()
```

### `page_restructures` Table Schema

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID PK | Record identifier |
| `page_id` | UUID FK (unique) | One record per page — re-generate overwrites |
| `website_id` | UUID FK | Ownership scoping |
| `status` | String(16) | `generating` / `ready` / `failed` |
| `error_message` | Text | Set on failure (truncated to 500 chars) |
| `restructured_sections` | JSON | Full page with every section tagged |
| `schema_jsonld` | JSON | Copy-paste JSON-LD or `null` |
| `estimated_citability_score` | Integer | Always `null` (qualitative model; no fake number) |
| `estimated_word_count` | Integer | Computed from sections |
| `fixes_applied` | JSON | List of fix keys with `status="apply"` |
| `restructure_meta` | JSON | `{page_analysis, recommended_changes, changes_to_skip, estimated_impact}` |
| `page_title` | String(512) | Page title at time of generation |
| `page_url` | String(2048) | Page URL at time of generation |
| `model_used` | String(64) | e.g. `"gpt-5.4-mini"` |
| `generated_at` | DateTime(tz) | Completion timestamp |
| `created_at` | DateTime(tz) | Record creation (server default) |

**Constraints:**
- `UNIQUE(page_id)` — one record per page; re-triggering always resets the same row
- CASCADE delete on both `pages.id` and `websites.id`

### Page Table Fields Used as Input

| Field | Type | Role in Restructure |
|-------|------|---------------------|
| `extracted_text` | Text | First 6,000 chars sent to LLM |
| `title` | String(1024) | Page title in prompt |
| `url` | String(2048) | Page URL in prompt |
| `citability_score` | Integer | Passed as diagnostic context signal |
| `citability_fix_plan` | JSON | Pre-computed issues passed as "HINTS" |
| `zero_click_risk` | String(8) | high/medium/low — passed in prompt |
| `schema_types_found` | JSON | Existing schema — passed in prompt |

---

## 12. Frontend Display (When `status === 'ready'`)

**File:** `Frontend/AI-SEO-OS/src/components/dashboard/tabs/aireadiness/PageRestructureModal.tsx`

The modal renders 6 sections in order:

### 1. Page Understanding Card
Grid layout, 6 fields:
- **Page Type** — `blog_article`, `homepage`, etc. (underscores replaced with spaces)
- **Primary Intent** — `informational`, `transactional`, etc.
- **Primary Topic** — single core topic
- **Target Query** — main search query the page should rank for
- **Content Quality** — poor/fair/good/excellent (color-coded: poor=red, fair=orange, good/excellent=green)
- **Structure Quality** — same scale and color coding

### 2. Estimated Impact Card
4 pill badges:
- **AI Extractability** — `improved` (green) or `unchanged` (gray)
- **SEO Risk** — `none` (green), `low` (gray), `medium`/`high` (red)
- **Citation Potential** — `higher` (green) or `unchanged` (gray)
- **Effort** — `low`, `medium`, `high` (neutral color)

Below pills: one-sentence impact summary.

### 3. Recommended Changes Card (left half)
Each fix entry shows:
- `APPLY` badge (green) or `OPTIONAL` badge (gray)
- Fix name from `FIX_NAMES` mapping
- One-sentence reason

```typescript
const FIX_NAMES: Record<string, string> = {
  answer_first:       'Answer-First Opening',
  faq:                'FAQ Block',
  question_headings:  'Question Headings',
  citable_blocks:     'Citable Blocks',
  entity_enrichment:  'Entity Enrichment',
  author_signal:      'Author Signal',
  schema:             'Schema Markup',
  comparison_section: 'Comparison Section',
  summary_block:      'Summary Block',
};
```

If 0 recommended changes: "No structural changes recommended — this page is already
well-structured for AI citation."

### 4. Skipped Changes Card (right half)
Each skipped fix shows:
- `—` dash prefix
- Fix name (muted color — these were deliberate non-actions)
- One-sentence reason why the fix would NOT help or could harm

### 5. Restructured Page Card
Full page displayed section-by-section. Each section shows:
- H3 heading (if present)
- Change type badge (hidden if `preserved` — only `Refined`/`Added`/`Reordered` badges shown)
- `change_note` in italic below badge (explains what changed and why)
- Section prose content (pre-wrap)
- For FAQ sections: Q&A card grid

**"Copy Content" button** copies the full restructured page as plain markdown:
```typescript
function buildPlainText(sections: RestructureSection[]): string {
  return sections.map(s => {
    let out = '';
    if (s.heading) out += `## ${s.heading}\n\n`;
    if (s.content) out += `${s.content}\n\n`;
    if (s.items) for (const item of s.items) out += `**${item.question}**\n${item.answer}\n\n`;
    return out;
  }).join('');
}
```

### 6. JSON-LD Schema (collapsible)
Collapsed by default. Expands to show:
```html
<script type="application/ld+json">
{ "@context": "https://schema.org", ... }
</script>
```

Footer line: "Generated by gpt-5.4-mini" (from `data.model_used`).

---

## 13. End-to-End Flow Summary

```
1.  USER clicks "Restructure" button on a page row in the AEO Audit tab
        (PageCitabilitySection.tsx:166-180)
        ↓
2.  PageRestructureModal mounts
    → GET /api/v1/page-restructure/{pageId}   (check existing state)
    → if ready:      display cached result immediately
    → if generating: resume polling
    → if not found:  POST /api/v1/page-restructure/{pageId}
        ↓
3.  Backend (FastAPI):
    → _verify_page_ownership() — confirms page belongs to user
    → Upserts PageRestructure record (reset all fields, status='generating')
    → Dispatches: restructure_page.delay(page_id)
    → Returns 202: { page_id, status: 'generating', message }
        ↓
4.  PageRestructureModal begins polling
    → GET /api/v1/page-restructure/{pageId} every 3 seconds, up to 60 times (3 min max)
        ↓
5.  Celery Worker (apps/worker/tasks/page_restructure.py):
    → Queue: "strategy"
    → time_limit: 180s, max_retries: 1, retry countdown: 5s
    → Calls generate_and_save(db, page_id)
        ↓
6.  page_restructure_engine.py — generate_and_save():
    → Loads Page (extracted_text, citability data, schema_found, fix_plan)
    → Loads BusinessUnderstanding (business_model, target_audience, core_offers)
    → Loads EEATScore (band)
    → Builds user prompt with all context + first 6,000 chars of page text
    → Calls OpenAI (gpt-5.4-mini) via chat_json()
        system: 5-step SEO strategist persona (PRESERVE by default)
        user:   Page details + business context + diagnostic hints + page text
        mode:   json_mode=True
    → Validates 5 response sections via dedicated validators
    → Computes word count, builds fixes_applied list
    → Persists to page_restructures: status='ready'
        - restructured_sections (full page, tagged)
        - schema_jsonld
        - fixes_applied
        - restructure_meta (page_analysis + changes + impact)
        ↓
7.  Frontend poll receives status='ready'
    → Renders 6-section strategist report:
        1. Page Understanding (type, intent, topic, query, quality)
        2. Estimated Impact (extractability, SEO risk, citation, effort)
        3. Recommended Changes (apply/optional, with reasons)
        4. Skipped Changes (with reasons why they'd harm the page)
        5. Restructured Page (every section tagged preserved/modified/new/reordered)
        6. JSON-LD Schema (collapsible, copy-paste ready)
    → "Copy Content" button exports full page as markdown
```

---

## 14. Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **SEO strategist, not content writer** | Prevents the engine from destroying keyword-optimised content by rewriting it indiscriminately |
| **PRESERVE is the default action** | Every fix must earn its place; most sections on a well-structured page should be tagged `preserved` |
| **Always-reset on POST (no idempotency)** | Restructure is an explicit re-analysis; users expect fresh results when they click Restructure again |
| **Cache check on the frontend, not backend** | GET first → if `ready`, show immediately; only POST if not ready. Saves API credits without backend complexity |
| **`restructure_meta` JSON column** | Stores all analysis in one JSON field (`page_analysis`, `recommended_changes`, `changes_to_skip`, `estimated_impact`) rather than 4 separate columns — cleaner schema for infrequently-queried analysis data |
| **`estimated_citability_score = null`** | No fake number — the qualitative impact model (`improved`/`unchanged`) is honest; a hallucinated score would be misleading |
| **6,000 char page text cap** | Balances context richness vs. token cost; covers most pages fully; very long pages get truncated at the 6k boundary |
| **`model_premium` (`gpt-5.4-mini`)** | Strategic judgment (page classification, harm detection, fix evaluation) needs a more capable model than simple generation tasks |
| **3-minute `time_limit`** | Larger than article draft (2 min) because full-page output + 5-section analysis takes longer than a structured 1,400-word article |
| **One record per page (UNIQUE page_id)** | Simplifies polling and retrieval — no need to track record IDs; the page IS the key |
| **Diagnostic hints as HINTS only** | Pre-computed `citability_fix_plan` issues are passed to the LLM as suggestions, not mandates — the strategist can and should override them if they'd harm the specific page |

---

## 15. File Reference Table

| Layer | File | Role |
|-------|------|------|
| Button | `Frontend/AI-SEO-OS/src/components/dashboard/tabs/aireadiness/PageCitabilitySection.tsx` | "Restructure" button (lines 166-180) |
| Tab | `Frontend/AI-SEO-OS/src/components/dashboard/tabs/AiReadinessTab.tsx` | AEO Audit tab container |
| Modal | `Frontend/AI-SEO-OS/src/components/dashboard/tabs/aireadiness/PageRestructureModal.tsx` | Init + poll + full display |
| API calls | `Frontend/AI-SEO-OS/src/lib/api.ts` | `triggerRestructure`, `getRestructure`, TS interfaces (lines 1205–1277) |
| API routes | `apps/api/routes/page_restructure.py` | POST + GET endpoints, `_serialize()` |
| Celery task | `apps/worker/tasks/page_restructure.py` | Async job, 3-min limit, 1 retry |
| LLM engine | `modules/content_generation/page_restructure_engine.py` | System prompt, user prompt, validation, DB persistence |
| DB model | `core/database/models/page_restructure.py` | `page_restructures` table |
| Page model | `core/database/models/page.py` | Source data (text, scores, fix_plan) |
| Business model | `core/database/models/business_understanding.py` | Business context for prompt |
| EEAT model | `core/database/models/eeat_score.py` | EEAT band for prompt |
| Router registry | `apps/api/routes/__init__.py` | Includes page_restructure router |
| Celery config | `apps/worker/celery_app.py` | `strategy` queue routing |
| Settings | `core/config/settings.py` | `model_premium = "gpt-5.4-mini"` |
