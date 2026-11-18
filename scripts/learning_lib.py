"""Shared helpers for the learning layer (scripts/build_groups.py and
scripts/check_learning.py).

The learning layer adds a guided lesson to every entry. Its teaching content
lives in learning/entries/<slug>.json (one hand-written file per entry,
validated against learning/schema.json). This module:

  - builds the inventory (learning/inventory.json): one row per entry with its
    front matter and the Observable controls (`viewof` inputs) the page really
    has, parsed from the OJS cells. Presets are checked against it.
  - maps each control to the variable that sets it in sims/r/<slug>.R and
    sims/python/<slug>.py, so the share panel can write a copy of the script
    with the reader's settings (a validated top-of-script assignment, never a
    free-form text substitution).
  - renders the generated learning blocks that build_groups.py writes into
    each entry page.
"""

import ast
import glob
import html
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEARNING = os.path.join(ROOT, "learning")
SCHEMA_VERSION = 1

GEN_SIM = re.compile(r"<!-- Simulation code: generated.*?<!-- End of generated simulation code. -->", re.S)
OJS_CELL = re.compile(r"```\{ojs\}\n(.*?)```", re.S)
VIEWOF = re.compile(r"^viewof\s+([A-Za-z_$][\w$]*)\s*=\s*", re.M)

MODES = {
    "STAT": "Statistical mechanism",
    "DECISION": "Reasoning or design choice",
    "TOY": "Toy model",
}
SIMULATION_TYPES = {
    "monte-carlo": "Monte Carlo simulation of a stated model",
    "analytic": "Exact calculation from a stated model",
    "deterministic-model": "Deterministic calculation from a stylized model",
    "toy-model": "Hypothetical toy model, our own; its numbers are model behavior, not data",
    "worked-example": "A worked example (simulated data or a fixed scenario) for a display or decision",
}
VALIDATION = {
    "reference-tested": "Calculation: checked against reference values in automated tests",
    "runtime-tested": ("Calculation: not independently validated; the page and every scenario run "
                       "without errors in automated browser tests"),
}


# ---------------------------------------------------------------------------
# Front matter and controls
# ---------------------------------------------------------------------------

def front_matter(text):
    fm = text.split("---", 2)[1] if text.startswith("---") else ""
    out = {}
    for key in ["title", "description", "order", "theme", "kind", "difficulty", "source", "verified",
                "source-note", "date"]:
        m = re.search(rf'^{key}: (.*)$', fm, re.M)
        if not m:
            continue
        v = m.group(1).strip()
        if v.startswith('"') and v.endswith('"'):
            v = v[1:-1].replace('\\"', '"')
        out[key] = v
    if "order" in out:
        out["order"] = int(out["order"])
    if "verified" in out:
        out["verified"] = out["verified"] == "true"
    return out


def _balanced(s, i):
    """Return the index just past the parenthesised group starting at s[i] == '('."""
    depth, quote = 0, None
    for j in range(i, len(s)):
        c = s[j]
        if quote:
            if c == "\\":
                continue
            if c == quote and s[j - 1] != "\\":
                quote = None
            continue
        if c in "\"'`":
            quote = c
        elif c in "([{":
            depth += 1
        elif c in ")]}":
            depth -= 1
            if depth == 0:
                return j + 1
    raise ValueError("unbalanced parentheses")


def _js_literal(src):
    """Evaluate a small JavaScript literal (numbers, strings, arrays, objects, booleans)."""
    s = re.sub(r"([{,]\s*)([A-Za-z_$][\w$]*)\s*:", r'\1"\2":', src)
    s = re.sub(r"\btrue\b", "True", s)
    s = re.sub(r"\bfalse\b", "False", s)
    s = re.sub(r"\bnull\b", "None", s)
    return ast.literal_eval(s)


