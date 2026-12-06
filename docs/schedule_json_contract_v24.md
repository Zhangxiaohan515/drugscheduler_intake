# StackOptimize v24 — schedule page and instant schedule: model, JSON fields, and what is saved (2026-12-05)

Versions in this build: `uiVersion` **v24**, `JOURNEY_WORDING_VERSION` **j6**, experiment id **e3** (`score_display: 'counts'`), rules file `stack_rules.json` version 1. Earlier builds: v21 (journey), v22 (no combined score), v23 (per-dimension totals, j5, e2).

The schedule page (`?view=schedule`) now runs in four steps: **Stack check → Suggested schedule → Your choice → Try changes**, then Feedback. A sample is at `?view=schedule&demo=1`. Every new field below is optional. A schedule written in the old format still shows "Suggested schedule", "Try changes" (with no rule scoring) and Feedback, the same as before.

## 1. One internal score (not shown to users since v22)

The score has three terms, built on the structure of P1 (the magnitude-weights scheduling model):

```
overall = absorption − conflict risk − friction_cost × (intake times − 1)

absorption    = Σ b⁺  (helpful mechanism pairs that share an intake time)
              + Σ φ⁺  (helpful effect pairs that share an intake time)
              + Σ γ   (items placed in a slot that matches their context tag)
conflict risk = Σ b⁻  (clashing pairs in the same slot, or closer than ΔT)
              + Σ Θ   (clashing effect pairs, same rule)
hassle        = number of intake times used (Σ y_k over all slots); fixed habits such as coffee are not counted
```

- **Firm rules** (`hard:true`, for example a severe prescription interaction) are constraints, not penalties. The option search never breaks them. A move by the user that breaks one is flagged in red, and it adds nothing to conflict risk.
- **The baseline term** ι·f per dose is the same for every arrangement, so the page leaves it out.
- **What users see (v24):** three dimensions shown as **counts by level, never weighted numbers** — Absorption boosts (helpful pairs together + timing matches, broken down strong / moderate / mild / timing), Interaction clashes (pairs not kept apart, by level, plus must-follow), and Times a day. Weighted sums would reveal the prior weights (a reader can subtract 1.13 − 0.47), so they stay in the saved payload only. Plus the concrete attributes behind them (pairs together or apart, graded strong / moderate / mild, timing matches). There is **no combined score**. The combined score is used only inside the page to build the suggested arrangement and the comparison questions, and it is saved for analysis. The page wording keeps everyday words for actions and results ("times a day", "keep apart", "work better together") and precise terms for the evidence (interaction, absorption, prescription, published studies).

### Default parameters

All parameters live in one object (`J_W` in the code). The schedule JSON can override them for each person through `weights{}`.

| key | default | meaning |
|---|---|---|
| `minor` / `moderate` / `major` | 0.231 / 0.392 / 0.916 | b used when a rule has no literature r: ln of the magnitude model's median fold change (1.26 / 1.48 / 2.50) |
| per rule (rules file) | \|ln r_pq_final\| | rules with a literature r use their own magnitude, the same formula for positive (r > 1) and negative (r < 1) rules; the gain/loss balance is λ, left to the choice data |
| effect rules | 0.851 (+) / 0.815 (−) | 75% quantile of \|ln r\| of literature-r mechanism rules of the same sign |
| `context` | 0.289 | γ for a context match |
| `friction` | 0.30 | cost of each intake time after the first |
| `gap_h` | 4 | default ΔT for clashing pairs (`default_gap_h` at the top level also works) |

These are placeholders. The structure is fixed; the values are meant to be calibrated later (see §4).

## 2. Slots, context tags, fixed items

- **Slots (`slots[]`).** Any number of slots works; the board, the search and the questions read them from `slots[]`, so a backend schedule with 5 or 6 times needs no folding. The page default (demo) is 5: T1 on waking (empty stomach), T2 breakfast, T3 lunch, T4 dinner, T5 bedtime. The instant schedule uses the person's own times (§7). Each slot has `{id, label, time, context:['fasting'|'meal'|'bedtime']}`. All slots appear on the board, so an unused slot is still a place to move things to.
- **Context tag per item (`context`).** One of `with_meal`, `empty_stomach`, `bedtime`, or omitted (no preference).
- **Fixed items.** On an item, `fixed:true` locks it to its slot. A fixed habit that is not a product goes in `fixed_anchors[] {key, name, slot, note}` (for example, morning coffee); it can take part in `pairs`. On the intake side, people can now mark up to 2 products as fixed. This is sent as `schedulerInput.items[].fixed`.

