# StackOptimize — platform logic and design (v21, 2026-12-03)

This document describes the platform as it stands in the v21 build (`index.html`). §1–§7 describe what exists. §8 lists structural gaps and what to learn from comparable products, ranked by priority.

---

## 0. What the platform is for

StackOptimize does two jobs at once.

1. **Research instrument.** It collects real consumer stacks, daily routines and stated preferences in a form the scheduling model can read (`schedulerInput`).
2. **Service to the person.** It returns a schedule that coordinates interactions, and lets the person choose between trade-offs and adjust the schedule.

The order of the pages follows one design rule: **observed data first, intervention after.** The intake records what people take and how their day runs, with no defaults or nudges that would shift answers. Recommendations, options and "what if" tools appear only on the result page, after the person's own data is saved. Their reactions there (accept, choose, move, give a reason) form a third, separate layer of data.

| Layer | Where it is collected | Examples |
|---|---|---|
| Observed behaviour | Intake: Stack, Routine | products, brands, doses, usual intake times, meal and sleep times |
| Stated preferences | Intake: Preferences; About questions | times a day, time-of-day preference, sensitive stomach, stage, advice sources |
| Reaction to recommendations | Result page | option chosen, items moved, reasons, times a day asked, follow intention, switch to a simpler schedule |

---

## 1. Architecture

```
 Browser (single HTML file on GitHub Pages)
   │  supabase-js, anonymous sign-in
   ▼
 Supabase
   ├─ intake_responses          one row per respondent; response_json holds the whole record
   ├─ catalog RPCs               list_intake_supplement_catalog, search_intake_catalog, search_intake_ndc_menu
   ├─ intake_schedules          schedule_json keyed by schedule_code   (written by the adapter)
   ├─ get_schedule_by_code       read a schedule by code
   ├─ submit_feedback_by_code    follow intention, switch decision, free text
   ├─ intake_schedule_choices   (v21) append-only log of result-page choices
   ├─ save_schedule_choice_by_code (v21)
   └─ intake_admins / is_intake_admin   admin access to collected responses
   ▲
   │  batch, offline (run locally)
 Local adapter + Gurobi
   reads schedulerInput → builds the model (P1, magnitude weights) → solves → writes schedule_json
```

- **Hosting:** the platform is one self-contained HTML file. It runs without the backend; the catalog then falls back to a built-in list and saving fails visibly.
- **Build (current practice):** `patch.py` applies exact-match patches to the original file, then injects `new_css.css` and `new_js.js`. Every patch is named, and the build stops if any patch does not match. Tests run headless Chromium against a stubbed supabase-js (`test/*.py`).
- **Identity:** the person is anonymous. They get a respondent id in the browser and an anonymous Supabase session; the schedule code (`ABCD-2345`) is the only key they carry. No name or email is asked for.
- **Source tracking:** `?source=` or `utm_source` is stored with each record. `?mode=test` or `source=internal_test` marks the record as a test.

---

## 2. Pages and routes

| URL | Page | Purpose |
|---|---|---|
| `/` | Intake | Welcome and consent → Stack → Routine → Preferences → Review → Submit |
| `?view=schedule` | View your schedule | Enter a code; see status, or the schedule page when it is ready |
| `?view=schedule&demo=1` | Example schedule | Fixed sample data; nothing is saved |
| `?view=about` | About the study | What it does, how the schedule is built, study team, privacy |
| `?admin` | Admin | Sign in (Supabase account listed in `intake_admins`), browse responses, detail view, CSV export |

The top navigation uses menus with clear names. Each item has a one-line description, and the menus open on hover on desktop. Pages are real URLs, so they can be bookmarked and shared.

---

## 3. Intake flow (data collection)

The flow is versioned as `flowVersion` 19, and the interface as `uiVersion` v21. Desktop has a full-screen layout:

- **left rail:** the steps, each with a one-line description and a time estimate;
- **main area:** the question window;
- **right rail:** a stack panel that can be collapsed.

Mobile uses one column. The Continue button is centered at the bottom.

### 3.1 Welcome and consent
Covers what the study is, that it takes 3–5 minutes, that the person can share only what they want, and that progress is saved as they go. Consent is recorded with a timestamp (`consentAt`).

### 3.2 Stack — "What's in your daily stack?"
- **Search on the page.** The person searches the supplement catalog (Supabase RPC) and the medication menu (NDC-based RPC), with matches highlighted. They can also browse by type, with a preview flyout on hover, or enter an item by hand if it is not in the list.
- **Refine each item** (two columns on desktop). Fields:
  - product type (medication or supplement), and for medications the status (prescription, OTC, not sure), asked inline;
  - brand, dose and unit;
  - frequency, which gives the doses per day;
  - usual time(s);
  - purpose(s).