def parse_control(name, expr):
    """Describe one `viewof name = ...` input from its source expression."""
    ctrl = {"name": name, "debounced": False}
    e = expr.strip()
    m = re.match(r"debounce\(", e)
    if m:
        ctrl["debounced"] = True
        inner_end = _balanced(e, len("debounce"))
        e = e[len("debounce") + 1:inner_end - 1]
        # drop a trailing ", wait" argument
        depth = 0
        for k, c in enumerate(e):
            if c in "([{":
                depth += 1
            elif c in ")]}":
                depth -= 1
            elif c == "," and depth == 0:
                e = e[:k]
                break
    m = re.match(r"Inputs\.(range|radio|toggle|checkbox|select)\(", e)
    if not m:
        raise ValueError(f"unsupported control {name}: {expr[:80]}")
    kind = m.group(1)
    args_src = e[m.end() - 1:_balanced(e, m.end() - 1)][1:-1]
    args = _js_literal("[" + args_src + "]")
    ctrl["type"] = kind
    if kind == "range":
        (lo, hi), opts = args[0], (args[1] if len(args) > 1 else {})
        ctrl.update(min=lo, max=hi, step=opts.get("step"), value=opts.get("value", (lo + hi) / 2),
                    label=opts.get("label", name))
    elif kind in ("radio", "select"):
        options, opts = args[0], (args[1] if len(args) > 1 else {})
        ctrl.update(options=list(options), value=opts.get("value"), label=opts.get("label", name))
    elif kind == "checkbox":
        options, opts = args[0], (args[1] if len(args) > 1 else {})
        ctrl.update(options=list(options), value=list(opts.get("value", [])), label=opts.get("label", name))
    elif kind == "toggle":
        opts = args[0] if args else {}
        ctrl.update(value=bool(opts.get("value", False)), label=opts.get("label", name))
    return ctrl


BRIDGE = re.compile(r"<!-- learning:bridge\b.*?<!-- /learning:bridge -->", re.S)


def page_cells(text):
    """The OJS cells an author wrote (not the generated code tab or learning blocks)."""
    body = GEN_SIM.sub("", text)
    body = BRIDGE.sub("", body)
    return OJS_CELL.findall(body)


def controls_of(text):
    controls = []
    for cell in page_cells(text):
        for m in VIEWOF.finditer(cell):
            start = m.end()
            # the expression runs to the end of its balanced call
            k = cell.index("(", start)
            end = _balanced(cell, k)
            controls.append(parse_control(m.group(1), cell[start:end]))
    return controls


def snake(name):
    return re.sub(r"(?<=[a-z0-9])([A-Z])", r"_\1", name).lower()


R_ASSIGN = re.compile(r"^([A-Za-z_][\w.]*)\s*<-\s*(.+?)(\s*#.*)?$", re.M)
PY_ASSIGN = re.compile(r"^([A-Za-z_]\w*)\s*=\s*(.+?)(\s*#.*)?$", re.M)


def _scalar(src):
    src = src.strip()
    for conv in (int, float):
        try:
            return conv(src)
        except ValueError:
            pass
    if src in ("TRUE", "True"):
        return True
    if src in ("FALSE", "False"):
        return False
    m = re.fullmatch(r'"([^"]*)"|\'([^\']*)\'', src)
    if m:
        return m.group(1) if m.group(1) is not None else m.group(2)
    return None


def script_assignments(path, lang):
    """Top-level `name <- literal` (R) or `name = literal` (Python) lines, once each."""
    if not os.path.exists(path):
        return {}
    text = open(path, encoding="utf-8").read()
    rx = R_ASSIGN if lang == "r" else PY_ASSIGN
    seen = {}
    for m in rx.finditer(text):
        val = _scalar(m.group(2))
        if val is None:
            continue
        seen.setdefault(m.group(1), []).append(val)
    return {k: v[0] for k, v in seen.items() if len(v) == 1}


def seed_line(path, lang):
    if not os.path.exists(path):
        return None
    text = open(path, encoding="utf-8").read()
    rx = r"^set\.seed\((\d+)\)" if lang == "r" else r"default_rng\((\d+)\)"
    hits = re.findall(rx, text, re.M)
    return int(hits[0]) if len(hits) == 1 else None