## 3. JSON fields the scheduler can add (all optional)

```
sessions[].id                         slot id (T1..T4), matching slots[]
sessions[].items[].key                one key per product (product_id works)
sessions[].items[].fixed / .context   see §2
slots[]                               see §2
fixed_anchors[]                       see §2
pairs[]    { a, b, sign:'+'|'-', kind:'mechanism'|'effect', strength:'minor'|'moderate'|'major',
             weight?(= b, overrides strength), hard?, min_gap_h?, text?, evidence_ids? }
items[]    { key, allowed_sessions?:[slot ids], allowed_reason? }   firm placement limits
tradeoffs[]{ id, title, summary?, gives_up?[], retention_pct?, assignment:{key: slotId} }
diagnosis  { clusterable?, groups_needed?, note? }                   overrides the page's own check
weights    { minor, moderate, major, context, friction, gap_h }      per-person parameters
default_gap_h
```

When `tradeoffs` is missing, the page computes its own options:

- **Up to about 9 movable items:** it tries every placement in the 4 slots (4⁷ ≈ 16k for 7 items, instant).
- **Larger stacks:** a heuristic moves one item at a time from the suggested schedule until no move helps.

No solver is needed in the browser. The MILP stays on the backend, where you can use it if you want.

**Stack check** uses the paper's clusterability test. Products joined by helpful pairs form bundles; the stack can keep every rule exactly when no clashing pair falls inside one bundle. Pairs with rules of both signs count as clashing.

## 4. What is saved (the calibration interface)

`save_schedule_choice_by_code(p_code, p_wording_version, p_choice)` adds one row per save to `intake_schedule_choices`. The SQL is in `v24_save_schedule_choice.sql` (v21 plus acceptance of codes that have a completed intake but no schedule yet). Each `p_choice` holds:

- **`metrics`:** absorption (split into mechanisms, effects and context), interaction risk (`loss`), effort (`friction`), friction cost and overall, for both the saved version and the suggested schedule. Also pair counts and firm rules broken.
- **`arrangement` and `moved`:** where each item ended up, and which items moved from where to where.
- **`chosen_option`:** which option was picked, including "keep the suggested schedule".
- **`options_shown`:** the absorption, interaction risk, effort and overall of each option that was shown.
- **`times_a_day_asked`:** the number the person asked for with the "How many times a day suits you?" control.
- **`actions[]`:** every move, option click, times-a-day click and reset, each with a timestamp.
- **`reasons[]`:** why they moved things — fits my day, would forget it at that time, food or stomach, fewer times a day, other.
- **`params_used`:** the exact parameter values that were on screen.

Together with the existing feedback ("How likely are you to follow this schedule?") this supports revealed-preference calibration, for example:

- **friction cost:** from how often people trade conflict risk for fewer intake times;
- **the loss-to-gain ratio λ:** from choices among options;
- **context weights:** from moves with a "food or stomach" reason.

**Not collected yet:** adherence or check-ins (打卡). That would need a return visit or a reminder flow; it is the natural next step.

## 5. Wording versions

- Result page wording: `j3` (sent with every save).
- Feedback and switch-offer wording: `v2`. The offer now says "keeps X% of the benefit of the best schedule we found" instead of "interaction-aware score".
- Intake survey questions are unchanged, so earlier responses stay comparable. Only helper text, button labels and result-page text were reworded.

## 6. Choice experiment (v22, 2026-12-05)

### What changed on the page
- **Two kinds of weight, treated differently.**
  - *Within a dimension:* rule strengths (|log r|) and the timing match γ are known inputs, so each dimension gets its own total. Absorption gain = Bonus, Interaction loss = Conflict, and Times a day = Friction are shown separately (v23, `score_display: per_dimension`).
  - *Between dimensions:* λ and p are what we estimate, so **no combined score is shown anywhere**. A combined score would anchor choices on our own λ = 1 and p = 0.30.
- What people see on screen is exactly the model's Bonus, Conflict and Friction, so the estimated λ and p are in clear units.
- Step 3, "Which would you pick?", replaces the option cards. It is a short set of paired comparisons, one at a time, built from the person's own stack. Each card shows the three totals and the attributes that differ.
- "Try changes" shows the same three totals, plus counts, compared with the suggested schedule.
- The wording version is now `j5`, the experiment id is `e2` and `uiVersion` is v23.

