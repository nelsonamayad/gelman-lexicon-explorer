// Reference checks that run a page's own simulation in the browser.
//   node tests/browser/reference.mjs
//
// Stochastic metrics are averaged over many seeds and compared with an exact
// value; the tolerance is 3.5 Monte Carlo standard errors, estimated from the
// spread across seeds, not from one lucky seed. Deterministic metrics are
// compared with their closed form. Exact values come from R (see
// tests/learning-reference.test.mjs).

import {dirname, resolve} from "node:path";
import {withBrowser} from "./harness.mjs";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");

const CHECKS = [
  {slug: "statistical-significance-filter", kind: "mc", settings: {theta: 0.2, se: 0.25}, seeds: 40,
    metric: "sig_rate", exact: 0.1259144711, what: "share significant vs analytic power"},
  {slug: "statistical-significance-filter", kind: "mc", settings: {theta: 0.2, se: 0.25}, seeds: 40,
    metric: "type_m", exact: 3.0628460189, what: "exaggeration ratio vs exact Type M"},
  {slug: "statistical-significance-filter", kind: "mc", settings: {theta: 0.5, se: 0.25}, seeds: 40,
    metric: "type_m", exact: 1.3862764550, what: "exaggeration ratio vs exact Type M at 52% power"},
  {slug: "statistical-significance-filter", kind: "exact", settings: {theta: 0.2, se: 0.05, seed: 1},
    metric: "power", exact: 0.9793248384, tol: 1e-6, what: "analytic power"},
  {slug: "statistical-significance-filter", kind: "na", settings: {theta: 0, se: 0.25, seed: 42},
    metric: "type_m", what: "Type M undefined at theta = 0"},
  {slug: "weakly-informative-priors", kind: "exact", settings: {priorSd: 10, n: 20, trueBeta: 1.5, seed: 13},
    metric: "prior_big", exact: 0.6170750775, tol: 1e-6, what: "prior tail probability"},
  {slug: "javert-paradox", kind: "exact", settings: {responsiveness: 0.06, tolerance: 4},
    metric: "corrected_10", exact: 1 - Math.exp(-0.06 * 100 / 4), tol: 1e-9, what: "toy-model correction curve"},
  {slug: "javert-paradox", kind: "exact", settings: {responsiveness: 0.06, tolerance: 4},
    metric: "javert_10", exact: 1 / (1 + Math.exp(-6)), tol: 1e-9, what: "toy-model Javert curve"},
  // Exact values below were computed in R (pnorm, lgamma, plogis, lm).
  {slug: "sqrt-12-5-13", kind: "exact", settings: {s1: 12, s2: 5, seed: 101},
    metric: "halve1", exact: 7.81024967591, tol: 1e-9, what: "sqrt(6^2 + 5^2)"},
  {slug: "sqrt-12-5-13", kind: "mc", settings: {s1: 12, s2: 5}, seeds: 20,
    metric: "mc_total", exact: 13, what: "simulated total sd vs sqrt(12^2 + 5^2)"},
  {slug: "schoolyard-evolutionary-biology", kind: "exact", settings: {d: 0.3, seed: 107},
    metric: "overlap", exact: 0.88076461526, tol: 1e-6, what: "overlap 2 pnorm(-d/2)"},
  {slug: "schoolyard-evolutionary-biology", kind: "exact", settings: {d: 1.5, seed: 107},
    metric: "superiority", exact: 0.855577816827, tol: 1e-6, what: "probability of superiority pnorm(d/sqrt 2)"},
  {slug: "schoolyard-evolutionary-biology", kind: "mc", settings: {d: 0.3}, seeds: 30,
    metric: "sim_above", exact: 0.6179114222, what: "simulated share above the other group's mean vs pnorm(d)"},
  {slug: "torment-executioner", kind: "exact", settings: {p: 0.6, seed: 130},
    metric: "four", exact: 0.0256, tol: 1e-12, what: "four-word survival (1 - p)^4"},
  {slug: "end-of-novel", kind: "exact", settings: {tau: 6, cost: 2},
    metric: "t_star", exact: 12.7215812172, tol: 1e-6, what: "stopping time tau log(100 / (c tau))"},
  {slug: "end-of-novel", kind: "exact", settings: {tau: 6, cost: 8},
    metric: "t_star", exact: 4.40381505048, tol: 1e-6, what: "stopping time with costly delay"},
  {slug: "high-dimensional-space", kind: "mc", settings: {d: 100}, seeds: 20,
    metric: "mean_dist", exact: 9.97503163955, what: "mean distance vs E[chi_100]"},
  {slug: "year-jesus-was-born", kind: "exact", settings: {center: "Year 0 (no centering)"},
    metric: "intercept", exact: 1007.11295555, tol: 1e-6, what: "uncentered intercept vs R lm()"},
  {slug: "year-jesus-was-born", kind: "exact", settings: {center: "Year 0 (no centering)"},
    metric: "se_a", exact: 21.3680207414, tol: 1e-6, what: "intercept standard error vs R lm()"},
  {slug: "year-jesus-was-born", kind: "exact", settings: {center: "Year 1950"},
    metric: "intercept", exact: 240.200732198, tol: 1e-6, what: "intercept centered at 1950 vs R lm()"},
  {slug: "marginal", kind: "exact", settings: {b: 1.2, x0: 0.5, seed: 126},
    metric: "slope", exact: 0.299251248231, tol: 1e-9, what: "derivative b p (1 - p) vs R plogis()"},
  {slug: "mathematical-simplicity", kind: "exact", settings: {sigmaDeg: 1.5, nPer: 200, seed: 90},
    metric: "p40_truth", exact: 0.081447452015, tol: 1e-6, what: "geometric putting model at 40 feet"},
  {slug: "bayesian-cringe", kind: "mc", settings: {tau: 0.15, se: 0.3}, seeds: 30,
    metric: "rmse_informed", exact: 0.13416407865, what: "informed-prior RMSE vs posterior sd"},
];

