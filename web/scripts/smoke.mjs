// Opens every page of the built site in Chrome, at phone and desktop size, and
// fails on script errors, missing content, or sideways overflow. Runs before
// each deploy, so a broken build never replaces the published site.
//
// Set SMOKE_SCREENSHOTS to a folder to keep a picture of each page.
import {readFile} from "node:fs/promises";
import {chromium} from "playwright-core";
import {preview} from "vite";

const TREND = ".trend svg .line.main, .trend-pending"; // no line in the first two weeks
const PAGES = [
  {hash: "", expect: [".glance dd", ".lines tbody tr", ".board .heat.used", ".rotation li", TREND, ".staff tbody tr"]},
  {hash: "#/bullpens", expect: [".league-bullpens .heat.used", ".league-bullpens tbody th a"]},
  {hash: "#/season", expect: [".ranking tbody tr:nth-child(30)"], click: ".row-toggle", then: [TREND]},
  {hash: "#/pitchers", expect: [".pitchers tbody tr:nth-child(50)"], click: ".pitchers .pitcher-link", then: [".outings tbody tr", ".chart svg .line.main"]},
  {hash: "#/roles", expect: [".rules li"]},
];
const SIZES = [
  {name: "phone", viewport: {width: 375, height: 812}, isMobile: true, hasTouch: true, deviceScaleFactor: 2},
  {name: "desktop", viewport: {width: 1280, height: 900}},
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
  // Only the 14-day board is meant to scroll; every other table fits its card.
  const wide = await page.evaluate(() => [...document.querySelectorAll("table:not(.board)")]
    .map((table) => {
      const parent = getComputedStyle(table.parentElement);
      const room = table.parentElement.clientWidth - parseFloat(parent.paddingLeft) - parseFloat(parent.paddingRight);
      return [table.className, Math.round(table.getBoundingClientRect().width - room)];
    })
    .filter(([, extra]) => extra > 0));
  for (const [table, extra] of wide) problems.push(`${where}: table "${table}" is ${extra}px too wide`);
}

for (const {name, ...device} of SIZES) {
  for (const colorScheme of name === "phone" ? ["light", "dark"] : ["light"]) {
    const context = await browser.newContext({...device, colorScheme});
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
    for (const {hash, expect, click, then = []} of PAGES) {
      where = `${name} ${colorScheme} ${hash || "home"}`;
      try {
        await visit(page, where, `${origin}${hash}`, async () => {
          for (const selector of expect) await page.waitForSelector(selector, {timeout: 10_000, state: "attached"});
          const file = `${screenshots}/${name}-${colorScheme}-${hash.replace(/\W+/g, "") || "home"}`;
          if (screenshots) await page.screenshot({path: `${file}.png`, fullPage: true});
          if (!click) return;
          await page.locator(click).first().click();
          for (const selector of then) await page.waitForSelector(selector, {timeout: 10_000, state: "attached"});
          if (screenshots) await page.screenshot({path: `${file}-open.png`, fullPage: true});
        });
      } catch (error) {
        problems.push(`${where}: ${error.message.split("\n")[0]}`);
      }
    }
    await context.close();
  }
}

// A page whose data cannot load says so, and recovers when asked to try again.
const page = await browser.newPage();
await page.route("**/data/season.json*", (route) => route.abort());
await page.goto(`${origin}#/season`);
try {
  const retry = page.locator('[role="alert"] button');
  await retry.waitFor({timeout: 10_000});
  await page.unroute("**/data/season.json*");
  await retry.click();
  await page.waitForSelector(".ranking tbody tr", {timeout: 10_000});
} catch (error) {
  problems.push(`failed download: ${error.message.split("\n")[0]}`);
}

await browser.close();
await server.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Every page works on phone and desktop with ${meta.season} data from ${meta.generated_at}.`);
