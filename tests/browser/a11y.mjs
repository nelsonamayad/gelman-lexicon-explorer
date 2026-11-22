// Accessibility, keyboard, failure-handling and privacy checks in headless Chrome.
//
//   npm install                      # once: installs axe-core (package.json)
//   node tests/browser/a11y.mjs      # needs a rendered _site/
//
// 1. axe-core (WCAG 2.0/2.1 A and AA rules) on the five pilot entries, one
//    entry of each other lesson mode, and the site's page templates, in light
//    and dark mode, and again after a prediction and a quiz answer have been
//    submitted, so the feedback states are checked too.
// 2. Keyboard: from the top of an entry page, Tab reaches the scenario
//    buttons, the prediction choices and buttons, a simulation slider and the
//    quiz; every focused control shows a visible focus indicator; a
//    prediction can be chosen and locked in, and a quiz answer checked, with
//    the keyboard alone, and the feedback lands in an aria-live region; a
//    collapsed callout is a named button that Enter opens.
// 3. Reduced motion: with prefers-reduced-motion, no animation runs.
// 4. Failure handling: blocked localStorage, a malformed shared link,
//    blocked webR/Pyodide/MathJax servers, and JavaScript turned off. Reading
//    and experimenting must keep working, with fallback text where needed.
// 5. Privacy: no Google Analytics request without consent; with analytics
//    enabled, learning events carry only the entry number; local progress
//    holds only the documented flags; Clear learning progress empties it.

