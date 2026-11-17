"""Write reviews/learning-coverage.md from the lessons and the latest test outputs.

    python scripts/learning_report.py

The report is generated, not written by hand: its counts come from
learning/entries/*.json, learning/inventory.json and the test outputs saved in
learning/reports/ (gitignored), which the release checklist produces with

    node tests/browser/lessons.mjs --out learning/reports/e2e-results.json
    node tests/browser/reference.mjs   > learning/reports/reference.txt
    node tests/browser/responsive.mjs  > learning/reports/responsive.txt
    node tests/browser/a11y.mjs        > learning/reports/a11y.txt
    node tests/browser/perf.mjs        > learning/reports/perf.txt
    python scripts/check_pages.py      > learning/reports/check-pages.txt
    python scripts/check_code.py       > learning/reports/check-code.txt
    node --test tests/*.test.mjs       > learning/reports/unit.txt
    python scripts/check_learning.py   > learning/reports/check-learning.txt
    python scripts/check_entries.py    > learning/reports/check-entries.txt

A test whose output is missing is reported as "not run", never as passed.
If the local planning file LEARNING.md is present, lesson modes are compared
with its suggested queue and every difference is listed with its reason.
"""

import collections
import datetime
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import check_entries  # noqa: E402

REPORTS = os.path.join(ROOT, "learning", "reports")
OUT = os.path.join(ROOT, "reviews", "learning-coverage.md")

# Changes made to simulations or page text while writing the lessons, with
# the reason. Kept here so the report records them next to the test results.
MODEL_CHANGES = {
    "mister-p": "Added controls for how much the age gap varies between states and for selection within cells (supporters responding more often), so a scenario can break MRP's key assumption (OJS, R and Python).",
    "pinch-hitter-syndrome": "Added a toggle that assigns roles at random, separating selection of who starts from the cold-start penalty (OJS, R and Python).",
    "chris-rock-effect": "Added a control for day-to-day noise in the birth counts (OJS, R and Python).",
    "status-reversal-heuristic": "Added a control for a real track-record advantage of high-status sources, so a scenario shows when deference is partly justified (OJS, R and Python).",
    "picture-plus-1000-words": "Added a control for how much sicker the high-dose clinics' patients are, so a scenario can remove the paradox (OJS, R and Python).",
    "toothpaste-feeling": "Added a control for readers' expertise, so a scenario shows when jargon stops working (OJS, R and Python).",
    "worst-visual-display": "Added a control for readers who can't tell the inks apart (OJS, R and Python); with it at zero the page draws the same random numbers as before.",
    "end-of-novel": "Corrected the readout, which said slower insight always means switching sooner; the formula shows that holds only when delay is costly.",
}


def load(name):
    path = os.path.join(REPORTS, name)
    return open(path, encoding="utf-8", errors="replace").read() if os.path.exists(path) else None


def summary_line(text, pattern):
    if text is None:
        return "not run"
    m = None
    for m in re.finditer(pattern, text, re.M):
        pass
    return m.group(0).strip() if m else "ran, but no summary line was found"


def unit_summary(text):
    if text is None:
        return "not run"
    n = {k: re.search(rf"^ℹ {k} (\d+)$", text, re.M) for k in ("tests", "pass", "fail")}
    if not all(n.values()):
        return "ran, but no summary line was found"
    return f"{n['tests'].group(1)} tests, {n['pass'].group(1)} passed, {n['fail'].group(1)} failed"


def queue_modes():
    path = os.path.join(ROOT, "LEARNING.md")
    if not os.path.exists(path):
        return None
    spec = open(path, encoding="utf-8").read()
    return {int(m.group(1)): m.group(2) for m in re.finditer(r"^\| (\d+) \| [^|]+\| (STAT|DECISION|TOY) \|", spec, re.M)}


