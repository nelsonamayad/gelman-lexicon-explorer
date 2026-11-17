// Baseline Largest Contentful Paint (LCP) and Cumulative Layout Shift (CLS).
//
//   node tests/browser/perf.mjs            # needs a rendered _site/
//
// Records, it doesn't fail: the targets (LCP <= 2.5 s, CLS <= 0.1) become a
// hard gate only once baselines from the publishing environment exist.
// Test conditions: headless Chrome, the site served from localhost with no
// network throttling, a cold browser context per page, desktop 1280 x 900 and
// mobile 390 x 800 viewports. Third-party fonts and libraries load from their
// CDNs as on the live site, so the numbers include that network time.

import {dirname, resolve} from "node:path";
import {withBrowser} from "./harness.mjs";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
const PAGES = ["index.html", "problems.html", "concepts/statistical-significance-filter.html", "concepts/mister-p.html",
  "concepts/weakly-informative-priors.html", "concepts/javert-paradox.html", "concepts/alabama-first.html"];
const OBSERVE = `
  window.__lcp = 0; window.__cls = 0;
  new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; })
    .observe({type: "largest-contentful-paint", buffered: true});
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; })
    .observe({type: "layout-shift", buffered: true});`;

const rows = [];
await withBrowser(resolve(ROOT, "_site"), async (browser) => {
  for (const page of PAGES) {
    for (const [label, size] of [["desktop", {width: 1280, height: 900}], ["mobile", {width: 390, height: 800, mobile: true}]]) {
      const p = await browser.open(page, {...size, init: OBSERVE});
      try {
        await p.waitFor("document.readyState === 'complete'", 30000);
        if (page.startsWith("concepts/")) await p.waitFor("window.lexiconLesson && window.lexiconLesson.current", 45000);
        await p.eval("new Promise(r => setTimeout(r, 1500))");
        const m = await p.eval("({lcp: window.__lcp, cls: window.__cls})");
        rows.push({page, label, lcp: m.lcp / 1000, cls: m.cls});
        console.log(`${page} ${label}: LCP ${(m.lcp / 1000).toFixed(2)} s, CLS ${m.cls.toFixed(3)}` +
          `${m.lcp > 2500 || m.cls > 0.1 ? "  (above target)" : ""}`);
      } catch (e) {
        console.log(`${page} ${label}: not measured (${e.message.split("\n")[0]})`);
      } finally {
        await p.close();
      }
    }
  }
});
const above = rows.filter((r) => r.lcp > 2.5 || r.cls > 0.1).length;
console.log(`${rows.length} measurements, ${above} above the LCP 2.5 s / CLS 0.1 targets (baseline only, not a gate)`);