- **Usual-time options:**
  - wake-up;
  - with breakfast, lunch or dinner;
  - morning, afternoon, evening, bedtime;
  - pre or post workout;
  - before focused work or study (added in v21);
  - whenever I remember.
- **Catalog link.** Each item keeps its catalog key and canonical product ids, which link it to the curated product → ingredient mapping.

### 3.3 Routine — "Tell us about your daily routine"
- **Sleep window:** wake-up time and bedtime.
- **Meals:** typical times or windows, how meal timing works for them, skipping breakfast, intermittent fasting.
- **Anchors,** each one ticked on or off with a rough time:
  - meals: breakfast, lunch, dinner;
  - activity: workout, focused work or study; when on, v21 asks *how often: every day, most days, or a few days a week*;
  - drinks: coffee, tea, milk, juice;
  - custom anchors, with suggestions.
- **v21: "Anything that can't move?"** Up to 2 products the person must keep at their usual time, for example a prescription taken on waking.

### 3.4 Preferences — "Scheduling Preferences"
- **Grouping mode:**
  - maximum absorption (no limit);
  - keep it simple (1 or 2 times a day);
  - balanced (3–5 times a day, with an upper bound B).
- Preferred parts of the day (morning, midday, evening; leaving it empty lets the model choose), and whether they have a sensitive stomach.
- No default is preselected, so the answers are not anchored.

### 3.5 Review and submit
A summary of everything, with edit links. On submit, the person gets their schedule code. On the success page they can answer 3 optional About questions: their stage with supplements, where they get advice, and what they would most like help with.

### 3.6 Saving
- **During the intake:** the draft is kept in `localStorage` and synced to `intake_responses` as one JSON record. The record holds the full state, plus status, stage, `maxStepReached`, `completionPercent`, timestamps, `schedulerInput` and the version fields.
- **Editing:** someone who comes back can edit their submitted response, and the code stays the same.

### 3.7 `schedulerInput` (what the model reads)
```
awake            {wake, bed}
anchors[]        {id, label, kind: meal|event|drink|custom, time, days?}   days only for workout and focus
items[]          {productId, name, brand, productType, catalogKey, canonicalProductIds,
                  dose, doseAmount, doseUnit, frequency, dosesPerDay,
                  usualTime(s), usualAnchor, usualPeriod, medicationStatus, goals, isMedication, fixed}
grouping         {setting: max | simple_1 | simple_2 | balanced_3..5, case, mode, maxSessions, timePreference}
sensitiveStomach
```

---

## 4. Scheduling (offline)

1. The local adapter reads `schedulerInput` from new completed records and maps products to ingredients using the curated data.
2. It builds the model and solves it with Gurobi:
   - **current:** P1, magnitude weights;
   - **objective:** baseline score + desirable mechanisms − undesirable mechanisms + effect coordination − Θ + context compatibility;
   - **budget:** the number of intake events B, from the grouping setting.
3. It writes `schedule_json` to `intake_schedules` under the person's code.

**Status a person sees:**

| Status | What the page shows |
|---|---|
| `pending` / `processing` | "usually ready in 2–3 days" |
| `ready` | the schedule page |
| `needs_review` | manual review by the study team |
| `not_found` | the code does not exist |

**Schedule JSON fields:**
- **existing:** `summary`, `sessions[]` (time, label, items with dose, instruction and evidence refs), `evidence[]` (with strength), `notes`, `warnings`, `comparison` / `offer` / `alternatives` (the "switch to a simpler schedule" prompt);
- **v21, optional:** `slots`, `pairs`, `fixed_anchors`, item `context` and `fixed`, `tradeoffs`, `diagnosis`, `weights`, `default_gap_h`. They are documented in `v21_schedule_json_contract.md`.

---

## 5. Result page (v21)

### 5.1 The five sections
A left "On this page" menu highlights the section in view.

1. **Stack check.**
   - Counts: pairs that work better together, pairs to keep apart, times a day in the schedule, items kept at a fixed time.
   - An interaction network and a list of pairs; the reason for each pair shows on hover or tap.
   - A one-line verdict from the paper's clusterability test (Davis 1967): either nothing needs to be kept apart, or the stack fits together cleanly, or *one trade-off can't be avoided* (with the bundle that causes it).