import {readFileSync, existsSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {withBrowser} from "./harness.mjs";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const AXE = resolve(ROOT, "node_modules/axe-core/axe.min.js");
if (!existsSync(AXE)) {
  console.error("axe-core is missing: run `npm install` first.");
  process.exit(2);
}
const axeSource = readFileSync(AXE, "utf8");

const ENTRIES = ["statistical-significance-filter", "mister-p", "weakly-informative-priors", "javert-paradox",
  "alabama-first", "click-through-solution", "year-jesus-was-born", "greshams-law-bad-science",
  "what-to-include", "torment-executioner"];
const TEMPLATES = ["index.html", "start-here.html", "problems.html", "progress.html", "tours/reviewers.html",
  "themes/noise-and-evidence.html", "kinds/fallacies.html", "about.html", "random.html"];
const DARK = 'try { localStorage.setItem("quarto-color-scheme", "alternate"); } catch (e) {}';
const READY = "window.lexiconLesson && window.lexiconLesson.current && document.querySelector('#lx-panel .lx-metric')";

let failures = 0;
const report = (ok, name, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
// Requests blocked on purpose, and third-party fonts that a sandbox may not reach.
const benign = (s) => /ERR_BLOCKED_BY_CLIENT|fonts\.(googleapis|gstatic)\.com|googletagmanager/.test(s);

const AXE_RUN = String.raw`async () => {
  const r = await axe.run(document, {runOnly: {type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]},
    resultTypes: ["violations"]});
  return r.violations.map((v) => ({id: v.id, impact: v.impact, n: v.nodes.length,
    where: v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}));
}`;

const INTERACT = String.raw`async () => {
  const L = window.lexiconLesson;
  const pf = document.querySelector("#lx-predict form");
  pf.querySelectorAll("input[type=radio]")[0].click();
  pf.requestSubmit();
  await new Promise((r) => setTimeout(r, 100));
  const reveal = [...document.querySelectorAll("#lx-predict button")].find((b) => /Reveal/.test(b.textContent));
  if (reveal && !reveal.disabled) reveal.click();
  await L.applyPreset(L.cfg.presets[1].id);
  const qf = document.querySelector("#lx-check form");
  qf.querySelectorAll("input[type=radio]")[0].click();
  qf.requestSubmit();
  await new Promise((r) => setTimeout(r, 200));
  return true;
}`;

async function axeCheck(browser, page, {dark = false, interact = false} = {}) {
  // random.html redirects immediately to a random entry; block listings.json so
  // axe audits random.html itself deterministically rather than a random entry.
  const block = page === "random.html" ? ["*listings.json*"] : [];
  const p = await browser.open(page, {init: dark ? DARK : "", block});
  const label = `axe ${page}${dark ? " (dark)" : ""}${interact ? " after answering" : ""}`;
  try {
    if (page.startsWith("concepts/")) await p.waitFor(READY, 45000);
    else await p.waitFor("document.readyState === 'complete'", 20000);
    await p.eval("new Promise(r => setTimeout(r, 500))");
    if (dark && !(await p.eval("document.body.classList.contains('quarto-dark')"))) {
      report(false, label, "dark mode did not switch on");
      return;
    }
    if (interact) await p.run(INTERACT);
    await p.eval(axeSource + ";true");
    const v = await p.run(AXE_RUN, undefined, {timeout: 60000});
    report(v.length === 0, label, v.map((x) => `${x.id} [${x.impact}] ×${x.n}: ${x.where}`).join("; "));
  } catch (e) {
    report(false, label, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

// ---- keyboard ----
const key = async (p, k) => {
  const codes = {Tab: 9, Enter: 13, " ": 32, ArrowDown: 40};
  const base = {key: k, code: k === " " ? "Space" : k, windowsVirtualKeyCode: codes[k], nativeVirtualKeyCode: codes[k]};
  await p.send("Input.dispatchKeyEvent", {type: "keyDown", ...base, ...(k === "Enter" ? {text: "\r"} : k === " " ? {text: " "} : {})});
  await p.send("Input.dispatchKeyEvent", {type: "keyUp", ...base});
};
const FOCUS = String.raw`() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const s = getComputedStyle(el);
  const visible = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none");
  return {tag: el.tagName.toLowerCase(), type: el.type || "", name: el.name || "", cls: String(el.className || ""),
    text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40), visible,
    inLesson: !!el.closest("#lx-predict, #lx-scenarios, #lx-panel, #lx-check, #lx-complete"),
    slider: el.type === "range" || el.type === "number"};
}`;

async function keyboardCheck(browser) {
  const slug = "statistical-significance-filter";
  const p = await browser.open(`concepts/${slug}.html`);
  try {
    await p.waitFor(READY, 45000);
    const seen = {scenario: false, predict: false, lock: false, slider: false, quiz: false, callout: false};
    const invisible = new Set();
    for (let i = 0; i < 400 && !Object.values(seen).every(Boolean); i++) {
      await key(p, "Tab");
      const f = await p.run(FOCUS);
      if (!f) continue;
      if (/lx-scenario/.test(f.cls)) seen.scenario = true;
      if (f.name === "lx-predict-choice") seen.predict = true;
      if (/Lock in my prediction/.test(f.text)) seen.lock = true;
      if (f.slider) seen.slider = true;
      if (f.name === "lx-quiz-choice") seen.quiz = true;
      if (/callout-header/.test(f.cls)) seen.callout = true;
      if ((f.inLesson || f.slider) && !f.visible) invisible.add(`${f.tag}.${f.cls.split(" ")[0]} "${f.text}"`);
    }
    const missing = Object.entries(seen).filter(([, v]) => !v).map(([k]) => k);
    report(!missing.length, `keyboard reaches the lesson controls on ${slug}`, missing.length ? "not reached: " + missing.join(", ") : "");
    report(!invisible.size, `keyboard focus is visible on ${slug}`, [...invisible].slice(0, 4).join("; "));

    // Operate the prediction with the keyboard: focus the first choice, pick it, then Tab to the submit button.
    await p.eval(`document.querySelector('#lx-predict input[name="lx-predict-choice"]').focus(); true`);
    await key(p, " ");
    let f = await p.run(FOCUS);
    for (let i = 0; i < 10 && !(f && /Lock in my prediction/.test(f.text)); i++) {
      await key(p, "Tab");
      f = await p.run(FOCUS);
    }
    await key(p, "Enter");
    await p.eval("new Promise(r => setTimeout(r, 300))");
    const pred = await p.eval(`(() => { const fb = document.querySelector('#lx-predict .lx-feedback');
      return {recorded: !!window.lexiconLesson.record().prediction_submitted, live: fb && fb.getAttribute('aria-live'), text: fb ? fb.textContent.trim().length : 0}; })()`);
    report(pred.recorded && pred.live === "polite" && pred.text > 0, `keyboard locks in a prediction on ${slug}`, JSON.stringify(pred));

    // And the quiz.
    await p.eval(`document.querySelector('#lx-check input[name="lx-quiz-choice"]').focus(); true`);
    await key(p, " ");
    f = await p.run(FOCUS);
    for (let i = 0; i < 10 && !(f && /Check my answer/.test(f.text)); i++) {
      await key(p, "Tab");
      f = await p.run(FOCUS);
    }
    await key(p, "Enter");
    await p.eval("new Promise(r => setTimeout(r, 300))");
    const quiz = await p.eval(`(() => { const fb = document.querySelector('#lx-check .lx-feedback');
      return {recorded: !!window.lexiconLesson.record().quiz_attempted, live: fb && fb.getAttribute('aria-live'), text: fb ? fb.textContent.trim().length : 0}; })()`);
    report(quiz.recorded && quiz.live === "polite" && quiz.text > 0, `keyboard answers the check question on ${slug}`, JSON.stringify(quiz));
    // A collapsed callout (How it works) opens with Enter.
    await p.eval(`document.querySelector('.lx-mechanism .callout-header').focus(); true`);
    await key(p, "Enter");
    await p.eval("new Promise(r => setTimeout(r, 600))");
    const fold = await p.eval(`(() => { const h = document.querySelector('.lx-mechanism .callout-header');
      const b = document.querySelector('.lx-mechanism .callout-collapse');
      return {role: h.getAttribute('role'), name: h.getAttribute('aria-label'), expanded: h.getAttribute('aria-expanded'),
        shown: b.classList.contains('show') && b.getBoundingClientRect().height > 0}; })()`);
    report(fold.role === "button" && /Note: The mechanism/.test(fold.name || "") && fold.expanded === "true" && fold.shown,
      `keyboard opens a collapsed callout on ${slug}`, JSON.stringify(fold));
    const errs = p.errors.filter((e) => !benign(e));
    report(!errs.length, `no console errors during keyboard use on ${slug}`, errs.slice(0, 2).join("; "));
  } catch (e) {
    report(false, `keyboard on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

// ---- reduced motion ----
async function motionCheck(browser, page) {
  const p = await browser.open(page);
  try {
    await p.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "reduce"}]});
    await p.eval("location.reload(); true");
    await p.eval("new Promise(r => setTimeout(r, 300))");
    if (page.startsWith("concepts/")) await p.waitFor(READY, 45000);
    else await p.waitFor("document.readyState === 'complete'", 20000);
    await p.eval("new Promise(r => setTimeout(r, 500))");
    const running = await p.eval(`document.getAnimations().filter(a => a.playState === "running" &&
      (a.effect && a.effect.getComputedTiming().duration > 1)).length`);
    report(running === 0, `no running animations with reduced motion on ${page}`, `${running} running`);
  } catch (e) {
    report(false, `reduced motion on ${page}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

// ---- failure handling ----
const NO_STORAGE = String.raw`Object.defineProperty(window, "localStorage", {configurable: true,
  get() { throw new DOMException("Storage is disabled", "SecurityError"); }});`;

async function blockedStorageCheck(browser) {
  const slug = "javert-paradox";
  const p = await browser.open(`concepts/${slug}.html`, {init: NO_STORAGE});
  try {
    await p.waitFor(READY, 45000);
    const r = await p.run(String.raw`async () => {
      const L = window.lexiconLesson;
      await L.applyPreset(L.cfg.presets[2].id);
      const metrics = Object.keys(L.current.outcome.metrics).length;
      const pf = document.querySelector("#lx-predict form");
      pf.querySelectorAll("input[type=radio]")[0].click();
      pf.requestSubmit();
      await new Promise((r) => setTimeout(r, 100));
      return {metrics, persistent: L.store.persistent, recorded: !!L.record().prediction_submitted,
        notice: /can't be saved|cannot be saved|not be saved/i.test(document.body.textContent)};
    }`);
    const errs = p.errors.filter((e) => !benign(e));
    report(r.metrics > 0 && !r.persistent && r.recorded && r.notice && !errs.length,
      `blocked localStorage: the lesson still works in memory on ${slug}`, JSON.stringify(r) + (errs.length ? " " + errs[0] : ""));
  } catch (e) {
    report(false, `blocked localStorage on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

async function malformedLinkCheck(browser) {
  const slug = "statistical-significance-filter";
  const q = "?lx=9&preset=%3Cscript%3E&x.theta=abc&x.se=1e999&x.seed=-5&x.__proto__=1&x.%E0%A4=1&x.constructor=2";
  const p = await browser.open(`concepts/${slug}.html${q}`);
  try {
    await p.waitFor(READY, 45000);
    const r = await p.eval(`(() => { const L = window.lexiconLesson;
      const d = Object.fromEntries(L.cfg.controls.map(c => [c.name, c.value]));
      const now = Object.fromEntries(Object.entries(L.els).map(([k, el]) => [k, el.value]));
      return {defaults: Object.keys(d).every(k => now[k] === d[k]), errorBox: !!document.querySelector('.observablehq--error'),
        polluted: ({}).polluted !== undefined}; })()`);
    const errs = p.errors.filter((e) => !benign(e));
    report(r.defaults && !r.errorBox && !r.polluted && !errs.length, `malformed shared link falls back to the defaults on ${slug}`,
      JSON.stringify(r) + (errs.length ? " " + errs[0] : ""));
  } catch (e) {
    report(false, `malformed link on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

async function blockedRuntimeCheck(browser) {
  const slug = "kangaroo";
  const block = ["*webr.r-wasm.org*", "*cdn.jsdelivr.net/pyodide*", "*cdn.jsdelivr.net/npm/mathjax*"];
  const p = await browser.open(`concepts/${slug}.html`, {block});
  try {
    await p.waitFor(READY, 45000);
    const r = await p.run(String.raw`async () => {
      const btn = [...document.querySelectorAll("button.sim-tool")].find((b) => /Run the Python version/.test(b.textContent));
      if (!btn) return {button: false};
      btn.click();
      const box = btn.closest(".sim-run");
      for (let i = 0; i < 100; i++) {
        await new Promise((r) => setTimeout(r, 100));
        if (/Sorry/.test(box.textContent)) break;
      }
      const L = window.lexiconLesson;
      await L.applyPreset(L.cfg.presets[1].id);
      return {button: true, fallback: /Sorry/.test(box.textContent), enabled: !btn.disabled,
        metrics: Object.keys(L.current.outcome.metrics).length,
        text: !!document.getElementById("what-it-is") && document.getElementById("what-it-is").textContent.length > 200};
    }`);
    const errs = p.errors.filter((e) => !benign(e) && !/pyodide|webr|mathjax|Failed to fetch dynamically imported module/i.test(e));
    report(r.button && r.fallback && r.enabled && r.metrics > 0 && r.text && !errs.length,
      `blocked webR/Pyodide/MathJax: fallback message, lesson and text still work on ${slug}`, JSON.stringify(r) + (errs.length ? " " + errs[0] : ""));
  } catch (e) {
    report(false, `blocked runtimes on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

async function noScriptCheck(browser) {
  const slug = "mister-p";
  const p = await browser.open("about:blank");
  try {
    await p.send("Emulation.setScriptExecutionDisabled", {value: true});
    await p.goto(`${browser.base}/concepts/${slug}.html`);
    await new Promise((r) => setTimeout(r, 1500));
    const r = await p.send("Runtime.evaluate", {expression: `JSON.stringify({
      what: (document.getElementById("what-it-is") || {textContent: ""}).textContent.length,
      glance: /At a glance/.test(document.body.textContent),
      predict: document.querySelectorAll("#lx-predict li").length,
      folded: [...document.querySelectorAll(".callout-collapse")].filter(b => b.getBoundingClientRect().height === 0).length,
      source: !!document.getElementById("source")})`, returnByValue: true});
    const v = JSON.parse(r.result.value);
    report(v.what > 200 && v.glance && v.predict >= 2 && v.source && v.folded === 0,
      `without JavaScript the explanation, lesson text and folded callouts are readable on ${slug}`, JSON.stringify(v));
  } catch (e) {
    report(false, `no-JavaScript reading on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

// ---- privacy ----
const COMPLETE = String.raw`async () => {
  const L = window.lexiconLesson;
  const pf = document.querySelector("#lx-predict form");
  pf.querySelectorAll("input[type=radio]")[1].click();
  pf.requestSubmit();
  await L.applyPreset(L.cfg.presets[0].id);
  [...document.querySelectorAll("#lx-panel button")].find((b) => /Freeze/.test(b.textContent)).click();
  await L.applyPreset(L.cfg.presets[2].id);
  const qf = document.querySelector("#lx-check form");
  qf.querySelectorAll("input[type=radio]")[1].click();
  qf.requestSubmit();
  await new Promise((r) => setTimeout(r, 150));
  const cb = [...document.querySelectorAll("#lx-complete button")].find((b) => /Mark this entry complete/.test(b.textContent));
  if (cb && !cb.disabled) cb.click();
  await new Promise((r) => setTimeout(r, 150));
  return {completed: !!L.record().completed, storage: localStorage.getItem("gelman-lexicon-learning:v1"), calls: window.__gtagCalls || []};
}`;
const GA = /googletagmanager\.com|google-analytics\.com/;

async function privacyChecks(browser) {
  const slug = "alabama-first";
  // Without consent: no analytics request at all, even after the whole lesson.
  let p = await browser.open(`concepts/${slug}.html`);
  try {
    await p.waitFor(READY, 45000);
    const r = await p.run(COMPLETE);
    const ga = p.requests.filter((u) => GA.test(u));
    report(r.completed && !ga.length, `no analytics request without consent on ${slug}`, ga.slice(0, 2).join(", "));
    const data = JSON.parse(r.storage || "{}");
    const flags = new Set(["prediction_submitted", "experiment_attempted", "quiz_attempted", "completed", "updated"]);
    const extra = Object.values(data.entries || {}).flatMap((rec) => Object.keys(rec).filter((k) => !flags.has(k)));
    report(data.v === 1 && data.entries && data.entries[slug] && !extra.length,
      `local progress holds only the documented flags on ${slug}`, extra.length ? "extra keys: " + extra.join(", ") : "");
  } catch (e) {
    report(false, `privacy without consent on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
  // With analytics enabled (a gtag stand-in): events carry only the entry number.
  p = await browser.open(`concepts/${slug}.html`, {init: "window.__gtagCalls = []; window.gtag = function () { window.__gtagCalls.push([...arguments]); };"});
  try {
    await p.waitFor(READY, 45000);
    const r = await p.run(COMPLETE);
    const allowed = new Set(["experiment_started", "prediction_submitted", "scenario_compared", "quiz_attempted", "entry_completed"]);
    const events = r.calls.filter((c) => c[0] === "event");
    const bad = events.filter((c) => !allowed.has(c[1]) || Object.keys(c[2] || {}).some((k) => k !== "entry_order") ||
      typeof (c[2] || {}).entry_order !== "number");
    report(events.length >= 4 && !bad.length, `analytics events carry only the entry number on ${slug}`,
      `${events.length} events` + (bad.length ? "; bad: " + JSON.stringify(bad[0]) : ""));
  } catch (e) {
    report(false, `privacy with analytics on ${slug}`, "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
  // Clear learning progress on the progress page.
  const seed = 'localStorage.setItem("gelman-lexicon-learning:v1", JSON.stringify({v: 1, entries: {"kangaroo": ' +
    '{prediction_submitted: true, experiment_attempted: true, quiz_attempted: true, completed: true, updated: "2026-11-17T00:00:00Z"}}}));' +
    "window.confirm = () => true;";
  p = await browser.open("progress.html", {init: `if (!sessionStorage.getItem("seeded")) { ${seed} sessionStorage.setItem("seeded", "1"); } window.confirm = () => true;`});
  try {
    await p.waitFor("document.querySelector('#lx-progress-page progress')", 20000);
    const before = await p.eval("document.querySelector('#lx-progress-page').textContent");
    await p.eval("[...document.querySelectorAll('#lx-progress-page button')].find(b => /Clear learning progress/.test(b.textContent)).click(); true");
    await p.eval("new Promise(r => setTimeout(r, 300))");
    const after = await p.eval(`({text: document.querySelector('#lx-progress-page').textContent,
      stored: JSON.parse(localStorage.getItem("gelman-lexicon-learning:v1") || '{"entries":{}}').entries})`);
    report(/1 of \d+ entries complete/.test(before) && /0 of \d+ entries complete/.test(after.text) && !Object.keys(after.stored).length,
      "Clear learning progress empties local progress", `before: ${before.match(/\d+ of \d+ entries complete/)}, after: ${after.text.match(/\d+ of \d+ entries complete/)}`);
  } catch (e) {
    report(false, "Clear learning progress", "test error: " + e.message.split("\n")[0]);
  } finally {
    await p.close();
  }
}

await withBrowser(resolve(ROOT, "_site"), async (browser) => {
  for (const s of ENTRIES) await axeCheck(browser, `concepts/${s}.html`);
  for (const s of ENTRIES.slice(0, 5)) await axeCheck(browser, `concepts/${s}.html`, {dark: true});
  for (const s of ENTRIES.slice(0, 5)) await axeCheck(browser, `concepts/${s}.html`, {interact: true});
  for (const t of TEMPLATES) await axeCheck(browser, t);
  for (const t of ["index.html", "problems.html", "progress.html", "about.html"]) await axeCheck(browser, t, {dark: true});
  await keyboardCheck(browser);
  await motionCheck(browser, "index.html");
  await motionCheck(browser, "concepts/statistical-significance-filter.html");
  await blockedStorageCheck(browser);
  await malformedLinkCheck(browser);
  await blockedRuntimeCheck(browser);
  await noScriptCheck(browser);
  await privacyChecks(browser);
});
console.log(failures ? `${failures} accessibility/robustness/privacy check(s) failed` : "all accessibility, robustness and privacy checks passed");
process.exit(failures ? 1 : 0);
