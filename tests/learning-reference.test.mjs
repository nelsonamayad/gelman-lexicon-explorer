// Reference tests for lessons marked "reference-tested" in learning/entries/.
//   node --test tests/learning-reference.test.mjs
//
// Deterministic (analytic) checks run here in Node, against values computed
// in R (R 4.6.0; the script is in the comments). The Monte Carlo property
// checks, which run the page's own simulation over many seeds, are in
// tests/browser/reference.mjs.
//
// R reference script:
//   pw <- function(th, se) 1 - pnorm(1.96 - th / se) + pnorm(-1.96 - th / se)
//   typem <- function(th, se) {
//     cc <- 1.96 * se; f <- function(x) abs(x) * dnorm(x, th, se)
//     (integrate(f, cc, Inf)$value + integrate(f, -Inf, -cc)$value) / pw(th, se) / th
//   }
//   types <- function(th, se) pnorm(-1.96 - th / se) / pw(th, se)

import {test} from "node:test";
import assert from "node:assert/strict";
import {pnorm, dnorm} from "../js/stats.js";

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// statistical-significance-filter: the page computes
//   power = 1 - pnorm(1.96 - theta / se) + pnorm(-1.96 - theta / se)
const power = (theta, se) => 1 - pnorm(1.96 - theta / se) + pnorm(-1.96 - theta / se);

test("statistical-significance-filter: analytic power matches R", () => {
  const R = [[0.2, 0.25, 0.1259144711], [0.2, 0.05, 0.9793248384], [0, 0.25, 0.0499957903],
    [0.5, 0.25, 0.5159909117], [1, 0.5, 0.5159909117], [0.1, 1, 0.0511420334]];
  for (const [theta, se, want] of R) close(power(theta, se), want, 1e-6, `power(${theta}, ${se})`);
});

// Exact conditional Type M and Type S by numerical integration in JS, checked
// against R's integrate(); the browser test then checks the page's Monte
// Carlo estimates against these exact values.
export function typeM(theta, se) {
  const c = 1.96 * se, lo = theta - 12 * se, hi = theta + 12 * se, n = 20000;
  let num = 0;
  const h = (hi - lo) / n;
  for (let i = 0; i <= n; i++) {
    const x = lo + i * h;
    if (Math.abs(x) <= c) continue;
    const w = i === 0 || i === n ? 0.5 : 1;
    num += w * Math.abs(x) * dnorm(x, theta, se) * h;
  }
  return num / power(theta, se) / theta;
}
export const typeS = (theta, se) => pnorm(-1.96 - theta / se) / power(theta, se);

test("statistical-significance-filter: exact Type M and Type S match R", () => {
  close(typeM(0.2, 0.25), 3.0628460189, 2e-3, "type M (0.2, 0.25)");
  close(typeM(0.2, 0.05), 1.0127128618, 2e-3, "type M (0.2, 0.05)");
  close(typeM(0.5, 0.25), 1.3862764550, 2e-3, "type M (0.5, 0.25)");
  close(typeS(0.2, 0.25), 0.0229526285, 1e-6, "type S (0.2, 0.25)");
  close(typeS(0.5, 0.25), 0.0000726270, 1e-7, "type S (0.5, 0.25)");
});

// weakly-informative-priors: prior_big = 2 * (1 - pnorm(5 / s))
test("weakly-informative-priors: prior tail probability matches R", () => {
  const R = [[0.5, 0], [2.5, 0.0455002639], [10, 0.6170750775]];
  for (const [s, want] of R) close(2 * (1 - pnorm(5 / s)), want, 1e-6, `P(|beta| > 5 | s = ${s})`);
});

// javert-paradox: the two toy-model curves are closed-form; check the values
// the lesson's prediction feedback quotes.
test("javert-paradox: the quoted toy-model values follow from its formulas", () => {
  const corrected = (r, e) => 1 - Math.exp(-r * e * e / 4);
  const javert = (tol, e) => 1 / (1 + Math.exp(-(e - tol)));
  close(corrected(0.06, 2), 0.0582, 1e-3, "correction after 2 pushes");
  close(javert(4, 2), 0.1192, 1e-3, "Javert label after 2 pushes");
  close(corrected(0.06, 10), 0.7769, 1e-3, "correction after 10 pushes");
  assert.ok(javert(4, 10) > 0.99, "Javert label after 10 pushes is near certain");
});