def code_map(slug, controls, overrides=None):
    """Map each page control to its variable in the R and Python scripts.

    A control maps when the script assigns a literal to a variable with the
    control's name (or its snake_case form, or an explicit override from the
    lesson's `code_map`) exactly once at the top level. The seed maps to
    set.seed(...) / default_rng(...). Unmapped controls are listed so the
    downloaded script says which settings to change by hand.
    """
    overrides = overrides or {}
    out = {}
    for lang, path in [("r", f"sims/r/{slug}.R"), ("python", f"sims/python/{slug}.py")]:
        full = os.path.join(ROOT, path)
        assigns = script_assignments(full, lang)
        m = {}
        for c in controls:
            if c["name"] == "seed":
                if seed_line(full, lang) is not None:
                    m["seed"] = {"kind": "seed"}
                continue
            if c["type"] in ("checkbox",):
                continue
            cand = overrides.get(c["name"], {}).get(lang) if overrides else None
            names = [cand] if cand else [c["name"], snake(c["name"])]
            for n in names:
                if n in assigns and compatible(c, assigns[n]):
                    m[c["name"]] = {"kind": "assign", "var": n}
                    break
        out[lang] = m
    return out


def compatible(control, literal):
    """A script variable can carry a page setting only if its literal has the same type."""
    if control["type"] == "range":
        return isinstance(literal, (int, float)) and not isinstance(literal, bool)
    if control["type"] == "toggle":
        return isinstance(literal, bool)
    if control["type"] in ("radio", "select"):
        return isinstance(literal, str) and literal in control["options"]
    return False


def inventory():
    rows = []
    for path in sorted(glob.glob(os.path.join(ROOT, "concepts", "*.qmd"))):
        slug = os.path.basename(path)[:-4]
        text = open(path, encoding="utf-8").read()
        fm = front_matter(text)
        controls = controls_of(text)
        cells = "\n".join(page_cells(text))
        stochastic = bool(re.search(r"\brng\(seed", cells))
        rows.append({
            "order": fm.get("order"),
            "slug": slug,
            "title": fm.get("title"),
            "theme": fm.get("theme"),
            "kind": fm.get("kind"),
            "difficulty": fm.get("difficulty"),
            "source": fm.get("source"),
            "verified": fm.get("verified"),
            "stochastic": stochastic,
            "controls": controls,
            "r_script": f"sims/r/{slug}.R" if os.path.exists(os.path.join(ROOT, "sims", "r", f"{slug}.R")) else None,
            "python_script": (f"sims/python/{slug}.py"
                              if os.path.exists(os.path.join(ROOT, "sims", "python", f"{slug}.py")) else None),
            "r_lab": f"r/{slug}.qmd" if os.path.exists(os.path.join(ROOT, "r", f"{slug}.qmd")) else None,
        })
    rows.sort(key=lambda r: r["order"])
    return {"schema_version": SCHEMA_VERSION,
            "generated_by": "scripts/build_groups.py (scripts/learning_lib.py)",
            "count": len(rows), "entries": rows}


def write_inventory(inv):
    os.makedirs(LEARNING, exist_ok=True)
    path = os.path.join(LEARNING, "inventory.json")
    new = json.dumps(inv, ensure_ascii=False, indent=1) + "\n"
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
    if new != old:
        open(path, "w", encoding="utf-8").write(new)
    return path


def load_lesson(slug):
    path = os.path.join(LEARNING, "entries", f"{slug}.json")
    if not os.path.exists(path):
        return None
    return json.load(open(path, encoding="utf-8"))


# ---------------------------------------------------------------------------
# Tours (for "Next concept") and the site version
# ---------------------------------------------------------------------------

TOUR_FILES = [("start-here.qmd", "Start here"), ("tours/reviewers.qmd", "For reviewers and editors"),
              ("tours/surveys.qmd", "For survey researchers"),
              ("tours/bayesian-beginners.qmd", "For Bayesian beginners")]
TOUR_STOP = re.compile(r"^\d+\.\s+\*\*\[[^\]]+\]\((?:\.\./)?concepts/([a-z0-9-]+)\.qmd\)", re.M)


def tours():
    out = []
    for rel, name in TOUR_FILES:
        path = os.path.join(ROOT, rel)
        if os.path.exists(path):
            out.append({"file": rel, "name": name, "stops": TOUR_STOP.findall(open(path, encoding="utf-8").read())})
    return out


def site_version():
    return open(os.path.join(ROOT, "VERSION"), encoding="utf-8").read().strip()


# ---------------------------------------------------------------------------
# Rendering the generated learning blocks
# ---------------------------------------------------------------------------

