// End-to-end test of the guided lesson on every entry page.
//
//   node tests/browser/lessons.mjs                 # every entry in _site/
//   node tests/browser/lessons.mjs kangaroo sixteen
//   node tests/browser/lessons.mjs --jobs 6 --out learning/reports/e2e-results.json
//
// For each page, in headless Chrome: one of each lesson root; no Observable
// error box; the original chart, readout and code tabs; every scenario sets
// its controls and produces metrics that are numbers or N/A with a reason
// (never NaN, Infinity or blank); the scenarios don't all give the same
// metrics; a prediction is submitted and revealed; a run is frozen and
// compared; Reset restores the published defaults, clears the comparison
// and keeps progress; the check question is attempted; the entry is marked
// complete; and the shared link for the stress scenario, opened in a new
// tab, restores the same controls and the same metric values. Console errors
// and failed requests fail the page.

import {readFileSync, writeFileSync, mkdirSync, readdirSync} from "node:fs";
import {dirname, resolve} from "node:path";
import {withBrowser, pool} from "./harness.mjs";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const jobs = Number(opt("--jobs", "4"));
const out = opt("--out", null);
const site = resolve(ROOT, opt("--site", "_site"));
const inventory = JSON.parse(readFileSync(resolve(ROOT, "learning/inventory.json"), "utf8"));
const built = new Set(readdirSync(resolve(site, "concepts")).filter((f) => f.endsWith(".html")).map((f) => f.slice(0, -5)));
const slugs = args.length ? args : inventory.entries.map((e) => e.slug);