def deviation_reason(slug, lesson, suggested):
    st = lesson["simulation_type"]
    if suggested == "TOY" and slug in check_entries.REAL_MECHANISM:
        return "the simulation shows a real statistical mechanism (listed in REAL_MECHANISM in check_entries.py), so calling it a toy model would misdescribe it"
    if lesson["mode"] == "TOY":
        return "the page calls its simulation a toy model of our own, and TOY mode shows the 'not evidence about real institutions' banner"
    if lesson["mode"] == "STAT" and st in ("monte-carlo", "analytic"):
        return f"the interaction is a {st} simulation of a stated model with labelled metrics; the decision is kept in the application and quiz"
    if lesson["mode"] == "DECISION" and st == "worked-example":
        return "a worked example on real data about a reporting choice"
    return "see the lesson's limitation"


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    inv = {e["slug"]: e for e in json.load(open(os.path.join(ROOT, "learning", "inventory.json"), encoding="utf-8"))["entries"]}
    lessons = {}
    for path in glob.glob(os.path.join(ROOT, "learning", "entries", "*.json")):
        d = json.load(open(path, encoding="utf-8"))
        lessons[d["slug"]] = d
    e2e = None
    raw = load("e2e-results.json")
    if raw:
        data = json.loads(raw)
        e2e = {r["slug"]: r for r in (data["results"] if isinstance(data, dict) else data)}
    version = open(os.path.join(ROOT, "VERSION"), encoding="utf-8").read().strip()

    entries = sorted(inv.values(), key=lambda e: e["order"])
    have = [e for e in entries if e["slug"] in lessons]
    modes = collections.Counter(lessons[e["slug"]]["mode"] for e in have)
    types = collections.Counter(lessons[e["slug"]]["simulation_type"] for e in have)
    status = collections.Counter(lessons[e["slug"]]["validation_status"] for e in have)
    adv = [e for e in have if lessons[e["slug"]].get("advanced")]
    e2e_ok = [s for s, r in (e2e or {}).items() if not r.get("problems")]
    e2e_bad = {s: r["problems"] for s, r in (e2e or {}).items() if r.get("problems")}

    L = []
    w = L.append
    w("# Learning-layer coverage report")
    w("")
    w(f"Generated by `scripts/learning_report.py` on {datetime.date.today().isoformat()} for site version {version}. "
      "Counts come from the lesson files and the saved test outputs; a test without saved output is listed as *not run*.")
    w("")
    w("## Coverage")
    w("")
    w(f"- Entries with a lesson: **{len(have)} of {len(entries)}**.")
    w(f"- By mode: " + ", ".join(f"{k} {v}" for k, v in sorted(modes.items())) + ".")
    w(f"- By simulation type: " + ", ".join(f"{k} {v}" for k, v in sorted(types.items())) + ".")
    w(f"- By validation status: " + ", ".join(f"{k} {v}" for k, v in sorted(status.items())) + ".")
    w(f"- Lessons with three presets: {sum(len(lessons[e['slug']]['presets']) >= 3 for e in have)}; "
      f"with one to four labelled metrics: {sum(1 <= len(lessons[e['slug']]['metrics']) <= 4 for e in have)}.")
    w(f"- Advanced applications (reproducible base-R mini-studies): {len(adv)}: "
      + ", ".join(f"[{e['title']}](../concepts/{e['slug']}.qmd)" for e in adv) + ".")
    w(f"- Browser end-to-end lesson test: " + (f"**{len(e2e_ok)} of {len(e2e)} pages passed**" if e2e is not None else "not run") + ".")
    w("")
    w("## Tests")
    w("")
    w("| Test | Result |")
    w("|---|---|")
    rows = [
        ("Lesson schema, coverage, uniqueness, generated blocks and version (`scripts/check_learning.py`)",
         summary_line(load("check-learning.txt"), r"^\d+ lessons for \d+ entries.*$")),
        ("Entry structure, chart labels, seeds, links and annotations (`scripts/check_entries.py`)",
         summary_line(load("check-entries.txt"), r"^\d+ entries checked.*$")),
        ("Unit tests (`node --test tests/*.test.mjs`)", unit_summary(load("unit.txt"))),
        ("End-to-end lesson test on every entry (`tests/browser/lessons.mjs`)",
         f"{len(e2e_ok)} of {len(e2e)} passed" if e2e is not None else "not run"),
        ("Reference values in the browser (`tests/browser/reference.mjs`)", summary_line(load("reference.txt"), r"^\d+ reference checks, \d+ failed$")),
        ("Responsive layouts at 360, 390, 768 and 1280 px (`tests/browser/responsive.mjs`)", summary_line(load("responsive.txt"), r"^\d+ page widths checked.*$")),
        ("axe-core, keyboard, reduced motion, failure handling, privacy (`tests/browser/a11y.mjs`)", summary_line(load("a11y.txt"), r"^(all accessibility.*|\d+ accessibility.*failed)$")),
        ("Every page loads without an Observable error (`scripts/check_pages.py`)", summary_line(load("check-pages.txt"), r"^.*(pages? (checked|loaded|OK)|problems?).*$")),
        ("R and Python versions, webR labs and advanced applications run (`scripts/check_code.py`)", summary_line(load("check-code.txt"), r"^\d+ scripts run, \d+ failed$")),
        ("LCP and CLS baselines (`tests/browser/perf.mjs`; recorded, not a gate)", summary_line(load("perf.txt"), r"^\d+ measurements.*$")),
    ]
    for name, res in rows:
        w(f"| {name} | {res} |")
    perf = load("perf.txt")
    if perf:
        w("")
        w("Performance baselines (headless Chrome, site served locally without throttling, cold context per page; "
          "fonts and libraries from their CDNs):")
        w("")
        w("```")
        w("\n".join(l for l in perf.splitlines() if " s, CLS " in l or "not measured" in l))
        w("```")
    if e2e_bad:
        w("")
        w("Pages that failed the end-to-end test:")
        w("")
        for s, probs in sorted(e2e_bad.items()):
            w(f"- `{s}`: " + "; ".join(probs[:3]))
    w("")

    q = queue_modes()
    w("## Lesson modes that differ from the planning queue")
    w("")
    if q is None:
        w("The planning file (LEARNING.md) was not available, so modes were not compared.")
    else:
        devs = [(e, q.get(e["order"])) for e in have if q.get(e["order"]) and q[e["order"]] != lessons[e["slug"]]["mode"]]
        w(f"{len(devs)} of {len(have)} lessons use a different mode from the queue's suggestion, each for a stated reason:")
        w("")
        w("| # | Entry | Suggested | Used | Reason |")
        w("|---|---|---|---|---|")
        for e, sug in devs:
            d = lessons[e["slug"]]
            w(f"| {e['order']} | [{e['title']}](../concepts/{e['slug']}.qmd) | {sug} | {d['mode']} | {deviation_reason(e['slug'], d, sug)} |")
    w("")
    w("## Simulations and page text changed while writing the lessons")
    w("")
    w("Every change to a simulation was made in the Observable JS, R and Python versions together and rerun with `scripts/check_code.py`.")
    w("")
    for slug, note in MODEL_CHANGES.items():
        if slug in inv:
            w(f"- [{inv[slug]['title']}](../concepts/{slug}.qmd): {note}")
    w("")
    w("## Editorial review against the sources")
    w("")
    w("Lesson text was written from each page's source-checked explanation, not from memory, and checked against the numbers "
      "the browser test printed for every scenario. Where a lesson goes beyond Gelman's source, it says so in its limitation or "
      "editorial note. Examples:")
    w("")
    notes = [(e, lessons[e["slug"]]["editorial_note"]) for e in have if lessons[e["slug"]].get("editorial_note")]
    for e, n in notes[:12]:
        w(f"- [{e['title']}](../concepts/{e['slug']}.qmd): {n}")
    w("")
    w("## Known limitations, by entry")
    w("")
    w("Each lesson states what its simulation can't show. All of them:")
    w("")
    w("| # | Entry | Mode | Status | Limitation |")
    w("|---|---|---|---|---|")
    for e in have:
        d = lessons[e["slug"]]
        lim = d["limitation"].replace("|", "\\|")
        w(f"| {e['order']} | [{e['title']}](../concepts/{e['slug']}.qmd) | {d['mode']} | {d['validation_status']} | {lim} |")
    w("")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join(L))
    print(f"wrote {os.path.relpath(OUT, ROOT)}: {len(have)} of {len(entries)} entries, "
          f"e2e {'not run' if e2e is None else f'{len(e2e_ok)}/{len(e2e)}'}")


if __name__ == "__main__":
    main()