GEN_NOTE = ("generated by scripts/build_groups.py from learning/entries/{slug}.json; "
            "edit that file, not this block")
BLOCKS = ["glance", "predict", "bridge", "check", "apply"]
MODE_TAG = {"STAT": "Statistical mechanism", "DECISION": "Decision exercise", "TOY": "Toy model"}


def esc(s):
    return html.escape(str(s), quote=True)


def md_inline(s):
    """Lesson text is plain prose; keep Markdown from reading * _ ` as markup."""
    return str(s).replace("\\", "\\\\").replace("*", "\\*").replace("_", "\\_").replace("`", "\\`")


def lower_first(s):
    return s if s.startswith("Monte Carlo") else s[0].lower() + s[1:]


def render_glance(lesson, fm):
    sim = SIMULATION_TYPES[lesson["simulation_type"]]
    src = ("Source: checked against the source (see the box above)" if fm.get("verified")
           else "Source: not yet checked against the source (see the box above)")
    objectives = "\n".join(f"- {md_inline(o)}" for o in lesson["objectives"])
    mode = lesson["mode"]
    tags = (f'[{esc(fm["difficulty"])}]{{.lx-tag}} [{MODE_TAG[mode]}]{{.lx-tag .lx-mode-{mode.lower()}}} '
            f'[About {lesson["minutes"]} minutes]{{.lx-tag}}')
    return f"""## At a glance

{md_inline(lesson["at_a_glance"])}

**When it matters.** {md_inline(lesson["practice_context"])}

::: {{.lx-tags}}
{tags}
:::

**In this lesson you will:**

{objectives}

::: {{.lx-evidence}}
**Evidence.** {src}. Demonstration: {sim}. {VALIDATION[lesson["validation_status"]]}.
:::

[Start the guided experiment](#simulated-example){{.lx-start}} []{{#lx-status .lx-status}}
"""


def banner(lesson):
    if lesson["mode"] == "TOY":
        return (f'<strong>Toy model.</strong> A hypothetical toy model, our own: not evidence about '
                f'{esc(lesson["toy_scope"])}. Its numbers show how the model behaves, not measurements.')
    if lesson["mode"] == "DECISION":
        return ("<strong>Decision exercise.</strong> The scenarios show what different choices lead to under "
                "stated assumptions. There is no single numerical law here; weigh the tradeoffs.")
    return ("<strong>Guided experiment.</strong> Predict, run the scenarios, observe, compare and explain. "
            f"The numbers come from a {esc(lower_first(SIMULATION_TYPES[lesson['simulation_type']]))}.")


def render_predict(lesson):
    q = lesson["prediction"]
    choices = "".join(f"<li>{esc(c)}</li>" for c in q["choices"])
    presets = "".join(f'<li><strong>{esc(p["id"].capitalize())}: {esc(p["label"])}.</strong> {esc(p["note"])}</li>'
                      for p in lesson["presets"])
    return f"""```{{=html}}
<div class="lx-banner lx-mode-{lesson["mode"].lower()}" role="note">{banner(lesson)}</div>
<div id="lx-predict" class="lx-root"><p class="lx-step">1 · Predict</p><p class="lx-prompt">{esc(q["prompt"])}</p><ol type="A">{choices}</ol><noscript><p class="lx-hint">The prediction, scenarios and comparison need JavaScript. The explanation and the rest of the page work without it.</p></noscript></div>
<div id="lx-scenarios" class="lx-root"><p class="lx-step">2 · Scenarios</p><ul>{presets}</ul></div>
```
"""


def config_json(lesson, row, cmap):
    cfg = {
        "schema_version": lesson["schema_version"], "site_version": site_version(),
        "slug": row["slug"], "title": row["title"], "entry_order": row["order"], "mode": lesson["mode"],
        "stochastic": row["stochastic"], "controls": row["controls"], "presets": lesson["presets"],
        "metrics": lesson["metrics"], "prediction": lesson["prediction"], "question": lesson["question"],
        "simulation_type": lesson["simulation_type"], "validation_status": lesson["validation_status"],
        "data": lesson.get("data"), "code_map": cmap,
    }
    s = json.dumps(cfg, ensure_ascii=False, separators=(",", ":"))
    return s.replace("</", "<\\/").replace("<!--", "<\\!--")