2. **Suggested schedule.** The optimizer's schedule, unchanged, with the note "a starting point; you can move things".
3. **Which would you pick?** (v22). 2–4 paired comparisons built from the person's own stack. Type A keeps the same times a day and trades helpful pairings against conflicts; type B trades times a day against how good the schedule is. Each option shows three separate totals (absorption gain, interaction loss, times a day) and never a combined score (v23). These choices are the data for estimating λ and p (see the contract doc, §6).
4. **Try changes.**
   - Board: four slots (T1 waking, empty stomach / T2 breakfast / T3 lunch or dinner / T4 bedtime). Fixed items are locked.
   - Control: "How many times a day suits you?" The person picks a number, and the page re-plans for that B straight away.
   - Moving: drag (desktop) or a menu (all devices).
   - Live panel, in words: times a day, helpful pairs taken together, pairs kept apart and items at a time that suits them, each compared with the suggested schedule; plus every rule that changed, with its grade (strong / moderate / mild) and reason. It also shows the same three totals; no combined score (v23).
   - Saving: "Save my version", with optional reasons for moving.
5. **Feedback.** The existing follow-intention question and free text.

### 5.2 One internal score (never shown combined; the three parts are shown separately since v23)
```
overall = absorption − interaction risk − friction_cost × (times a day − 1)
absorption       = Σ b⁺ + Σ φ⁺ + Σ γ(context match)
interaction risk = Σ b⁻ + Σ Θ       (pair in the same slot, or less than ΔT apart; ΔT = 4 h by default)
must-follow rules = constraints (never traded; a move that breaks one is flagged in red)
```
- **Default weights:** b by Strength (0.289 / 0.465 / 1.129), γ = 0.289, friction cost = 0.30. They sit in one parameter object, and the schedule JSON can override them for each person (`weights`).
- **How options are found:** the browser searches every placement when there are up to about 9 movable items (4 slots). Above that, it uses a heuristic that moves one item at a time. No solver runs in the browser.

### 5.3 What the result page saves
Each save is one row in `intake_schedule_choices`, appended rather than overwritten. It holds:
- the arrangement and the items moved;
- the option chosen, and the options shown with their scores;
- the number of times a day asked for;
- every action, with a timestamp;
- the reasons given;
- the scores of the saved version and of the suggested schedule;
- the parameter values that were on screen (`params_used`).

This is the interface for later calibration of the friction cost, λ and the context weights from revealed choices.

---

## 6. Measurement and versions

| Version field | Current | Changes when |
|---|---|---|
| `flowVersion` | 19 | intake questions or the record structure change |
| `uiVersion` | v23 | interface release |
| `FEEDBACK_WORDING_VERSION` | v2 | wording of the feedback and switch prompts changes |
| `JOURNEY_WORDING_VERSION` | j5 | wording of the result-page options or reasons changes |

- **Admin view:** response list with status and current step, detail view, and CSV export (one row per respondent, with the stack, routine, preferences and About answers flattened; v21 adds `workout_days` and `focus_days`).
- **Funnel:** `maxStepReached` and `completionPercent` support a drop-off analysis by step.

---

## 7. Interface and wording principles

Several of these come from studying Examine:

- **Full-screen layout on desktop:** left rail for steps, main question window, right rail for context. Mobile uses one column.
- **Clear names:** every menu item and section title has a clear name and a one-line description.
- **Progressive disclosure:** details appear on hover on desktop, and on tap on touch devices.
- **Progress always visible:** progress segments in modals, and steps marked in the rail.
- **One primary action per screen:** large and centered.
- **Wording:**
  - everyday words for actions and results: times a day, keep apart, work better together;
  - precise terms for the evidence: interaction, absorption, prescription, published studies;
  - survey questions are not reworded, so data stays comparable over time.
- **Honesty:** scores are described as rule-based and "not health outcomes". Must-follow rules are never traded away. The example page is labelled as sample data.

---

## 8. Structural gaps, and what to learn

Ranked by value to the research and to users, against the effort needed.

### 8.1 High priority

