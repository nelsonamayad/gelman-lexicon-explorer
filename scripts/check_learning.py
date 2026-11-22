"""Static checks on the learning layer. Exits non-zero if any fail.

    python scripts/check_learning.py            # all lessons
    python scripts/check_learning.py --report   # also print counts by mode

Checks:
  - learning/inventory.json is current (scripts/build_groups.py writes it)
    and has exactly one row per entry, with orders 1..N
  - learning/entries/*.json and concepts/*.qmd are a bijection: every entry
    has exactly one lesson, and every lesson has an entry
  - every lesson validates against learning/schema.json (needs the
    `jsonschema` package; CI installs it)
  - presets: ids baseline, contrast and stress are present; every preset
    sets every control the page has, with a value of the right type, inside
    the control's range and on its step; no two presets are identical; the
    contrast and stress presets change more than the random seed
  - choices are distinct, feedback matches the choices one for one, and
    correct answers are in range
  - metric ids are unique and each appears in the lesson's outcome code
  - toy models are labelled consistently: an entry whose page calls its
    simulation a toy model has simulation_type "toy-model"; toy-model lessons
    report only toy-model outputs or user choices; TOY lessons say what
    they are not evidence about
  - "reference-tested" lessons are named in tests/learning-reference.test.mjs
    or tests/browser/reference.mjs
  - no placeholders (TODO, TBD, lorem, FIXME, "...") and no LaTeX in lesson
    text (it is shown as plain text)
  - no copy-paste across entries: prediction and check prompts, choice
    lists, feedback, preset notes and summaries are unique to their entry
  - every page's generated learning blocks are up to date (run
    scripts/build_groups.py after editing a lesson)
  - the site version agrees across VERSION, index.qmd and CHANGELOG.md

It also prints warnings, which don't fail the check, for a correct answer
that is much longer than every distractor (a give-away) and for a correct
index that is the same in most lessons.
"""

import collections
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import learning_lib as L  # noqa: E402
import build_groups  # noqa: E402

ROOT = L.ROOT
PLACEHOLDER = re.compile(r"\b(TODO|TBD|FIXME|XXX|lorem|ipsum|placeholder)\b|\.\.\.|…", re.I)
LATEX = re.compile(r"\$|\\\(|\\\[|\\frac|\\mathrm")
REQUIRED_PRESETS = ["baseline", "contrast", "stress"]
TOY_ORIGINS = {"Toy-model output", "User choice"}


def strings(obj, path=""):
    """Every string in a lesson, with its path, except the outcome code."""
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if k in ("outcome", "code_map", "values"):
                continue
            yield from strings(v, f"{path}.{k}" if path else k)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from strings(v, f"{path}[{i}]")


def check_value(ctrl, v):
    """Why a preset value is invalid for a control, or None."""
    t = ctrl["type"]
    if t == "range":
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            return f"{ctrl['name']}={v!r} is not a number"
        if v < ctrl["min"] - 1e-9 or v > ctrl["max"] + 1e-9:
            return f"{ctrl['name']}={v} is outside [{ctrl['min']}, {ctrl['max']}]"
        step = ctrl.get("step")
        if step:
            k = (v - ctrl["min"]) / step
            if abs(k - round(k)) > 1e-6:
                return f"{ctrl['name']}={v} is not on the slider's step {step} from {ctrl['min']}"
    elif t in ("radio", "select"):
        if v not in ctrl["options"]:
            return f"{ctrl['name']}={v!r} is not one of {ctrl['options']}"
    elif t == "toggle":
        if not isinstance(v, bool):
            return f"{ctrl['name']}={v!r} is not true/false"
    elif t == "checkbox":
        if not isinstance(v, list) or any(x not in ctrl["options"] for x in v):
            return f"{ctrl['name']}={v!r} is not a list of {ctrl['options']}"
    return None


def page_says_toy(slug):
    import check_entries
    text = open(os.path.join(ROOT, "concepts", f"{slug}.qmd"), encoding="utf-8").read()
    fm = text.split("---", 2)[1]
    return 'kind: "Law or aphorism"' in fm and slug not in check_entries.REAL_MECHANISM


