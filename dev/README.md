# dev/ — how `index.html` is built and checked

GitHub Pages serves only `index.html` and `stack_rules.json` from the repository root.
Everything in `dev/` is for building and testing; the site does not load it.

## build/ — rebuild index.html

`index.html` = `build/index.base.html` (the v19 intake page) + the patches in `patch.py`
+ `new_css.css` + `new_js.js`. To change the page, edit `new_js.js` / `new_css.css`
(or add a `rep(...)` block in `patch.py`), then rebuild from the repository root:

```bash
cd dev/build
python3 patch.py index.base.html ../../index.html new_css.css new_js.js
```

The script stops with an error if any patch no longer matches the base page, so a
silent half-patched page cannot be produced. Small text fixes can also be made directly
in `index.html`, but then copy the same fix into `new_js.js`, or the next rebuild will undo it.

## tests/ — check the page before you upload it

Headless browser tests against a fake Supabase (`stub.js`), so they never touch real data.

```bash
pip install playwright && playwright install chromium   # once
python3 dev/tests/instant.py     # instant schedule after submit: check, schedule, questions, save payload
python3 dev/tests/tasks.py       # choice questions on the schedule page
python3 dev/tests/journey2.py    # Try changes panel, mobile overflow
python3 dev/tests/small.py       # intake pages at three screen sizes
```

Each prints `ERRORS []` when everything is fine; screenshots go to `dev/tests/shots/`.
To use your own Chrome instead of Playwright's: `CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" python3 dev/tests/instant.py`.

## bench/ — the in-browser heuristic against the exact optimum

Standard check: same instances, same objective, solved to proven optimality by a MILP.

```bash
# 1. run the page's own scheduling code (taken from dev/build/new_js.js) on the consumer stacks
node dev/bench/browser_runner.js dev/build/new_js.js stack_rules.json \
     ../drugscheduler-datasets/staging/model_ready_general_people_consumer_groups_v4.json /tmp/bench.json
#    (LIMIT=50 node … runs only the first 50 stacks)
# 2. solve the same instances exactly and compare
python3 dev/bench/milp_check.py /tmp/bench.json /tmp/bench --solver gurobi   # or --solver highs (no licence)
```

Output: `/tmp/bench_rows.csv` (one row per stack × times a day) and `/tmp/bench_summary.md`
(share optimal, optimality gap, run time, by stack size). First result: `result_2026-12-05_first50stacks.md`.
