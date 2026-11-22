# Andrew Gelman Statistical Lexicon Explorer

**Every entry in Andrew Gelman's [Handy Statistical Lexicon](https://statmodeling.stat.columbia.edu/2009/05/24/handy_statistic/), explained, with an interactive simulation that runs in your browser.**

[![Check and publish](https://github.com/nelsonamayad/gelman-lexicon-explorer/actions/workflows/publish.yml/badge.svg)](https://github.com/nelsonamayad/gelman-lexicon-explorer/actions/workflows/publish.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue.svg)](LICENSE)
[![Text: CC BY 4.0](https://img.shields.io/badge/text-CC%20BY%204.0-lightgrey.svg)](https://creativecommons.org/licenses/by/4.0/)

**Visit the site: <https://gelman-lexicon-explorer.netlify.app>**

Since 2009, Andrew Gelman has kept a running list of short, funny names for
"important methods and concepts related to statistics that are not as well
known as they should be": the statistical significance filter, the garden of
forking paths, the kangaroo, the piranha principle, Mister P, and 150 more.
This site is an homage to that list. It gives each of the 155 entries its own
page, so you can move the sliders and watch the idea happen in a guided
experiment, and read what it is, why it matters, and how it works.

> This is an independent study aid. It is not affiliated with, endorsed by or
> reviewed by Andrew Gelman. The entry names and definitions are his; the
> explanations and simulations are ours, and so are any mistakes in them.

## What you'll find

- **155 entries**, one page each, in the order of Gelman's list. Every page has
  the same shape: Gelman's definition, *At a glance*, the simulation with its
  guided experiment, *Check your learning*, then *What it is*, *Why it
  matters*, *How it works*, *Try it in research*, key takeaways, related
  entries, and the source. The more technical material (the mechanism step by
  step, a lesson's assumptions, the advanced mini-studies) is folded into
  colored boxes that open on request; the limits of each demonstration always
  stay visible.
- **A guided experiment on every page.** Predict what will happen, run three
  scenarios (Baseline, Contrast, Stress), compare two runs side by side, read
  why the result comes out as it does and where it stops holding, and answer
  one question with feedback on every option. Results are labelled with their
  units and origin (formula, Monte Carlo, toy model or your own choice), and
  toy models of aphorisms say plainly that they aren't evidence about real
  institutions. A link copied from the address bar reopens the same
  experiment, and the settings, results, simulated data and the R and Python
  code with your settings can be downloaded. Twelve entries add a
  reproducible base-R mini-study.
- **An interactive simulation on every page**, written in
  [Observable JS](https://quarto.org/docs/interactive/ojs/) with seeded random
  numbers, so a given seed always reproduces the same picture. Each one is
  built so that the default settings show the entry's point.
- **The same simulation in three languages.** Under every chart, *Show
  simulation code* has tabs for the Observable JS that runs on the page and for
  R (base R only, with numbered annotations that explain the key lines) and
  Python (NumPy and Matplotlib), ready to copy, or to run in the browser with
  one click ([webR](https://docs.r-wasm.org/webr/latest/) and
  [Pyodide](https://pyodide.org), loaded only when you ask). *Reset to
  defaults* and a CSV download sit under every chart.
- **[Try it in R](https://gelman-lexicon-explorer.netlify.app/r/)**: a few
  simulations rewritten in R that you can edit and run in the browser with
  [webR](https://docs.r-wasm.org/webr/latest/), nothing to install.
- **Ways in.** An [I want to understand…](https://gelman-lexicon-explorer.netlify.app/problems.html)
  page that starts from ten common research problems; a twelve-stop
  [Start here](https://gelman-lexicon-explorer.netlify.app/start-here.html)
  tour and three shorter tours (for reviewers, survey researchers and Bayesian
  beginners); a level tag on every entry, from introductory to advanced; six
  themes (from *Noise and evidence* to *How science behaves*) and
  five kinds (methods, principles, fallacies, laws and aphorisms, advice); a
  searchable table of everything; and a random-entry button. Completed entries
  are ticked on the tours and listed on a progress page, kept only in your
  browser.
- **Source checks.** Each page says whether its explanation was checked
  against the post or paper the entry links to, and where the page goes
  beyond the source it says so.
- **Light and dark mode**, keyboard-operable controls, and accessible names
  and descriptions on every chart.

## Contributing

Corrections are the most useful contribution, especially where a page claims
more than Gelman's source supports. Every page on the site has **Report an
issue** and **Edit this page** links that come straight here.

- **Found a mistake?** [Open an issue](https://github.com/nelsonamayad/gelman-lexicon-explorer/issues)
  with the entry's name and what is wrong.
- **Want to fix it yourself?** Edit the entry under `concepts/` (or its lesson
  under `learning/entries/`) and open a pull request. Every pull request is
  checked automatically: front matter and structure, chart labels, links and
  lessons; unit tests; every R and Python script; an incremental or full
  render as needed; and, in a headless browser, every page, every guided
  lesson end to end, reference values, layouts at four widths, and
  accessibility, failure handling and privacy. A change can't break a page
  without a check failing first.
- **Adding or rewriting an entry?** Start from `_template.qmd`. The conventions
  (page structure, quotation rules, how the simulations and the R and Python
  scripts are written) are documented in [CLAUDE.md](CLAUDE.md).

## Run it locally

You need [Quarto](https://quarto.org/docs/get-started/) 1.12 or later (CI
uses 1.12.1) and Python 3. The checks also use Node.js 22 or later, Google
Chrome, R, NumPy, Matplotlib and the Python package `jsonschema`; run
`npm install` once for axe-core, the browser tests' only npm dependency.

```bash
git clone https://github.com/nelsonamayad/gelman-lexicon-explorer.git
cd gelman-lexicon-explorer
python scripts/render_changed.py    # rebuild only stale pages into _site/
quarto preview concepts/<slug>.qmd  # live preview while editing one entry
```

The incremental renderer preserves the existing `_site/` directory. A changed
entry also refreshes the home page and its relevant theme and kind listings.
It automatically falls back to a full render when shared site configuration,
navigation, includes or extensions change. Use
`python scripts/render_changed.py --full` when you explicitly want a clean
project-wide build. GitHub Actions caches the last successful `_site`, runs
the same incremental selector, and still opens every resulting page in Chrome;
a cache miss or site-wide change automatically produces a full build.

Before opening a pull request, run the same checks as the workflow:

```bash
python scripts/check_entries.py          # front matter, sections, chart labels, seeds, links, annotations
python scripts/check_learning.py         # every entry's lesson: schema, uniqueness, generated blocks, version
python scripts/check_code.py             # runs every R and Python script, webR lab and mini-study
node --test tests/stats.test.mjs tests/learning.test.mjs tests/learning-reference.test.mjs
python scripts/render_changed.py --full  # clean release/CI-equivalent build
python scripts/check_pages.py            # loads every page in headless Chrome
node tests/browser/lessons.mjs           # every guided lesson, end to end
node tests/browser/reference.mjs         # page results against reference values from R
node tests/browser/responsive.mjs        # no sideways scrolling at 360, 390, 768 and 1280 px
node tests/browser/a11y.mjs              # axe-core, keyboard, reduced motion, failure handling, privacy
node tests/browser/perf.mjs              # LCP and CLS baselines (recorded, not yet a gate)
```

`python scripts/learning_report.py` writes `reviews/learning-coverage.md` from
the lessons and the saved test outputs (see its docstring). `reviews/` holds
local working notes and is not in the repository.

After adding an entry or changing an entry's theme, kind, related entries,
simulation cells, scripts or lesson, run `python scripts/build_groups.py`: it
regenerates the theme and kind pages, the home-page cards, the sidebar, each
entry's code tabs and its guided-lesson blocks, and makes related-entry links
reciprocal. A new entry also needs a lesson in `learning/entries/<slug>.json`;
`_template.qmd` explains what goes in it.

## How it's built

- [Quarto](https://quarto.org) renders the site; a single `_brand.yml` holds
  the colors, fonts and light and dark themes.
- Simulations are [Observable JS](https://observablehq.com/documentation/cells/observable-javascript)
  drawn with [Observable Plot](https://observablehq.com/plot/), sharing one
  small library, `js/stats.js`, for seeded random numbers, distributions and
  regression.
- The R scripts follow the [tidyverse style guide](https://style.tidyverse.org)
  and use [Quarto code annotations](https://quarto.org/docs/authoring/code-annotation.html).
  The Python scripts use NumPy and Matplotlib only.
- The *Try it in R* pages use [webR](https://docs.r-wasm.org/webr/latest/)
  through the [quarto-live](https://r-wasm.github.io/quarto-live/) extension.
- GitHub Actions checks every pull request and publishes every push to `main`
  to [Netlify](https://www.netlify.com). Google Analytics loads only after
  consent.

| Path | What it is |
|---|---|
| `concepts/*.qmd` | One page per lexicon entry (follow `_template.qmd`) |
| `sims/r/*.R`, `sims/python/*.py` | R and Python versions of each simulation, shown in the code tabs |
| `js/stats.js` | Shared simulation helpers imported by every entry |
| `tests/`, `package.json` | Unit tests, and the headless-Chrome browser tests in `tests/browser/` (axe-core is their only npm dependency) |
| `_sim-tools.html` | Reset, CSV download and run-in-browser buttons under each simulation |
| `_a11y.html`, `_analytics.html`, `_noscript.html`, `_storage.html` | Accessibility fixes, consent-gated analytics, folded text without JavaScript, and a fallback when the browser blocks storage |
| `learning/entries/*.json`, `learning/schema.json` | One guided lesson per entry, and the schema it must follow |
| `js/learning.js`, `_learning.html` | The lesson controller (prediction, scenarios, comparison, quiz, sharing, progress) and its loader |
| `learning/applications/*.R` | Reproducible base-R mini-studies for twelve entries |
| `problems.qmd`, `progress.qmd` | The *I want to understand…* page and the reader's progress page |
| `VERSION`, `CHANGELOG.md` | The site version and what changed in each version |
| `start-here.qmd`, `tours/*.qmd` | The guided tours |
| `r/*.qmd` | The *Try it in R* pages (webR) |
| `themes/*.qmd`, `kinds/*.qmd`, `_sidebar.yml`, `_group-cards.md`, `_kind-cards.md` | Generated by `scripts/build_groups.py`; don't edit by hand |
| `scripts/` | The incremental renderer, `build_groups.py`, the checks, the coverage report, the release-date script, and the image makers (`make_cards.py`, `make_social_card.py`, `make_hero.py`) |
| `assets/` | The logo (`logo-curves.svg`, also the favicon), the site-wide preview image and each entry's preview card |
| `_quarto.yml`, `_brand.yml`, `styles.css` | Site structure, brand and styling |
| `.github/workflows/` | Check-and-publish workflow (Netlify) and a manual alternative (Posit Connect Cloud) |

## For maintainers: review loop, pushing to GitHub, and releases

The site is maintained with a rotating **cross-model review loop** (described on
the [About page](https://gelman-lexicon-explorer.netlify.app/about.html#review-loop)):
no model grades its own work. After a major build, a different model runs a full
audit (sources, math, lessons, browser behavior, accessibility, and deployment)
into a local dated report under `reviews/`; confirmed fixes are applied together
with new automated regression checks, and the full suite is re-run before
pushing.

- **What goes to GitHub:** all source pages, simulations, guided lessons,
  generated blocks (`scripts/build_groups.py`), tests, scripts, and `CHANGELOG.md`
  — in clear commits that serve as the public audit trail.
- **What stays local (gitignored, never pushed):** raw review reports and
  coverage summaries (`reviews/`), local planning notes (`TODO.md`, `PLAN.md`,
  `LEARNING.md`), local test logs (`learning/reports/`), and rendered output
  (`_site/`). Check `git status` before committing.

Version numbers count features (see `CHANGELOG.md`). To release, set the
date with `python scripts/set_release_date.py "1 December 2026"`, which fills
it into the home page and the changelog (and `check_learning.py` verifies both
dates match), then commit, tag `vX.Y` (annotated) and push `main` and the tag:

```bash
git status                               # confirm only tracked project files are staged
git commit -m "Release version X.Y"
git tag -a vX.Y -m "Version X.Y"
git push origin main vX.Y
```

The publish step refuses to deploy while the home page still says
`RELEASE-DATE`, but it can't tell a future date from today's: date a release
for the day it goes live.

The workflow in `.github/workflows/publish.yml` restores the last successful
rendered-site cache, rebuilds only stale pages, checks every resulting page,
and publishes to the Netlify site recorded in `_publish.yml`. Cache misses and
site-wide changes fall back to a clean full render. The workflow needs one
repository secret, `NETLIFY_AUTH_TOKEN` (a Netlify personal access token);
without it, pushes still run the checks and skip the publish step. Netlify
itself never builds anything (`netlify.toml`). The workflow restores each
file's modification time from git, so every page's "Modified" date reflects
its last commit. To publish by hand, run `quarto publish netlify`.

`.github/workflows/publish-connect-cloud.yml` is a manual-only alternative for
Posit Connect Cloud; its header explains the one-time setup.

## Credits and license

Built by [Nelson Amaya D](https://github.com/nelsonamayad) with Claude Fable
5.1 (Claude Code), GPT Sol 6.1 (OpenAI Codex) and Argon 4 (Google
Antigravity). The About page on the site describes how.

- Code (the simulations, `js/stats.js`, the scripts and workflows): [MIT](LICENSE).
- Explanations written for this site: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Entry names, the one-line definitions and the quotations are Andrew
  Gelman's, or those of the other authors named on each page. They are quoted
  for commentary and teaching and remain theirs.
