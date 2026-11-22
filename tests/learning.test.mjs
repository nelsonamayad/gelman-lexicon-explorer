// Unit tests for the pure parts of js/learning.js: the URL state codec, the
// progress store, metric formatting, CSV export and script patching.
//   node --test tests/learning.test.mjs

import {test} from "node:test";
import assert from "node:assert/strict";
import {
  encodeState, decodeState, roundStep, createStore, sanitizeProgress, canComplete, STORAGE_KEY,
  formatMetric, formatDelta, toCSV, patchScript, stripAnnotations, M,
} from "../js/learning.js";

const controls = [
  {name: "theta", type: "range", min: 0, max: 1, step: 0.05, value: 0.2, label: "True effect"},
  {name: "se", type: "range", min: 0.05, max: 1, step: 0.05, value: 0.25, label: "Standard error"},
  {name: "seed", type: "range", min: 1, max: 500, step: 1, value: 42, label: "Random seed"},
  {name: "order", type: "radio", options: ["Alphabetical", "By value"], value: "Alphabetical", label: "Sort"},
  {name: "bw", type: "toggle", value: false, label: "Black and white"},
  {name: "forks", type: "checkbox", options: ["A", "B", "C"], value: ["A", "C"], label: "Forks"},
];
const presets = [{id: "baseline"}, {id: "stress"}];

test("URL state round-trips every control type", () => {
  const values = {theta: 0.35, se: 0.1, seed: 7, order: "By value", bw: true, forks: ["C", "A"]};
  const qs = encodeState(controls, values, "stress");
  const st = decodeState(controls, "?" + qs, presets);
  assert.equal(st.present, true);
  assert.equal(st.preset, "stress");
  assert.deepEqual(st.errors, []);
  assert.deepEqual(st.values, {theta: 0.35, se: 0.1, seed: 7, order: "By value", bw: true, forks: ["A", "C"]});
});

test("an empty checkbox selection survives the round trip", () => {
  const st = decodeState(controls, "?" + encodeState(controls, {forks: []}), presets);
  assert.deepEqual(st.values.forks, []);
});

test("links without lx are ignored entirely", () => {
  const st = decodeState(controls, "?theta=0.5&q=search", presets);
  assert.equal(st.present, false);
  assert.deepEqual(st.values, {});
});

test("malformed, out-of-range and unknown values are dropped with a message", () => {
  const st = decodeState(controls,
    "?lx=1&preset=%3Cscript%3E&x.theta=abc&x.se=7&x.seed=1e400&x.order=9&x.bw=yes&x.forks=0.7&x.nope=1&x.seed=3",
    presets);
  assert.equal(st.preset, null);
  assert.deepEqual(st.values, {seed: 3}, "only the one valid value is kept");
  assert.ok(st.errors.length >= 7, st.errors.join(" | "));
  assert.ok(st.errors.every((e) => !e.includes("<")), "error text never echoes markup");
});

test("values snap to the slider's step", () => {
  assert.equal(roundStep(controls[0], 0.333), 0.35);
  assert.equal(roundStep(controls[1], 0.07), 0.05);
  assert.equal(roundStep(controls[2], 41.6), 42);
  const st = decodeState(controls, "?lx=1&x.theta=0.33", presets);
  assert.equal(st.values.theta, 0.35);
});

test("a link from a newer version is read where possible, with a note", () => {
  const st = decodeState(controls, "?lx=9&x.theta=0.4", presets);
  assert.equal(st.values.theta, 0.4);
  assert.match(st.errors[0], /newer version/);
  assert.equal(decodeState(controls, "?lx=zero", presets).errors.length, 1);
});

function memoryStorage() {
  const m = new Map();
  return {getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k), dump: () => m};
}

test("progress store keeps only flags and a timestamp, under a versioned key", () => {
  const s = memoryStorage();
  const store = createStore(s, () => "2026-11-17T00:00:00.000Z");
  store.set("kangaroo", {prediction_submitted: true, answer: "B", seed: 4});
  store.set("kangaroo", {quiz_attempted: true});
  const raw = JSON.parse(s.getItem(STORAGE_KEY));
  assert.deepEqual(raw.entries.kangaroo,
    {prediction_submitted: true, quiz_attempted: true, updated: "2026-11-17T00:00:00.000Z"});
  assert.equal(store.persistent, true);
  assert.equal(STORAGE_KEY, "gelman-lexicon-learning:v1");
});