### Model to estimate (offline)
```
U = Bonus − λ·Conflict − p·Friction        (scale normalised on Bonus)
Bonus    = Σ b⁺ + Σ φ⁺ + Σ γ                (context matches folded into Bonus)
Conflict = Σ b⁻ + Σ Θ                       (pair in the same slot, or closer than ΔT)
Friction = number of intake events (times a day)
```
- **λ**: bonus vs conflict.
- **p**: goodness (Bonus − λ·Conflict) vs friction.

Only these ratios are identified. Bonus and Conflict share the |log r| scale, so λ > 1 means people weigh a loss in absorption more than an equal gain. λ̂ can be fed into the asymmetric penalty in P1 (p = λm).

### How the questions are built (in the browser)
1. **Candidates.** For each λ in {0.25, 0.5, 1, 2, 4} and each B from 1 to the number of slots, take the best schedule with at most B times a day that breaks no must-follow rule. The search is exhaustive when there are at most 65,536 placements; otherwise a multi-start heuristic (current schedule, everything at one time, random starts; one-item moves and two-item swaps). Duplicates are removed by (Bonus, Conflict, Friction).
2. **Type A (identifies λ).** Two candidates with the same Friction, where one has both higher Bonus and higher Conflict. The implied indifference ratio is ΔBonus / ΔConflict.
3. **Type B (identifies p).** Two candidates with different Friction (a difference of 1 is preferred), where the one with more times a day has higher goodness at λ = 1. The implied ratio is Δgoodness / ΔFriction.
4. **Minimum trade-off (e3).** A pair is kept only if each side differs by at least the weight of one mild rule (ln 1.26 = 0.231): type A needs ΔBonus ≥ 0.231 and ΔConflict ≥ 0.231; type B needs Δgoodness ≥ 0.231. If no pair passes, the "Which would you pick?" block is not shown, so near-ties do not add noise (attenuation) to the estimates.
5. **Selection.**
   - Up to 2 tasks of each type.
   - The first task is the one whose implied ratio is closest to the prior (λ = 1, p = 0.30), which is the most informative point.
   - The second must differ from the first by at least a factor of 2 (spread).
   - Ties go to the pair with fewer differing attributes.
6. **Randomisation.** Task order and left/right position are random, using `crypto.getRandomValues`.
7. **Display.** Each card shows the three counts by level and lists only the attributes that differ between the two schedules. The full schedule is available on request. There is also a "No preference" button.

Answers are saved automatically after the last question, and again with every "Save my version".

### Saved per task (`p_choice.tasks[]`)
```
id, position, type: A|B, implied_ratio, left: x|y, chosen: x|y|none, rt_ms,
x / y: { bonus, conflict, friction, bonus_parts{mechanisms, effects, context}, arrangement }
```
The record also holds `p_choice.experiment = { id: 'e3', score_display: 'counts', lambda_grid }`, `p_choice.source = 'instant' | 'schedule_page'`, and for instant saves `p_choice.rules = { version, built_at }`.

### On identification
- Type A tasks hold Friction fixed and vary only Bonus and Conflict. They are the main source of identification for λ.
- Type B tasks vary Friction, but Bonus and Conflict usually change too. So p is estimated jointly with λ, not read off type B alone.
- Together the two types give a full-rank design. In the paper, describe them as "the main identifying variation for λ and for p", not as "orthogonal".

### Building the estimation data
- One choice set per task, with two alternatives. `chosen = none` is either dropped or modelled as indifference.
- Conditional logit on (Bonus, −Conflict, −Friction), giving λ̂ = β_conflict / β_bonus and p̂ = β_friction / β_bonus.
- Mixed logit or interaction terms for heterogeneity: stack size, routine, the About answers, reasons.
- Arrangements dragged in "Try changes" are **not** part of the main estimation, because the choice set there is made by the person. They serve as a robustness check (inverse optimisation inequalities).

### Known limits and next steps
- A type A task exists only when the stack has a real trade-off (non-clusterable, or with conflicts under a limit on times a day). So p will have far more observations than λ.
- Small stacks yield few distinct candidates; the example stack gives one A task and one B task. More values in the λ grid, or a finer grid, would give more pairs.
- Planned random arms (not active yet; `EXPERIMENT.framing_arms` is the switch): counts only vs numbers shown (an anchoring test), and the default number of times a day. Each arm splits the sample, so turn them on only once there are enough people per arm. These estimate how display and defaults affect choices, which is a separate question from λ and p.
- The backend "switch to a simpler schedule" prompt still shows a percentage. It is an older measured question; decide whether to keep it while the experiment runs.

