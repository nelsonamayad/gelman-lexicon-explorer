// Responsive check: no horizontal overflow at phone, tablet and desktop widths.
//
//   node tests/browser/responsive.mjs                       # pilots + templates at 4 widths, all entries at 360 px
//   node tests/browser/responsive.mjs --shots out/          # also save full-page screenshots
//   node tests/browser/responsive.mjs --pages concepts/kangaroo.html index.html
//
// A page fails if the document is wider than the viewport (sideways
// scrolling of the main content). Wide tables and code blocks scroll inside
// their own boxes and are allowed to. On entry pages it also checks the
// navigation: the entries sidebar marks the current entry and expands only
// its theme; on phones and small tablets it is hidden behind a toggle, with
// breadcrumbs naming the theme and entry; on wider screens the current entry
// is scrolled into view in the sidebar.

import {readFileSync, mkdirSync} from "node:fs";
import {dirname, resolve, join} from "node:path";
import {withBrowser, pool} from "./harness.mjs";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const args = process.argv.slice(2);
const take = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const shots = take("--shots");
const onlyFlag = args.indexOf("--pages");
const only = onlyFlag >= 0 ? args.slice(onlyFlag + 1) : null;
const WIDTHS = [360, 390, 768, 1280];
const PILOTS = ["statistical-significance-filter", "mister-p", "weakly-informative-priors", "javert-paradox", "alabama-first"];
const TEMPLATES = ["index.html", "start-here.html", "problems.html", "progress.html", "tours/surveys.html",
  "themes/noise-and-evidence.html", "about.html"];
const inventory = JSON.parse(readFileSync(resolve(ROOT, "learning/inventory.json"), "utf8"));

const jobsList = [];
const full = only || [...PILOTS.map((s) => `concepts/${s}.html`), ...TEMPLATES];
for (const page of full) for (const w of WIDTHS) jobsList.push({page, w});
if (!only) {
  for (const e of inventory.entries) {
    if (!PILOTS.includes(e.slug)) jobsList.push({page: `concepts/${e.slug}.html`, w: 360});
  }
}
if (shots) mkdirSync(resolve(ROOT, shots), {recursive: true});

const OVERFLOW = String.raw`() => {
  const vw = document.documentElement.clientWidth;
  const over = [];
  for (const el of document.querySelectorAll("main *, header *, footer *")) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.right <= vw + 1) continue;
    // ignore content inside its own scroll box
    let p = el.parentElement, scrolls = false;
    while (p && p !== document.body) {
      const s = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(s.overflowX) && p.clientWidth < p.scrollWidth + 1 && p.getBoundingClientRect().right <= vw + 1) { scrolls = true; break; }
      p = p.parentElement;
    }
    if (!scrolls) over.push((el.id ? "#" + el.id : el.tagName.toLowerCase() + "." + [...el.classList].slice(0, 2).join(".")) + " right=" + Math.round(r.right));
  }
  return {docWidth: document.documentElement.scrollWidth, vw, over: over.slice(0, 5)};
}`;

const NAV = String.raw`() => {
  const sb = document.getElementById("quarto-sidebar");
  if (!sb) return {sidebar: false};
  const act = sb.querySelector("a.active");
  const sr = sb.getBoundingClientRect(), ar = act ? act.getBoundingClientRect() : null;
  const crumbs = document.querySelector(".quarto-page-breadcrumbs");
  return {sidebar: true, active: !!act, open: sb.querySelectorAll("ul.collapse.show").length,
    hidden: getComputedStyle(sb).display === "none" || sr.width === 0,
    toggle: !!document.querySelector(".quarto-btn-toggle"),
    crumbs: crumbs ? crumbs.textContent.replace(/\s+/g, " ").trim() : "",
    inView: !!(ar && ar.height > 0 && ar.top >= sr.top - 1 && ar.bottom <= sr.bottom + 1)};
}`;

const results = await withBrowser(resolve(ROOT, "_site"), (browser) =>
  pool(jobsList, 4, async ({page, w}) => {
    const p = await browser.open(page, {width: w, height: 800, mobile: w < 768});
    const problems = [];
    try {
      if (page.startsWith("concepts/")) {
        await p.waitFor("window.lexiconLesson && window.lexiconLesson.current && document.querySelector('#lx-panel .lx-metric')", 45000);
      } else {
        await p.waitFor("document.readyState === 'complete'", 20000);
      }
      await p.eval("new Promise(r => setTimeout(r, 400))");
      const o = await p.run(OVERFLOW);
      if (o.docWidth > o.vw + 1) problems.push(`page is ${o.docWidth}px wide in a ${o.vw}px viewport: ${o.over.join(", ")}`);
      if (page.startsWith("concepts/")) {
        const n = await p.run(NAV);
        if (!n.sidebar || !n.active) problems.push("the sidebar doesn't mark the current entry");
        else {
          if (n.open !== 1) problems.push(`the sidebar expands ${n.open} theme groups instead of the current one`);
          // Quarto collapses the docked sidebar below its "lg" breakpoint (992px).
          if (w < 992 && (!n.hidden || !n.toggle)) problems.push("on a small screen the sidebar isn't collapsed behind a toggle");
          if (w < 992 && !/·/.test(n.crumbs)) problems.push("no breadcrumbs naming the current entry on a small screen");
          if (w >= 992 && !n.inView) problems.push("the current entry isn't scrolled into view in the sidebar");
        }
      }
      if (shots) {
        const h = await p.eval("Math.min(document.documentElement.scrollHeight, 16000)");
        await p.send("Emulation.setDeviceMetricsOverride", {width: w, height: h, deviceScaleFactor: 1, mobile: w < 768});
        await p.eval("new Promise(r => setTimeout(r, 300))");
        await p.screenshot(join(resolve(ROOT, shots), `${page.replace(/[\/.]/g, "_")}-${w}.png`));
      }
    } catch (e) {
      problems.push("test error: " + e.message.split("\n")[0]);
    } finally {
      await p.close();
    }
    if (problems.length || only) console.log(`${problems.length ? "FAIL" : "ok  "} ${page} @ ${w}px`);
    for (const x of problems) console.log("     " + x);
    return {page, w, problems};
  }));
const failed = results.filter((r) => r.problems.length);
console.log(`${results.length} page widths checked, ${failed.length} with horizontal overflow or errors`);
process.exit(failed.length ? 1 : 0);