test("completion requires prediction, experiment and an attempted check, not a correct answer", () => {
  assert.equal(canComplete({prediction_submitted: true, experiment_attempted: true}), false);
  assert.equal(canComplete({prediction_submitted: true, experiment_attempted: true, quiz_attempted: true}), true);
});

test("clearing progress removes everything; unsetting the last flag removes the entry", () => {
  const s = memoryStorage();
  const store = createStore(s);
  store.set("a-chicken", {completed: true});
  store.set("a-chicken", {completed: false});
  assert.deepEqual(store.all(), {});
  store.set("sixteen", {quiz_attempted: true});
  store.clear();
  assert.equal(s.getItem(STORAGE_KEY), null);
  assert.deepEqual(store.all(), {});
});

test("blocked storage falls back to memory without throwing", () => {
  const throwing = {getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); },
    removeItem() { throw new Error("blocked"); }};
  const store = createStore(throwing);
  assert.doesNotThrow(() => store.set("kangaroo", {quiz_attempted: true}));
  assert.equal(store.get("kangaroo").quiz_attempted, true);
  assert.equal(store.persistent, false);
  const none = createStore(() => { throw new Error("SecurityError"); });
  none.set("sixteen", {completed: true});
  assert.equal(none.persistent, false);
  assert.equal(none.get("sixteen").completed, true);
});

test("corrupt or hostile stored progress is sanitized", () => {
  assert.deepEqual(sanitizeProgress("nonsense"), {v: 1, entries: {}});
  const clean = sanitizeProgress({v: 1, entries: {
    "kangaroo": {completed: true, quiz_attempted: "yes", notes: "free text", updated: "2026-11-17T00:00:00Z"},
    "../evil": {completed: true},
    "empty": {notes: "x"},
  }});
  assert.deepEqual(clean.entries, {kangaroo: {completed: true, updated: "2026-11-17T00:00:00Z"}});
});

test("undefined metrics format as N/A with a reason, never NaN or Infinity", () => {
  for (const v of [NaN, Infinity, -Infinity, null, undefined, ""]) {
    const f = formatMetric(v, {unit: "ratio", na: "Undefined when theta is 0."});
    assert.equal(f.text, "N/A");
    assert.equal(f.reason, "Undefined when theta is 0.");
  }
  assert.equal(formatMetric(NaN, {unit: "percent"}, "No draws were significant.").reason, "No draws were significant.");
  assert.match(formatMetric(NaN, {unit: "number"}).reason, /Not defined/);
});

test("metrics keep their units", () => {
  assert.equal(formatMetric(0.1259, {unit: "percent"}).text, "13%");
  assert.equal(formatMetric(0.0229, {unit: "percent", digits: 1}).text, "2.3%");
  assert.equal(formatMetric(3.0628, {unit: "ratio", digits: 1}).text, "3.1×");
  assert.equal(formatMetric(1234.4, {unit: "count"}).text, "1,234");
  assert.equal(formatMetric(-0.0004, {unit: "number", digits: 2}).text, "0.00");
  assert.equal(formatMetric(-1.44, {unit: "number", digits: 1, suffix: "points"}).text, "-1.4 points");
  assert.equal(formatMetric("3 to 7 pushes", {unit: "text"}).text, "3 to 7 pushes");
  assert.equal(formatMetric(true, {unit: "text"}).text, "true");
});

test("deltas use the metric's unit and handle undefined values", () => {
  assert.equal(formatDelta(0.13, 0.98, {unit: "percent"}), "+85 pts");
  assert.equal(formatDelta(3.06, 1.01, {unit: "ratio", digits: 1}), "−2.0");
  assert.equal(formatDelta(NaN, 1, {unit: "ratio"}), "–");
  assert.equal(formatDelta("None", "3 pushes", {unit: "text"}), "changed");
  assert.equal(formatDelta(2, 2, {unit: "count"}), "±0");
});

test("CSV quotes, escapes and neutralizes formula-like cells", () => {
  const csv = toCSV([{a: 1, b: 'say "hi", ok'}, {a: NaN, b: "=SUM(A1)", c: true}]);
  assert.equal(csv, 'a,b,c\r\n1,"say ""hi"", ok",\r\n,\'=SUM(A1),true\r\n');
});