## 7. Instant schedule (v24)

Shown on the success page right after submit, built entirely in the browser. No Supabase or solver is needed to show it; saving the answers still uses Supabase.

**Rules data.** `stack_rules.json` sits next to `index.html` and is built by `build_stack_rules.py <dataset_dir> <out.json> <rule_parameters_sheet>` from `staging/dataset` in the dataset repo and the Rule_Parameters sheet. It holds:
- products (PROD → ingredients and a context tag from `setting_type`);
- ingredient → mechanism ids;
- rules with sign, weight, minimum gap and a one-sentence reason.

Source URLs, full evidence text and r values are left out. Filters:
- only rules with confidence high / medium-high / medium are included;
- effect rules with polarity `undefined` are dropped;
- the 47 "PD (PK-induced hard rule)" rules are must-follow;
- `default` and `delta H` gaps use ΔT = 4 h.

The file is public (anyone can open it), like the dataset repo itself.

**Pairs between two items.** Every rule in either direction, between their mechanism ids and their ingredient ids. Rules of one sign are summed. A pair can therefore have a + entry and a − entry. A must-follow rule makes the pair "keep apart" whatever its sign, because a harmful rise in exposure is a reason to separate too.

**Intake times.** These are the person's own events:
- on waking (from wake time);
- breakfast, lunch and dinner (unless turned off);
- bedtime (from bed time);
- workout and focus, if on, and any events they added;
- "+ Add a time of day" on the result page.

Coffee, tea and milk taken most days become fixed anchors: they join the nearest time within 30 min, or get their own time.

**Doses.** An item taken k times a day becomes k doses (`id`, `id~2`, …), with a must-follow rule that they are at least 6 h apart. Every dose can be placed and dragged. A backend adapter can use the same convention.

**Context.** "Required" settings (meal_required, bed_empty_required) limit the item to times with that context. "Preferred" settings add γ when met.

**Times a day.** B comes from the preferences:
- simple: 1 or 2;
- balanced: 3–5;
- max absorption: no limit.

The search minimises [must-follow broken, times a day above B, −net, times a day].

**Not covered yet.** Prescription medicines entered from the NDC list have no product mapping, so no rules apply to them. They are placed by timing only, and the page says so.

**Role of the backend solver.** Gurobi remains the reference:
- it handles exact minimum gaps and larger stacks;
- it is the benchmark for measuring how far the browser heuristic is from the optimum;
- it is the source of the 2–3 day schedule.

The instant schedule is a first look and is labelled as one.

### Effect size per pair (v24)
`pairs[].effect = { r, estimated, on }` (optional) is the size of the strongest rule in the pair, in natural units:
- `r` is the fold change in the affected item's exposure, e^(sign·m);
- `on` is the key of the item it acts on;
- `estimated: true` means there is no literature r, and the typical size for the rule's strength is used (×1.26 / ×1.48 / ×2.50, or the inverse for a clash).

`pairs[].n_rules` gives the number of rules of that sign that were summed. Effect rules and must-follow rules carry no size.

The page shows the size as a tag on each Stack check row (for example "Iron −55%", dashed and marked "est." when estimated), and as a phrase in the choice-question lines and the Try changes list (for example "lowers zinc absorption by about 50%"). There is still no total per dimension.

When a pair has a measured size, the strong / moderate / mild label follows that size, with cut points at the midpoints of the median sizes: |ln r| ≥ 0.654 strong, ≥ 0.312 moderate, otherwise mild. This keeps the label in step with the number shown. The rules file keeps the original strength label (field 9) and a size-source flag (field 10: L literature, S estimated, Q effect, H must-follow).

## 8. Version table

| constant | value | where |
|---|---|---|
| `uiVersion` | v24 | saved with every intake record |
| `JOURNEY_WORDING_VERSION` | j6 | `p_wording_version` on every choice save |
| `EXPERIMENT.id` / `score_display` | e3 / counts | `p_choice.experiment` |
| `FEEDBACK_WORDING_VERSION` | v2 | feedback RPC |
| rules file | version 1, built 2026-12-05 | `p_choice.rules` (instant saves) |

Rows saved under e2 (v23) showed weighted per-dimension totals; analyse them apart from e3.
