import { chromium } from "@playwright/test";
import lighthouse from "lighthouse";
import net from "node:net";

const TARGETS = [
  { name: "Home (/)", url: "http://localhost:3000/" },
  { name: "SSR Animal (/animal/sao-la)", url: "http://localhost:3000/animal/sao-la" },
];

const THRESHOLDS = {
  performance: 90,
  accessibility: 95,
  "best-practices": 95,
  seo: 95,
};

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 9222;
      server.close(() => resolve(port));
    });
  });
}

async function runAudit(url, formFactor, port) {
  const isDesktop = formFactor === "desktop";
  const config = {
    extends: "lighthouse:default",
    settings: {
      onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      formFactor,
      screenEmulation: isDesktop
        ? {
            mobile: false,
            width: 1440,
            height: 900,
            deviceScaleFactor: 1,
            disabled: false,
          }
        : {
            mobile: true,
            width: 390,
            height: 844,
            deviceScaleFactor: 2,
            disabled: false,
          },
      throttlingMethod: "simulate",
      throttling: isDesktop
        ? {
            rttMs: 40,
            throughputKbps: 10240,
            cpuSlowdownMultiplier: 1,
            requestLatencyMs: 0,
            downloadThroughputKbps: 0,
            uploadThroughputKbps: 0,
          }
        : {
            rttMs: 150,
            throughputKbps: 1638.4,
            cpuSlowdownMultiplier: 4,
            requestLatencyMs: 0,
            downloadThroughputKbps: 0,
            uploadThroughputKbps: 0,
          },
    },
  };

  const result = await lighthouse(
    url,
    {
      port,
      output: "json",
      logLevel: "error",
    },
    config
  );

  if (!result || !result.lhr) {
    throw new Error(`Lighthouse returned empty LHR for ${url} (${formFactor})`);
  }

  return result.lhr;
}

async function main() {
  const port = await getFreePort();
  const browser = await chromium.launch({
    headless: true,
    args: [`--remote-debugging-port=${port}`, "--no-sandbox", "--disable-dev-shm-usage"],
  });

  let hasFailures = false;

  try {
    for (const target of TARGETS) {
      for (const formFactor of ["desktop", "mobile"]) {
        const lhr = await runAudit(target.url, formFactor, port);
        const scores = {};
        for (const [cat, minScore] of Object.entries(THRESHOLDS)) {
          const raw = lhr.categories[cat]?.score ?? 0;
          const pct = Math.round(raw * 100);
          scores[cat] = pct;
          if (pct < minScore) {
            hasFailures = true;
          }
        }

        const cls = lhr.audits["cumulative-layout-shift"]?.numericValue ?? 0;
        const lcp = Math.round(lhr.audits["largest-contentful-paint"]?.numericValue ?? 0);
        console.log(
          `[Lighthouse ${formFactor.toUpperCase()}] ${target.name} => Perf: ${scores.performance}, A11y: ${scores.accessibility}, BP: ${scores["best-practices"]}, SEO: ${scores.seo}, CLS: ${cls.toFixed(4)}, LCP: ${lcp}ms`
        );

        if (cls >= 0.05) {
          hasFailures = true;
          console.error(`  FAIL: CLS ${cls.toFixed(4)} >= 0.05`);
        }

        // Log failing / warning audits across scored categories
        for (const cat of Object.keys(THRESHOLDS)) {
          const refs = lhr.categories[cat]?.auditRefs ?? [];
          for (const ref of refs) {
            const audit = lhr.audits[ref.id];
            if (audit && audit.score !== null && audit.score < 0.9 && ref.weight > 0) {
              console.log(
                `  [${cat}] ${ref.id} (score=${audit.score}, weight=${ref.weight}): ${audit.title} ${audit.displayValue ?? ""}`
              );
              const items = audit.details?.items;
              if (Array.isArray(items) && items.length > 0) {
                console.log("    details:", JSON.stringify(items.slice(0, 5)));
              }
            }
          }
        }
        if (scores.performance < THRESHOLDS.performance) {
          for (const diagId of ["long-tasks", "bootup-time", "total-byte-weight"]) {
            const diag = lhr.audits[diagId];
            if (diag?.details?.items?.length) {
              console.log(
                `  [perf-diag:${diagId}] ${diag.displayValue ?? ""}:`,
                JSON.stringify(diag.details.items.slice(0, 5))
              );
            }
          }
        }
      }
    }
  } finally {
    await browser.close();
  }

  if (hasFailures) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