def render_bridge(lesson, row, cmap):
    names = [c["name"] for c in row["controls"]]
    views = ", ".join(f"{n}: viewof {n}" for n in names)
    vals = ", ".join(names)
    outcome = "\n".join(lesson["outcome"]).strip()
    assumptions = "\n".join(f"- {md_inline(a)}" for a in lesson["assumptions"])
    return f"""```{{=html}}
<script type="application/json" id="lx-config">{config_json(lesson, row, cmap)}</script>
<div id="lx-panel" class="lx-root"><noscript><p class="lx-hint">The live results, comparison and share tools need JavaScript.</p></noscript></div>
```

```{{ojs}}
//| echo: false
import {{mountLesson as lxMount, M as lx}} from "../js/learning.js"
```

```{{ojs}}
//| echo: false
lxLesson = lxMount("lx-config", {{{views}}})
```

```{{ojs}}
//| echo: false
learningOutcome = {outcome}
```

```{{ojs}}
//| echo: false
lxSync = lxLesson.update(learningOutcome, {{{vals}}})
```

::::: {{#lx-explain .lx-explain}}
[5 · Explain: why it happens, and when it doesn't]{{.lx-step}}

:::: {{.callout-warning appearance="simple" title="What this demonstration can't show"}}
{md_inline(lesson["limitation"])}
::::

:::: {{.callout-note .lx-why collapse="true" title="Why it happens"}}
{md_inline(lesson["explanation"])}

**The point.** {md_inline(lesson["takeaway"])}
::::

:::: {{.callout-caution .lx-assumptions collapse="true" title="Assumptions and boundary cases"}}
**What this demonstration assumes.**

{assumptions}

**Boundary case.** {md_inline(lesson["boundary"])}
::::
:::::
"""


def render_check(lesson, next_line):
    q = lesson["question"]
    choices = "".join(f"<li>{esc(c)}</li>" for c in q["choices"])
    return f"""## Check your learning

```{{=html}}
<div id="lx-check" class="lx-root"><p class="lx-prompt">{esc(q["prompt"])}</p><ol type="A">{choices}</ol><noscript><p class="lx-hint">Checking an answer needs JavaScript.</p></noscript></div>
<div id="lx-complete" class="lx-root"></div>
```

{next_line}

::: {{.lx-deep-dive}}
**Deep dive.** The full explanation follows: what the entry says, why it matters and how the mechanism works.
:::
"""


def render_apply(lesson, row):
    a = lesson["apply"]
    lab = (f" The [Try it in R](../{row['r_lab']}) lab runs a version you can edit in your browser."
           if row.get("r_lab") else "")
    out = f"""## Try it in research

**Situation.** {md_inline(a["scenario"])}

**What to do.** {md_inline(a["action"])}

**Start from the code.** The R and Python versions under *Show simulation code* run the same model. The *Share* panel in the guided experiment downloads them with your current settings.{lab}
"""
    adv = lesson.get("advanced")
    if adv:
        out += f"""
::::: {{.callout-tip .lx-advanced collapse="true" title="Advanced application: a reproducible mini-study"}}

**Research question.** {md_inline(adv["question"])}

**Design and data.** {md_inline(adv["design"])}

**Estimand.** {md_inline(adv["estimand"])}

**Assumptions.** {md_inline(adv["assumptions"])}

**Evaluation.** {md_inline(adv["evaluation"])}

**Interpretation.** {md_inline(adv["interpretation"])}

**Script.** [`{adv["script"]}`](../{adv["script"]}) (base R; run it with `Rscript {adv["script"]}` from the project folder).
:::::
"""
    return out


def wrap(name, slug, body):
    return (f"<!-- learning:{name} ({GEN_NOTE.format(slug=slug)}) -->\n\n" + body.strip("\n")
            + f"\n\n<!-- /learning:{name} -->")


def block_re(name):
    return re.compile(r"<!-- learning:" + name + r"\b.*?<!-- /learning:" + name + r" -->", re.S)


def strip_blocks(text):
    for name in BLOCKS:
        text = block_re(name).sub("", text)
    return re.sub(r"\n{3,}", "\n\n", text)