const IN_PAGE = String.raw`async () => {
  const out = {problems: [], presets: {}};
  const P = (m) => out.problems.push(m);
  const q = (s) => [...document.querySelectorAll(s)];
  const L = window.lexiconLesson;
  const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const same = (a, b) => Array.isArray(a) || Array.isArray(b)
    ? JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort())
    : (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-9 : a === b);
  for (const id of ["lx-config", "lx-predict", "lx-scenarios", "lx-panel", "lx-check", "lx-complete", "lx-explain", "lx-status"]) {
    const n = q("#" + id).length;
    if (n !== 1) P("expected one #" + id + ", found " + n);
  }
  const errBox = () => q(".observablehq--error").map((e) => e.textContent.trim().slice(0, 200))[0];
  if (errBox()) P("Observable error: " + errBox());
  const sec = document.getElementById("simulated-example");
  if (!sec || !sec.querySelector("svg[aria-label]")) P("no labelled chart");
  if (!sec || !sec.querySelector(".sim-readout")) P("no readout under the chart");
  const tabs = q("details.sim-code .panel-tabset .nav-link").map((a) => a.textContent.trim());
  for (const t of ["Observable JS", "R", "Python"]) if (!tabs.includes(t)) P("code tab missing: " + t);
  const metricCheck = (label) => {
    const cards = q("#lx-panel .lx-metric");
    if (cards.length !== L.cfg.metrics.length) P(label + ": " + cards.length + " metric cards, expected " + L.cfg.metrics.length);
    const texts = {};
    for (const c of cards) {
      const v = c.querySelector(".lx-metric-value").textContent.trim();
      if (!v || /NaN|Infinity|undefined|null|\[object/.test(v)) P(label + ": metric " + c.dataset.metric + ' shows "' + v + '"');
      if (v === "N/A" && !(c.querySelector(".lx-metric-na") || {}).textContent) P(label + ": N/A without a reason");
      texts[c.dataset.metric] = v;
    }
    for (const m of L.cfg.metrics) {
      if (!L.current || !(m.id in L.current.outcome.metrics)) P(label + ": learningOutcome has no metric " + m.id);
    }
    return texts;
  };
  out.defaults = metricCheck("defaults");
  for (const c of L.controls) {
    if (!L.els[c.name]) P("control " + c.name + " not bound");
  }
  // Scenarios
  for (const p of L.cfg.presets) {
    try {
      await L.applyPreset(p.id);
    } catch (e) {
      P("scenario " + p.id + ": " + e.message);
      continue;
    }
    await tick(60);
    for (const [k, v] of Object.entries(p.values)) {
      const el = L.els[k];
      if (!el) P("scenario " + p.id + ": no control " + k);
      else if (!same(el.value, v)) P("scenario " + p.id + ": control " + k + " is " + JSON.stringify(el.value) + ", expected " + JSON.stringify(v));
    }
    if (errBox()) P("scenario " + p.id + ": Observable error: " + errBox());
    // A scenario may switch the display to a table (the click-through layers).
    if (!sec.querySelector("svg[aria-label], table")) P("scenario " + p.id + ": chart disappeared");
    const pressed = q('#lx-scenarios [aria-pressed="true"]').map((b) => b.dataset.preset);
    if (pressed.join() !== p.id) P("scenario " + p.id + ": pressed buttons " + pressed.join());
    out.presets[p.id] = {
      metrics: metricCheck("scenario " + p.id),
      raw: L.current.outcome.metrics,
      readout: q("#simulated-example .sim-readout").map((r) => r.textContent.trim().replace(/\s+/g, " ")).join(" | ").slice(0, 600),
    };
  }
  const sigs = Object.values(out.presets).map((p) => JSON.stringify(p.metrics));
  if (new Set(sigs).size < Math.min(3, L.cfg.presets.length)) P("scenarios do not all give different metrics: " + sigs.join(" / "));
  // Predict
  const pf = document.querySelector("#lx-predict form");
  const pfb = pf.querySelector(".lx-feedback");
  const wrong = L.cfg.prediction.correct_index === 0 ? 1 : 0;
  pf.querySelectorAll("input[type=radio]")[wrong].click();
  pf.requestSubmit();
  await tick();
  if (!L.record().prediction_submitted) P("prediction was not recorded");
  if (pfb.textContent.includes(L.cfg.prediction.feedback[L.cfg.prediction.correct_index])) P("the answer showed before Reveal");
  const reveal = [...pf.querySelectorAll("button")].find((b) => /Reveal/.test(b.textContent));
  if (!reveal || reveal.disabled) P("Reveal is not available after locking in");
  else reveal.click();
  await tick();
  if (!pfb.textContent.includes(L.cfg.prediction.feedback[L.cfg.prediction.correct_index])) P("Reveal did not explain the answer");
  const why = document.querySelector("#lx-explain .lx-why .callout-header");
  if (!why || why.getAttribute("aria-expanded") !== "true") P("Reveal did not open the explanation");
  const stressId = (L.cfg.presets.find((x) => x.id === "stress") || L.cfg.presets[2]).id;
  // Compare
  await L.applyPreset(L.cfg.presets[0].id);
  q("#lx-panel button").find((b) => /Freeze/.test(b.textContent)).click();
  await L.applyPreset(stressId);
  await tick();
  const rows = q("#lx-panel .lx-table tbody tr").length;
  const expectRows = 1 + L.controls.length + L.cfg.metrics.length;
  if (rows !== expectRows) P("comparison table has " + rows + " rows, expected " + expectRows);
  const tableText = (document.querySelector("#lx-panel .lx-table") || {}).textContent || "";
  if (/NaN|Infinity|undefined/.test(tableText)) P("comparison table shows NaN/Infinity/undefined");
  // Reset (the existing button in _sim-tools.html)
  const resetBtn = q(".sim-tools button").find((b) => /Reset/.test(b.textContent));
  if (!resetBtn) P("no Reset button");
  else {
    resetBtn.click();
    try {
      await L.waitFor(L.defaults);
    } catch (e) {
      P("Reset: " + e.message);
    }
    await tick();
    if (L.frozen) P("Reset did not clear the comparison");
    for (const c of L.controls) if (!same(L.els[c.name].value, c.value)) P("Reset left " + c.name + " at " + JSON.stringify(L.els[c.name].value));
    if (!L.record().prediction_submitted || !L.record().experiment_attempted) P("Reset erased learning progress");
  }
  // Check your learning
  const qf = document.querySelector("#lx-check form");
  const qwrong = L.cfg.question.correct_index === 0 ? 1 : 0;
  qf.querySelectorAll("input[type=radio]")[qwrong].click();
  qf.requestSubmit();
  await tick();
  if (!L.record().quiz_attempted) P("check question was not recorded");
  if (!qf.querySelector(".lx-feedback").textContent.includes(L.cfg.question.feedback[qwrong])) P("check question gave no feedback");
  const retry = [...qf.querySelectorAll("button")].find((b) => /Try again/.test(b.textContent));
  if (!retry || retry.hidden) P("no retry after a wrong answer");
  // Complete
  const cb = q("#lx-complete button").find((b) => /Mark this entry complete/.test(b.textContent));
  if (!cb || cb.disabled) P("Mark complete is not enabled after the three steps");
  else cb.click();
  await tick();
  if (!L.record().completed) P("completion was not recorded");
  // Share: the stress scenario, to reopen in a new tab
  await L.applyPreset(stressId);
  await tick(60);
  out.share = {url: L.shareURL(), preset: stressId, values: L.values(), metrics: L.current.outcome.metrics};
  out.storage = localStorage.getItem("gelman-lexicon-learning:v1");
  return out;
}`;