const SWEEP = String.raw`async ({settings, seeds, metric}) => {
  const L = window.lexiconLesson;
  const out = [];
  for (let s = 1; s <= seeds; s++) {
    const v = {...settings, seed: s};
    L.setControls(v);
    await L.waitFor(v, 20000);
    out.push(L.current.outcome.metrics[metric]);
  }
  return out.map((x) => (x === null || x === undefined || Number.isNaN(x) ? null : x));
}`;
const ONE = String.raw`async ({settings, metric}) => {
  const L = window.lexiconLesson;
  L.setControls(settings);
  await L.waitFor(settings, 20000);
  const v = L.current.outcome.metrics[metric];
  const card = document.querySelector('#lx-panel .lx-metric[data-metric="' + metric + '"] .lx-metric-value');
  return {v: Number.isNaN(v) ? "NaN" : v, shown: card && card.textContent};
}`;

let failed = 0;
await withBrowser(resolve(ROOT, "_site"), async (browser) => {
  for (const c of CHECKS) {
    const page = await browser.open(`concepts/${c.slug}.html`);
    await page.waitFor("window.lexiconLesson && window.lexiconLesson.current", 45000);
    let ok, detail;
    if (c.kind === "mc") {
      const xs = (await page.run(SWEEP, c, {timeout: 180000})).filter((x) => x !== null);
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
      const se = sd / Math.sqrt(xs.length);
      ok = xs.length >= c.seeds * 0.9 && Math.abs(m - c.exact) <= 3.5 * se;
      detail = `mean ${m.toFixed(4)} over ${xs.length} seeds, exact ${c.exact.toFixed(4)}, MC se ${se.toFixed(4)}`;
    } else if (c.kind === "exact") {
      const r = await page.run(ONE, c);
      ok = Math.abs(r.v - c.exact) <= c.tol;
      detail = `${r.v} vs ${c.exact}`;
    } else {
      const r = await page.run(ONE, c);
      ok = r.v === "NaN" && r.shown === "N/A";
      detail = `value ${r.v}, shown "${r.shown}"`;
    }
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${c.slug}: ${c.what} (${detail})`);
    await page.close();
  }
});
console.log(`${CHECKS.length} reference checks, ${failed} failed`);
process.exit(failed ? 1 : 0);