| Gap | Why it matters | What to learn / how |
|---|---|---|
| **No adherence data.** The loop ends at "Save my version". | Adherence is the outcome that justifies simplicity (the adherence paradox). Without it, the friction cost can be calibrated only from stated choices, not from realized behaviour. | Medisafe and MyTherapy: a daily check-in ("took it / skipped / late"). Lightest version: an `.ics` calendar export of the schedule, plus an optional weekly one-tap check-in link using the code. Store it in a separate `intake_checkins` table. |
| **No instant feedback after submitting.** The schedule takes 2–3 days. | People leave before they see any value; fewer return with their code. | Show the Stack check (interactions found, clusterability verdict) right after submit. This needs a `get_stack_rules(product_ids)` RPC that returns `pairs`. The full optimized schedule can follow later. |
| **No way to tell people their schedule is ready.** | Return visits depend on memory. | Optional contact only for notification, stored apart from the research record, or "add a reminder to my calendar" on the success page. |
| **The adapter does not yet send v21 fields** (`pairs`, `slots`, `context`, `fixed_anchors`). | Without them, real results show only the basic schedule (no Stack check, no scored Try changes). | Extend the adapter output first; everything in the browser is already in place. |
| **No Chinese version.** | RedNote is one of the main stack sources; Chinese-speaking users cannot use the platform. | Put the text in a separate string table and add a `?lang=zh` route. Keep wording versions per language. |

### 8.2 Medium priority

| Gap | What to learn / how |
|---|---|
| **Evidence is not visible per pair.** Each pair shows a reason but no source. | Examine: an evidence grade with a clickable citation and a "last updated" date. Show the source and confidence on each pair (`evidence_ids` already exist in the contract). |
| **The ingredient layer is invisible.** People see products; rules act on ingredients. | Show "This product contains: …" on hover, as SuppCo does. It builds trust and helps people catch a wrong match, which improves data quality. |
| **No queue for items entered by hand.** | Admin list of unmatched items → map to the catalog → re-run. This also becomes the record of how the catalog grows. |
| **No experiments.** The platform cannot yet test how framing or defaults change choices. | Assign a random arm (`arm` field) for default B shown or not, option order, and score display (numbers vs words only). This turns the platform into a field experiment in its own right, valuable for the PhD agenda. |
| **No change over time.** Each schedule is a snapshot. | Version schedules per code (v1, v2…) when the stack changes. This makes it possible to study how stacks evolve and the marginal value of adding a supplement. |
| **Multiple doses a day.** The option search in the browser skips stacks where a product appears in more than one slot. | Let the backend send `tradeoffs` for these stacks, or extend the search to treat doses as linked units. |
| **Doses of the same product taken at different times.** | Needs a rule for the minimum spacing between doses of the same product. Add it as a pair of a product with itself (`a = b`, with `min_gap_h`). |

### 8.3 Lower priority, or technical

| Gap | Note |
|---|---|
| **Build method** (a 400 KB single file plus a patch script) | Safe for now; every patch is checked. Splitting into modules would make future work easier, at a one-off cost. |
| **Accessibility** | Drag has a menu alternative and there are aria labels. A full screen-reader pass and contrast check are not done. |
| **Data retention and deletion** | Write a retention period and a "delete my data by code" route into the About page and the backend. |
| **Legacy fields** (`participant.firstName`, `email`…) | They are no longer asked for but are still in the state. Remove them from the record, or document them as unused. |
| **Real backend test** | v21 was tested with a stubbed backend only. Run one end-to-end test with real Supabase: submit, the adapter writes a schedule, lookup, save choice. |

### 8.4 What to learn from comparable products

| Product | Worth borrowing | Already used |
|---|---|---|
| Examine | evidence grades, guides by goal, combos (core plus specialised), FAQ, clear navigation, hover details | navigation, hover, one-line descriptions, layout, "How it is built" |
| SuppCo / Function | stack import from photos or barcodes, product → ingredient transparency, stack analysis | — |
| Medisafe / MyTherapy | reminders, check-ins, adherence reports, caregiver mode | — |
| myCircadianClock | logging intake against meal and sleep times; data on the time of day | anchors, the four-slot day |
| Cronometer / MyFitnessPal | barcode scanning, quick re-logging of a "usual" stack | — |

### 8.5 Suggested order
1. Adapter output for the v21 fields, plus one real end-to-end test.
2. A rules RPC, so the Stack check appears straight after submit.
3. Calendar export and a minimal check-in (adherence data).
4. Evidence per pair, and the ingredients shown on hover.
5. Chinese version.
6. Random arms for framing and defaults.

---

## Files

- `index.html`: platform build v21.
- `v21_save_schedule_choice.sql`: table and RPC for result-page choices.
- `v21_schedule_json_contract.md`: scoring model, JSON fields and saved data (also in the project).
- Build and tests: `patch.py`, `new_css.css`, `new_js.js`, `test/` (local working copy).
