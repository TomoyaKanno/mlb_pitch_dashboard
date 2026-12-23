// Opens every page of the built site in Chrome, at phone and desktop size, and
// fails on script errors, missing content, sideways overflow, or accessibility
// problems such as low contrast. Runs before each deploy, so a broken build
// never replaces the published site.
//
// Set SMOKE_SCREENSHOTS to a folder to keep a picture of each page.
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {chromium} from "playwright-core";
import {preview} from "vite";

const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const row = (table, number = 1) => `[data-table="${table}"] tbody tr:nth-child(${number})`;
const TREND = '[data-trend="ready"] svg path, [data-trend="pending"]'; // no line in the first two weeks
const PAGES = [
  {hash: "", expect: ["[data-board] h1", "[data-board] table", row("last-game"), TREND, row("staff")], click: "text=All teams", then: ["dialog[open] li:nth-child(5)"]},
  {hash: "#/bullpens", expect: ["[data-board] table tbody th a"], click: "text=Rested arms", then: ['button[aria-pressed="true"]:text("Rested arms")']},
  {hash: "#/season", expect: ["[data-board] svg a:nth-of-type(30)", row("ranking", 30)], click: `${row("ranking")} button`, then: [TREND]},
  {hash: "#/pitchers", expect: [row("pitchers", 50)], click: `${row("pitchers")} th a`, then: [row("outings"), "[data-board] [role=group]", "main svg path"]},
  {hash: "#/roles", expect: ["[data-board] dl", "main h3"]},
];
const REPLAY = [
  {hash: "?replay", expect: ['h2:text("Next game")', row("last-game"), TREND], click: "text=Back to the latest", then: ['h2:text("No more games")']},
  {hash: "?replay#/bullpens", expect: ["[data-board] table tbody th a"]},
];
const PHONE = {viewport: {width: 375, height: 812}, isMobile: true, hasTouch: true, deviceScaleFactor: 2};
const VISITORS = [
  {name: "phone-light", colorScheme: "light", ...PHONE},
  {name: "phone-dark", colorScheme: "dark", ...PHONE},
  {name: "desktop", colorScheme: "light", viewport: {width: 1280, height: 900}},
];

const screenshots = process.env.SMOKE_SCREENSHOTS;
const meta = JSON.parse(await readFile("dist/data/meta.json", "utf8"));
const server = await preview({preview: {port: 0}, logLevel: "error"});
const origin = server.resolvedUrls.local[0];
const browser = await chromium.launch({channel: "chrome"});
const problems = [];

async function visit(page, where, url, action) {
  await page.goto("about:blank"); // a new hash alone would not reload the page
  await page.goto(url);
  await action();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) problems.push(`${where}: page is ${overflow}px wider than the screen`);
  const wide = await page.evaluate(() => [...document.querySelectorAll("table")]
    .map((table) => {
      const parent = getComputedStyle(table.parentElement);
      const room = table.parentElement.clientWidth - parseFloat(parent.paddingLeft) - parseFloat(parent.paddingRight);
      return [table.dataset.table ?? table.caption?.textContent ?? "", Math.round(table.scrollWidth - room)];
    })
    .filter(([, extra]) => extra > 0));
  for (const [table, extra] of wide) problems.push(`${where}: table "${table}" is ${extra}px too wide`);
}

async function checkAccess(page, where) {
  await page.addScriptTag({path: AXE});
  const violations = await page.evaluate(() => window.axe.run().then((result) => result.violations.map(({id, nodes}) => (
    `${id}: ${nodes.slice(0, 3).map((node) => `${node.target.join(" ")} (${node.any[0]?.message ?? node.failureSummary})`).join("; ")}${nodes.length > 3 ? ` and ${nodes.length - 3} more` : ""}`
  ))));
  problems.push(...violations.map((violation) => `${where}: ${violation}`));
}

async function checkSite({name, colorScheme, ...device}) {
  const context = await browser.newContext({...device, colorScheme, reducedMotion: "reduce"});
  const page = await context.newPage();
  // Open the site at the moment its data was generated, whatever today is.
  await page.clock.setFixedTime(new Date(Date.parse(meta.generated_at) + 3_600_000));
  let where = "";
  page.on("pageerror", (error) => problems.push(`${where}: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      problems.push(`${where}: ${message.text().split("\n")[0]}`);
    }
  });
  page.on("response", (response) => {
    if (response.url().startsWith(origin) && !response.ok() && response.status() !== 304) {
      problems.push(`${where}: ${response.status()} for ${response.url()}`);
    }
  });
  for (const {hash, expect, click, then = []} of meta.replay_date ? [...PAGES, ...REPLAY] : PAGES) {
    where = `${name} ${hash || "home"}`;
    try {
      await visit(page, where, `${origin}${hash}`, async () => {
        for (const selector of expect) await page.waitForSelector(selector, {timeout: 10_000, state: "attached"});
        const file = `${screenshots}/${name}-${hash.replace(/\W+/g, "") || "home"}`;
        if (screenshots) await page.screenshot({path: `${file}.png`, fullPage: true});
        await checkAccess(page, where);
        if (!click) return;
        await page.locator(click).first().click();
        for (const selector of then) await page.waitForSelector(selector, {timeout: 10_000, state: "attached"});
        await checkAccess(page, `${where}, opened`);
        if (screenshots) await page.screenshot({path: `${file}-open.png`, fullPage: true});
      });
    } catch (error) {
      problems.push(`${where}: ${error.message.split("\n")[0]}`);
    }
  }
  await context.close();
}
await Promise.all(VISITORS.map(checkSite));

// A page whose data cannot load says so, and recovers when asked to try again.
const page = await browser.newPage();
await page.route("**/data/season.json*", (route) => route.abort());
await page.goto(`${origin}#/season`);
try {
  const retry = page.locator('[role="alert"] button');
  await retry.waitFor({timeout: 10_000});
  await page.unroute("**/data/season.json*");
  await retry.click();
  await page.waitForSelector(row("ranking"), {timeout: 10_000});
} catch (error) {
  problems.push(`failed download: ${error.message.split("\n")[0]}`);
}

// A replay link kept past Opening Day, when the replay is gone, opens the latest page.
await page.route("**/data/replay/**", (route) => route.fulfill({status: 404}));
await page.goto(`${origin}?replay#/season`);
try {
  await page.waitForURL(`${origin}#/season`, {timeout: 10_000});
  await page.waitForSelector(row("ranking"), {timeout: 10_000});
} catch (error) {
  problems.push(`old replay link: ${error.message.split("\n")[0]}`);
}

await browser.close();
await server.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Every page works on phone and desktop with ${meta.season} data from ${meta.generated_at}.`);