const ROUND_TRIP = String.raw`async (expect) => {
  const L = window.lexiconLesson;
  const same = (a, b) => Array.isArray(a) || Array.isArray(b)
    ? JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort())
    : (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-9 : a === b);
  try {
    await L.waitFor(expect.values, 15000);
  } catch (e) {
    return ["shared link did not restore the settings: " + JSON.stringify(L.values())];
  }
  await new Promise((r) => setTimeout(r, 100));
  const p = [];
  if (L.activePreset !== expect.preset) p.push("shared link did not select scenario " + expect.preset + " (got " + L.activePreset + ")");
  for (const [k, v] of Object.entries(expect.metrics)) {
    const got = L.current.outcome.metrics[k];
    const bothNaN = (v === null || Number.isNaN(v)) && (got === null || Number.isNaN(got));
    if (!bothNaN && !same(got, v)) p.push("shared link gave " + k + " = " + got + ", expected " + v);
  }
  if (document.querySelector(".observablehq--error")) p.push("Observable error after opening the shared link");
  return p;
}`;

async function testEntry(browser, slug) {
  const res = {slug, problems: [], console: [], failed: []};
  if (!built.has(slug)) {
    res.problems.push("page not built");
    return res;
  }
  let page;
  try {
    page = await browser.open(`concepts/${slug}.html`);
    await page.waitFor("window.lexiconLesson && window.lexiconLesson.current && document.querySelector('#lx-panel .lx-metric')", 45000);
    const r = await page.run(IN_PAGE, null, {timeout: 90000});
    res.problems.push(...r.problems);
    res.presets = r.presets;
    res.defaults = r.defaults;
    const stored = JSON.parse(r.storage || "{}");
    const keys = Object.keys(stored.entries?.[slug] || {}).sort().join();
    if (keys !== "completed,experiment_attempted,prediction_submitted,quiz_attempted,updated") {
      res.problems.push("unexpected progress record: " + keys);
    }
    res.console.push(...page.errors);
    res.failed.push(...page.failed);
    await page.close();
    // Reopen the shared link in a fresh tab.
    page = await browser.open(r.share.url.replace(/^https?:\/\/[^/]+\//, ""));
    await page.waitFor("window.lexiconLesson && window.lexiconLesson.current", 45000);
    res.problems.push(...(await page.run(ROUND_TRIP, r.share, {timeout: 30000})));
    res.console.push(...page.errors);
    res.failed.push(...page.failed);
  } catch (e) {
    res.problems.push("test error: " + e.message.split("\n")[0]);
  } finally {
    if (page) await page.close();
  }
  // Fonts and analytics are external and optional; anything else failing is a bug.
  res.failed = res.failed.filter((f) => !/fonts\.(googleapis|gstatic)\.com|googletagmanager/.test(f));
  res.problems.push(...res.console.map((c) => "console: " + c), ...res.failed.map((f) => "request failed: " + f));
  return res;
}

const started = Date.now();
const results = await withBrowser(site, (browser) =>
  pool(slugs, jobs, async (slug) => {
    let r = await testEntry(browser, slug);
    if (r.problems.length) {
      // retry once (slow first loads), but report the first attempt if both fail
      const again = await testEntry(browser, slug);
      if (again.problems.length) again.problems = [...new Set([...r.problems, ...again.problems])];
      r = again;
    }
    console.log(`${r.problems.length ? "FAIL" : "ok  "} ${slug}`);
    for (const p of r.problems) console.log("     " + p);
    return r;
  }));
const failed = results.filter((r) => r.problems.length);
console.log(`${results.length} entries tested, ${failed.length} with problems (${Math.round((Date.now() - started) / 1000)} s)`);
if (out) {
  mkdirSync(dirname(resolve(ROOT, out)), {recursive: true});
  writeFileSync(resolve(ROOT, out), JSON.stringify({
    generated: new Date().toISOString(), tested: results.length, failed: failed.length,
    results: results.map(({slug, problems, presets}) => ({slug, ok: !problems.length, problems,
      presets: Object.fromEntries(Object.entries(presets || {}).map(([k, v]) => [k, v.metrics]))})),
  }, null, 1) + "\n");
}
process.exit(failed.length ? 1 : 0);
