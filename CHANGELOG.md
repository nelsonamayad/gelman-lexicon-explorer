# Changelog

Version numbers count features. A new major version adds a new kind of
experience to the site; a minor version refines what is already there. The
home page shows the current version, and `VERSION` holds it for the checks.

## [2.0] – 11 December 2026

The learning release: every entry becomes a guided experiment.

### Added

- **A guided experiment on all 155 entries**, generated from one lesson file
  per entry (`learning/entries/<slug>.json`, validated against
  `learning/schema.json`) and wired to the page's existing simulation:
  - *At a glance*: what the idea is and when it matters, with tags for level,
    lesson mode and time.
  - Learning objectives and a prediction made before running anything; the
    answer is revealed only after the reader commits.
  - Three scenarios (Baseline, Contrast, Stress), each changing the model, not
    just the random seed.
  - Up to four labelled results, each with a definition, a unit and its origin
    (formula, Monte Carlo, toy-model output or user choice); results that can't
    be computed show *N/A* with the reason.
  - A side-by-side comparison of two frozen runs (A and B).
  - An explanation with assumptions and the conditions under which the result
    stops holding.
  - *Check your learning*: one question with feedback on every option and
    unlimited retries.
  - *Try it in research*: one concrete thing to do in the reader's own work.
  - Share and reproduce: the address bar records the scenario and settings, and
    the reader can download settings and results (CSV or JSON), record-level
    simulated data where there are any, and the R and Python versions with the
    current settings filled in.
- **Three lesson modes**: statistical mechanism (72 entries), decision exercise
  (32) and toy model (51). Toy-model lessons say what they are not evidence
  about; every lesson states its simulation type and how it was tested.
- **Twelve advanced applications**: reproducible base-R mini-studies
  (`learning/applications/*.R`) with a research question, design, estimand,
  assumptions, evaluation and interpretation, linked from the entries' *Try it
  in research* sections.
- **[I want to understand…](problems.qmd)**: ten common research problems, each
  linked to the entries and the tour that address it. Linked from the navbar
  and the home page.
- **Progress without an account**: entries are marked complete after a
  prediction, an experiment and an attempted check (a right answer isn't
  needed). Progress is kept only in the browser (`gelman-lexicon-learning:v1`),
  shown on each tour and on the new [Your progress](progress.qmd) page, which
  can clear it. A *Next concept* suggestion follows the tours and related
  entries.
- **Tests**: `scripts/check_learning.py` (schema, coverage, uniqueness,
  give-away answers, generated blocks, version agreement); unit tests for the
  lesson controller and reference values; a browser test of every entry's
  lesson end to end, including a shared link that restores the same state;
  reference values checked in the browser against R; responsive layouts at
  360, 390, 768 and 1280 px; axe-core, keyboard, reduced-motion,
  failure-handling and privacy checks. All run in CI.
- `scripts/learning_report.py`, which writes a coverage report from the
  lessons and the test outputs (kept locally, like the site reviews).

### Changed

- Entry pages now put the simulation and its guided experiment first, then the
  explanation (*What it is*, *Why it matters*, *How it works*). Every original
  section keeps its heading and anchor.
- The more technical material is folded into collapsed callouts, colored by
  content, that readers open on request: *How it works* and the lesson's
  explanation (blue notes), the lesson's assumptions and boundary cases
  (orange caution), and the advanced mini-studies (green tips). The limits of
  each demonstration stay visible (yellow warning). Callout headers are
  keyboard-operable buttons named by their type and title, and the folded text
  shows without JavaScript and when printing.
- Simulations extended where a lesson needed a substantive third scenario,
  always in the Observable JS, R and Python versions together: Mister P, The
  Pinch-Hitter Syndrome, The Chris Rock Effect, The Status-Reversal Heuristic,
  A picture plus 1000 words, That toothpaste feeling and The worst visual
  display of all time.
- Corrected the readout of *End of novel. Beginning of job.*, which said that
  slower insight always means switching to finishing sooner; with the formula
  on the page, that holds only when delay is costly.
- *Start here*, the About page, the page template and the README describe the
  new page layout, the learning features and their privacy.
- If a reader has accepted analytics, the lessons count a few events
  (experiment started, prediction submitted, scenarios compared, check
  attempted, entry completed), at most once per page, carrying only the entry
  number.

### Migration notes

- Links to entry pages and to their sections (`#what-it-is`, `#how-it-works`
  and so on) keep working.
- Shared experiment links use `?lx=1&preset=<id>&x.<control>=<value>`. Links
  without these parameters open the defaults, and malformed or out-of-range
  values fall back to the defaults.
- Saved progress is new in this version, so there is nothing to migrate.
- Version numbering: the releases tagged `v0.9`, `v0.9.1` and `v0.11` were the
  steps toward version 1.0 below.

## [1.0] – 15 November 2026

The explorer before the learning layer, as of commit `0da85dd`. Released in
steps tagged `v0.9` (12 November 2026), `v0.9.1` (12 November) and `v0.11`
(13 November), followed by incremental rendering and a new logo.

- A page for each of the 155 entries in Gelman's lexicon, with his definition,
  an explanation checked against the source, an interactive Observable JS
  simulation, key takeaways and related entries.
- The same simulation in R and Python on every page, runnable in the browser
  with webR or Pyodide; *Reset to defaults* and a CSV download.
- Four guided tours, six themes, five kinds, reading levels, a searchable table
  and a random entry; *Try it in R* labs for four entries.
- Light and dark mode, accessible chart descriptions, consent-gated analytics,
  and checks for every entry's structure, code and browser behavior in CI.