def main():
    # Lessons contain characters such as √ that the Windows console encoding lacks.
    sys.stdout.reconfigure(encoding="utf-8")
    problems, warnings = [], []
    say = problems.append

    # ---- inventory ----
    inv = L.inventory()
    path = os.path.join(L.LEARNING, "inventory.json")
    on_disk = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else None
    if on_disk != json.loads(json.dumps(inv)):
        say("learning/inventory.json is missing or out of date (run scripts/build_groups.py)")
    entries = inv["entries"]
    n = len(glob.glob(os.path.join(ROOT, "concepts", "*.qmd")))
    if len(entries) != n:
        say(f"inventory has {len(entries)} rows for {n} entries")
    orders = [e["order"] for e in entries]
    if sorted(orders) != list(range(1, n + 1)):
        say(f"entry orders are not exactly 1..{n}")
    rows = {e["slug"]: e for e in entries}
    for e in entries:
        if not e["r_script"] or not e["python_script"]:
            say(f"{e['slug']}: missing R or Python version of the simulation")
        if not re.match(r"^https?://", e.get("source") or ""):
            say(f"{e['slug']}: source is not a web address")

    # ---- bijection ----
    files = {os.path.basename(p)[:-5]: p for p in glob.glob(os.path.join(L.LEARNING, "entries", "*.json"))}
    for slug in sorted(set(rows) - set(files)):
        say(f"{slug}: no lesson (learning/entries/{slug}.json)")
    for slug in sorted(set(files) - set(rows)):
        say(f"learning/entries/{slug}.json has no entry concepts/{slug}.qmd")

    # ---- schema ----
    schema = json.load(open(os.path.join(L.LEARNING, "schema.json"), encoding="utf-8"))
    try:
        import jsonschema
        validator = jsonschema.Draft202012Validator(schema)
    except ImportError:
        validator = None
        warnings.append("jsonschema is not installed, so lessons were not validated against learning/schema.json "
                        "(pip install jsonschema)")

    lessons = {}
    for slug, p in sorted(files.items()):
        try:
            lessons[slug] = json.load(open(p, encoding="utf-8"))
        except json.JSONDecodeError as err:
            say(f"{slug}: invalid JSON: {err}")
    seen = collections.defaultdict(list)
    correct_idx = collections.Counter()
    # A lesson may claim "reference-tested" only if a reference test names it:
    # the unit tests of its formulas or the browser checks of its page.
    ref_tests = ""
    for rel in (("tests", "learning-reference.test.mjs"), ("tests", "browser", "reference.mjs")):
        path = os.path.join(ROOT, *rel)
        if os.path.exists(path):
            ref_tests += open(path, encoding="utf-8").read()

    for slug, d in lessons.items():
        s = lambda msg, slug=slug: say(f"{slug}: {msg}")
        if validator:
            for err in sorted(validator.iter_errors(d), key=lambda e: list(e.path)):
                s(f"schema: {'/'.join(map(str, err.path)) or '(top)'}: {err.message[:160]}")
        row = rows.get(slug)
        if not row:
            continue
        if d.get("slug") != slug:
            s(f"slug field is {d.get('slug')!r}")
        if d.get("entry_order") != row["order"]:
            s(f"entry_order is {d.get('entry_order')}, but the entry is #{row['order']}")
        controls = {c["name"]: c for c in row["controls"]}

        # presets
        presets = d.get("presets", [])
        ids = [p.get("id") for p in presets]
        if len(set(ids)) != len(ids):
            s(f"duplicate preset ids {ids}")
        for rid in REQUIRED_PRESETS:
            if rid not in ids:
                s(f"no '{rid}' preset")
        for p in presets:
            vals = p.get("values", {})
            for name in controls:
                if name not in vals:
                    s(f"preset {p.get('id')} doesn't set control '{name}'")
            for name, v in vals.items():
                if name not in controls:
                    s(f"preset {p.get('id')} sets unknown control '{name}' (controls: {list(controls)})")
                else:
                    why = check_value(controls[name], v)
                    if why:
                        s(f"preset {p.get('id')}: {why}")
        sigs = [json.dumps(p.get("values"), sort_keys=True) for p in presets]
        if len(set(sigs)) != len(sigs):
            s("two presets have identical values")
        by_id = {p.get("id"): p.get("values", {}) for p in presets}
        base = by_id.get("baseline", {})
        for rid in ("contrast", "stress"):
            other = by_id.get(rid)
            if other is not None:
                changed = [k for k in other if k != "seed" and other.get(k) != base.get(k)]
                if not changed:
                    s(f"the {rid} preset changes only the random seed, which doesn't change the model")

        # questions
        for key in ("prediction", "question"):
            q = d.get(key) or {}
            ch = q.get("choices", [])
            if len({c.strip().lower() for c in ch}) != len(ch):
                s(f"{key}: duplicate choices")
            if len(q.get("feedback", [])) != len(ch):
                s(f"{key}: {len(q.get('feedback', []))} feedback items for {len(ch)} choices")
            ci = q.get("correct_index", -1)
            if not 0 <= ci < len(ch):
                s(f"{key}: correct_index {ci} out of range")
            elif len(ch) > 1:
                correct_idx[(key, ci)] += 1
                longest_other = max(len(c) for i, c in enumerate(ch) if i != ci)
                if len(ch[ci]) > 1.6 * longest_other and len(ch[ci]) - longest_other > 40:
                    warnings.append(f"{slug}: {key}: the correct choice is much longer than the others "
                                    "(a give-away)")
            if key == "question" and len(ch) < 3:
                s("question: needs at least three choices")

        # metrics and outcome
        code = "\n".join(d.get("outcome", []))
        mids = [m.get("id") for m in d.get("metrics", [])]
        if len(set(mids)) != len(mids):
            s(f"duplicate metric ids {mids}")
        for mid in mids:
            if mid and not re.search(r"\b" + re.escape(mid) + r"\b", code):
                s(f"metric '{mid}' doesn't appear in the outcome code")
        if "metrics" not in code:
            s("outcome code doesn't return {metrics: ...}")
        if d.get("data"):
            if "rows" not in code:
                s("lesson documents data columns but the outcome returns no rows")
            for col in ("entry_id", "scenario", "seed"):
                if col not in d["data"].get("columns", {}):
                    s(f"data.columns doesn't document '{col}'")
        for name in d.get("code_map", {}):
            if name not in controls:
                s(f"code_map names unknown control '{name}'")

        # toy-model labelling
        toy_page = page_says_toy(slug)
        if toy_page and d.get("simulation_type") != "toy-model":
            s("the page labels its simulation a toy model, so simulation_type must be 'toy-model'")
        if d.get("simulation_type") == "toy-model":
            bad = [m["id"] for m in d.get("metrics", []) if m.get("origin") not in TOY_ORIGINS]
            if bad:
                s(f"toy-model lesson reports {bad} as something other than toy-model output")
        if d.get("mode") == "TOY" and d.get("simulation_type") != "toy-model":
            s("TOY lessons must have simulation_type 'toy-model'")
        if d.get("validation_status") == "reference-tested" and slug not in ref_tests:
            s("validation_status is 'reference-tested' but tests/learning-reference.test.mjs doesn't test it")
        if d.get("next") and d["next"] not in rows:
            s(f"next names unknown entry {d['next']!r}")
        adv = d.get("advanced")
        if adv and not os.path.exists(os.path.join(ROOT, adv.get("script", ""))):
            s(f"advanced script {adv.get('script')} not found")
        if row["stochastic"] and "seed" not in controls:
            s("the simulation draws random numbers but has no seed control")

        # text quality
        for where, text in strings(d):
            if PLACEHOLDER.search(text):
                s(f"placeholder text in {where}: {text[:60]!r}")
            if LATEX.search(text):
                s(f"LaTeX in {where} (lesson text is shown as plain text; use Unicode)")
        for key in ("at_a_glance", "practice_context", "explanation", "boundary", "takeaway", "limitation"):
            if d.get(key):
                seen[("text", d[key].strip().lower())].append(slug)
        for key in ("prediction", "question"):
            q = d.get(key) or {}
            if q.get("prompt"):
                seen[("prompt", q["prompt"].strip().lower())].append(slug)
            if q.get("choices"):
                seen[("choices", json.dumps(sorted(c.lower() for c in q["choices"])))].append(slug)
            for f in q.get("feedback", []):
                seen[("feedback", f.strip().lower())].append(slug)
        for p in d.get("presets", []):
            seen[("preset", (p.get("label", "") + "|" + p.get("note", "")).lower())].append(slug)

    for (kind, _), slugs in seen.items():
        if len(set(slugs)) > 1:
            say(f"copy-paste across entries ({kind}) in {', '.join(sorted(set(slugs)))}")
        elif len(slugs) > 1 and kind in ("prompt", "feedback"):
            say(f"{slugs[0]}: repeated {kind} within the lesson")
    total = len(lessons) or 1
    for (key, ci), cnt in correct_idx.items():
        if cnt / total > 0.6 and total >= 10:
            warnings.append(f"{cnt} of {total} {key}s have correct_index {ci}: vary the position of the answer")

    # ---- generated blocks up to date ----
    if not problems:
        tours = L.tours()
        groups = build_groups.read_entries()
        by_slug = {e["slug"]: e for e in groups}
        for e in groups:
            want = build_groups.sync_learning(e, rows[e["slug"]], lessons.get(e["slug"]), tours, by_slug,
                                              write=False)
            if isinstance(want, str) and want != open(e["path"], encoding="utf-8").read():
                say(f"{e['slug']}: generated learning blocks are out of date (run scripts/build_groups.py)")

    # ---- version ----
    version = L.site_version()
    index = open(os.path.join(ROOT, "index.qmd"), encoding="utf-8").read()
    m = re.search(r"\[Version ([\d.]+),\s*([^\].]+)\.?\]\{\.site-version\}", index)
    if not m or m.group(1) != version:
        say(f"index.qmd's version line doesn't say Version {version} (VERSION file)")
    changelog = os.path.join(ROOT, "CHANGELOG.md")
    if not os.path.exists(changelog):
        say("CHANGELOG.md is missing")
    else:
        top = re.search(r"^## \[?([\d.]+)\]?\s*[–-]\s*(.+)$", open(changelog, encoding="utf-8").read(), re.M)
        if not top or top.group(1) != version:
            say(f"CHANGELOG.md's latest version is not {version}")
        elif m and m.group(2).strip() != top.group(2).strip():
            say(f"index.qmd date ({m.group(2).strip()!r}) disagrees with CHANGELOG.md ({top.group(2).strip()!r})")

    for w in warnings:
        print("warning:", w)
    for p in problems:
        print(p)
    modes = collections.Counter(d.get("mode") for d in lessons.values())
    print(f"{len(lessons)} lessons for {len(rows)} entries "
          f"({', '.join(f'{k} {v}' for k, v in sorted(modes.items()))}); "
          f"{len(problems)} problem(s), {len(warnings)} warning(s)")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