const R = `# Demo
theta <- 0.2 # true effect # <1>
se <- 0.25
order <- "Alphabetical"
bw <- FALSE
set.seed(42) # <2>
x <- rnorm(10, theta, se)

# Annotations
# 1. Controls.
# 2. Seed.
`;
const PY = `theta = 0.2  # true effect
se = 0.25
bw = False
rng = np.random.default_rng(42)
`;

test("patchScript rewrites validated assignments and lists the rest", () => {
  const map = {theta: {kind: "assign", var: "theta"}, se: {kind: "assign", var: "se"}, seed: {kind: "seed"},
    order: {kind: "assign", var: "order"}, bw: {kind: "assign", var: "bw"}};
  const values = {theta: 0.35, se: 0.05, seed: 7, order: "By value", bw: true, forks: ["A"]};
  const r = patchScript(R, "r", map, controls, values, ["Header line"]);
  assert.match(r.code, /^# Header line/);
  assert.match(r.code, /^theta <- 0\.35 # true effect$/m);
  assert.match(r.code, /^se <- 0\.05$/m);
  assert.match(r.code, /^order <- "By value"$/m);
  assert.match(r.code, /^bw <- TRUE$/m);
  assert.match(r.code, /^set\.seed\(7\)$/m);
  assert.doesNotMatch(r.code, /# <\d>|# Annotations/);
  assert.deepEqual(r.manual.map((c) => c.name), ["forks"]);
  const p = patchScript(PY, "python", {theta: {kind: "assign", var: "theta"}, bw: {kind: "assign", var: "bw"},
    seed: {kind: "seed"}}, controls, {theta: 1, bw: true, seed: 9});
  assert.match(p.code, /^theta = 1  # true effect$/m);
  assert.match(p.code, /^bw = True$/m);
  assert.match(p.code, /default_rng\(9\)/);
});

test("patchScript refuses an ambiguous or missing assignment instead of guessing", () => {
  const twice = "theta <- 0.2\ntheta <- 0.3\n";
  const r = patchScript(twice, "r", {theta: {kind: "assign", var: "theta"}}, controls, {theta: 0.5});
  assert.equal(r.applied.length, 0);
  assert.equal(r.manual[0].name, "theta");
  assert.match(r.code, /change these by hand/);
});

test("stripAnnotations removes markers and the trailer", () => {
  assert.equal(stripAnnotations(R).includes("# <1>"), false);
  assert.equal(stripAnnotations(R).includes("Annotations"), false);
});

test("stripAnnotations and patchScript handle Windows CRLF line endings", () => {
  const rCrlf = R.replace(/\n/g, "\r\n");
  const pyCrlf = PY.replace(/\n/g, "\r\n");
  assert.equal(stripAnnotations(rCrlf).includes("# <1>"), false);
  assert.equal(stripAnnotations(rCrlf).includes("Annotations"), false);
  const map = {theta: {kind: "assign", var: "theta"}, se: {kind: "assign", var: "se"}, seed: {kind: "seed"},
    order: {kind: "assign", var: "order"}, bw: {kind: "assign", var: "bw"}};
  const r = patchScript(rCrlf, "r", map, controls, {theta: 0.4, se: 0.1, seed: 99, order: "By value", bw: true});
  assert.equal(r.manual.length, 0);
  assert.match(r.code, /^theta <- 0\.4 # true effect$/m);
  assert.match(r.code, /^set\.seed\(99\)$/m);
  assert.doesNotMatch(r.code, /# <\d>|# Annotations/);
  const p = patchScript(pyCrlf, "python", {theta: {kind: "assign", var: "theta"}, bw: {kind: "assign", var: "bw"},
    seed: {kind: "seed"}}, controls, {theta: 0.75, bw: true, seed: 12});
  assert.equal(p.manual.length, 0);
  assert.match(p.code, /^theta = 0\.75  # true effect$/m);
  assert.match(p.code, /default_rng\(12\)/);
});

test("metric helpers return NaN instead of throwing on empty input", () => {
  assert.ok(Number.isNaN(M.mean([])));
  assert.ok(Number.isNaN(M.share([], () => true)));
  assert.ok(Number.isNaN(M.ratio(1, 0)));
  assert.ok(Number.isNaN(M.rmse([NaN])));
  assert.equal(M.rmse([3, 4], [0, 0]), Math.sqrt(12.5));
  assert.equal(M.share([1, 2, 3, 4], (x) => x > 2), 0.5);
  assert.ok(Number.isNaN(M.when(false, 3)));
});
