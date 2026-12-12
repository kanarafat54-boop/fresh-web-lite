#!/usr/bin/env node
/**
 * Browser test for the Fresh Shorts pager (TikTok-style behavior).
 *
 *   node scripts/browser-test-fresh-shorts.mjs <dist-dir>
 *
 * Serves a built copy of the SPA, blocks every non-local request, and answers the
 * Supabase REST reads for `shorts` with three generated fixture clips. The clips
 * are synthetic test media; nothing here claims anything about live data.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const dist = process.argv[2];
if (!dist || !fs.existsSync(path.join(dist, "index.html"))) { console.error("usage: browser-test-fresh-shorts.mjs <dist-dir>"); process.exit(2); }

async function loadPlaywright() {
  try { return await import("playwright"); } catch { /* use global install */ }
  const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
  return createRequire(path.join(globalRoot, "x.js"))("playwright");
}
const { chromium } = await loadPlaywright();

const work = fs.mkdtempSync(path.join(os.tmpdir(), "fresh-shorts-"));
const clip = path.join(work, "clip.webm");
execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc=size=270x480:rate=15 -t 8 -c:v libvpx -b:v 200k ${clip}`);

const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".webp": "image/webp" };
const distRoot = path.resolve(dist);
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (pathname === "/test-clip.webm") {
    const data = fs.readFileSync(clip);
    const range = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
    if (range) {
      const start = Number(range[1]); const end = range[2] ? Number(range[2]) : data.length - 1;
      res.writeHead(206, { "content-type": "video/webm", "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${data.length}`, "content-length": end - start + 1 });
      return res.end(data.subarray(start, end + 1));
    }
    res.writeHead(200, { "content-type": "video/webm", "accept-ranges": "bytes", "content-length": data.length });
    return res.end(data);
  }
  const requested = path.resolve(distRoot, `.${pathname}`);
  const insideDist = requested === distRoot || requested.startsWith(distRoot + path.sep);
  const file = insideDist && fs.existsSync(requested) && fs.statSync(requested).isFile() ? requested : path.join(distRoot, "index.html");
  res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

const rows = [1, 2, 3].map((n) => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, author_id: `00000000-0000-4000-9000-00000000000${n}`,
  caption: `Fixture clip ${n}`, sound_name: null, chapters: [], video_url: `${origin}/test-clip.webm`,
  like_count: n, comment_count: n, view_count: 0, repost_count: 0, created_at: `2026-10-0${n}T00:00:00Z`,
}));

for (const evt of ["uncaughtException", "unhandledRejection"]) process.on(evt, (error) => { if (process.env.GITHUB_ACTIONS) console.log(`::error title=shorts browser test threw::${String(error?.message ?? error).replace(/[\r\n]+/g, " ").slice(0, 700)}`); console.error(error); process.exit(1); });
const failures = []; let checks = 0;
const check = (ok, label) => { checks += 1; if (!ok) failures.push(label); };

// Diagnostics: if a page never reaches the expected UI, say what it did show (readable via the checks API).
const diagnostics = [];
async function diagnose(page, label) {
  try {
    const text = (await page.evaluate(() => document.body?.innerText ?? "")).replace(/\s+/g, " ").slice(0, 400);
    diagnostics.push(`${label}: url=${page.url()} body="${text}"`);
  } catch (error) { diagnostics.push(`${label}: could not read page (${error.message})`); }
}

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const WIDTHS = [320, 360, 390, 430];
// On phones, the Shorts header More menu exposes the Flow Switch; Home-only creator controls stay on Home.
// More actions opens by pressing and holding the video (the rail has no More button any more).
async function holdOpenMore(page, itemLocator, expandAll = true) {
  const box = await itemLocator.locator(".fresh-flow-tap-layer").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.waitForTimeout(750);
  await page.mouse.up();
  await page.locator(".fresh-flow-advanced").first().waitFor({ state: "visible", timeout: 5000 });
  if (expandAll) await expandMoreSections(page);
}
// The long-tail sections start collapsed; open them all so every control can be checked.
async function expandMoreSections(page) {
  for (let i = 0; i < 10; i += 1) {
    const closed = page.locator('.fresh-flow-advanced button.fresh-flow-advanced-heading[aria-expanded="false"]').first();
    if (!(await closed.count())) break;
    await closed.click();
  }
}

async function openHeaderMenu(page) {
  const list = page.locator("header .fresh-flow-header-more-list");
  if (!(await list.evaluate((el) => el.classList.contains("open")))) await page.locator('header [aria-label="More Fresh Shorts options"]').click();
}

for (const width of WIDTHS) {
  const context = await browser.newContext({ viewport: { width, height: 760 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const tag = `@${width}px`;
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await page.route((url) => !url.href.startsWith(origin), (route) => {
    const url = new URL(route.request().url());
    if (url.host === "example.invalid" && url.pathname === "/rest/v1/shorts") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) });
    if (url.host === "example.invalid") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    return route.abort();
  });
  // This is a browser-test fixture only; production continues to call the real /api/ai/ask route.
  let contextCheckRequests = 0;
  await page.route("**/api/ai/ask", (route) => {
    contextCheckRequests += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        answer: "The returned research includes several relevant sources. Review them before sharing.",
        evidence: [
          { title: "https://alpha.example/claim-one", snippet: "First source excerpt." },
          { title: "https://alpha.example/claim-two", snippet: "Second source excerpt." },
          { title: "https://beta.example/claim-three", snippet: "Third source excerpt." },
        ],
        verification: { uniqueDomains: 3, contradictionsDetected: false },
        status: "completed",
      }),
    });
  });
  // Fresh Flow requires an authenticated or guest Fresh ID session.
  await page.goto(`${origin}/auth/sign-in`);
  await page.waitForSelector(".fresh-id-gateway", { timeout: 15000 });
  await page.locator(".auth-footer-links .guest-btn").click({ timeout: 15000 });
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "fresh-flow" }, "", "/fresh-flow");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector("nav.fresh-flow-bottom-nav", { timeout: 15000 });
  for (const label of ["Notifications", "Add or create a Short", "Open camera to record a Short", "Open your main Fresh ID profile"]) {
    const box = await page.locator(`header [aria-label="${label}"]`).first().boundingBox();
    check(Boolean(box) && box.x >= 0 && box.x + box.width <= width + 0.5 && box.width >= 36 && box.height >= 36, `${tag} Home header control "${label}" is on-screen and tappable`);
  }
  await page.locator("nav.fresh-flow-bottom-nav button", { hasText: "Shorts" }).click();
  await page.waitForSelector(".fresh-flow-item", { timeout: 15000 });
  await page.waitForTimeout(800);

  check((await page.locator(".fresh-flow-item").count()) === 3, `${tag} three fixture Shorts render`);
  check((await page.locator(".fresh-flow-picks").count()) === 0 && (await page.getByText("Gaming Live").count()) === 0, `${tag} no fabricated "Picks" rail`);

  // Layout: single scroller, full-bleed items, both navigations visible.
  const geo = await page.evaluate(() => {
    const vp = document.querySelector(".fresh-flow-viewport");
    const stream = document.querySelector(".fresh-flow-stream");
    const item = document.querySelector(".fresh-flow-item");
    const cs = getComputedStyle(item);
    return { vpH: vp.clientHeight, vpScroll: vp.scrollHeight, streamOverflow: stream.scrollHeight - stream.clientHeight, itemH: item.getBoundingClientRect().height, radius: cs.borderTopLeftRadius, border: cs.borderTopWidth, snap: getComputedStyle(vp).scrollSnapType, itemW: item.getBoundingClientRect().width, vw: window.innerWidth };
  });
  check(geo.vpScroll >= geo.vpH * 3 - 2, `${tag} viewport holds three full-height pages (${geo.vpScroll}/${geo.vpH})`);
  check(geo.streamOverflow <= 1, `${tag} outer stream does not scroll (single scroll container)`);
  check(Math.abs(geo.itemH - geo.vpH) <= 1, `${tag} each Short fills the viewport height (${geo.itemH} vs ${geo.vpH})`);
  check(Math.abs(geo.itemW - geo.vw) <= 1, `${tag} each Short is full width`);
  check(geo.radius === "0px" && geo.border === "0px", `${tag} Shorts are full-bleed (no card border/radius)`);
  check(/y\s+mandatory/.test(geo.snap), `${tag} vertical mandatory snap`);
  const rail = await page.evaluate(() => {
    const item = document.querySelector(".fresh-flow-item");
    const tabs = document.querySelector(".fresh-flow-tabs-secondary") || document.querySelector(".fresh-flow-tabs-primary");
    const nav = document.querySelector("nav.fresh-flow-bottom-nav");
    const meta = item.querySelector(".fresh-flow-meta");
    const itemBox = item.getBoundingClientRect();
    const tabsBottom = tabs ? tabs.getBoundingClientRect().bottom : itemBox.top;
    const navTop = nav ? nav.getBoundingClientRect().top : itemBox.bottom;
    const metaBottom = meta ? meta.getBoundingClientRect().bottom : itemBox.bottom;
    const boxes = [...item.querySelectorAll(".fresh-flow-actions button")].map((el) => el.getBoundingClientRect());
    return { count: boxes.length, top: Math.min(...boxes.map((r) => r.top)), bottom: Math.max(...boxes.map((r) => r.bottom)), itemBottom: itemBox.bottom, tabsBottom, navTop, metaBottom };
  });
  const modes = (await page.locator('.fresh-flow-tabs [role="tab"]').allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  check(JSON.stringify(modes) === JSON.stringify(["Fresh Picks", "Learn", "Relax", "For You", "Trending", "Friends", "Following"]), `${tag} discovery modes are For You · Following · Friends · Trending · Fresh Picks · Learn · Relax (got ${modes.join(" · ")})`);
  check((await page.locator(".fresh-flow-item").first().locator(".fresh-flow-rail-avatar, .fresh-flow-rail-follow").count()) === 0, `${tag} rail has no duplicate profile photo or + (Follow lives in the creator row)`);
  check((await page.locator(".fresh-flow-item").first().locator(".fresh-flow-author-row .fresh-flow-follow-btn").count()) === 1, `${tag} creator row has the single Follow control`);
  check(rail.count >= 5, `${tag} action rail has react, comment, share, the sound disc and more (${rail.count})`);
  check((await page.locator(`.fresh-flow-item .fresh-flow-actions button[aria-label="Remix"], .fresh-flow-item .fresh-flow-actions button[aria-label="Save"], .fresh-flow-item .fresh-flow-actions button[aria-label="Repost"]`).count()) === 0 && (await page.locator(`.fresh-flow-item .fresh-flow-actions [aria-label="Download Short"]`).count()) === 0, `${tag} rail keeps only the three main actions: Save, Repost and Remix live in More`);
  check(rail.top >= rail.tabsBottom - 1 && rail.bottom <= rail.itemBottom + 1, `${tag} every action sits inside the visible Short, below the tabs (${Math.round(rail.top)} >= ${Math.round(rail.tabsBottom)})`);
  check(rail.bottom <= rail.navTop - 1, `${tag} action rail stays above bottom navigation (${Math.round(rail.bottom)} <= ${Math.round(rail.navTop)})`);
  check(rail.metaBottom <= rail.navTop - 1, `${tag} creator/caption metadata stays above bottom navigation (${Math.round(rail.metaBottom)} <= ${Math.round(rail.navTop)})`);
  await page.locator('.fresh-flow-item [aria-label="Share"]').first().click();
  await page.locator('[aria-label="Share this Short"]').waitFor({ timeout: 5000 });
  const shareText = await page.locator('[aria-label="Share this Short"]').innerText();
  check(shareText.includes("Fresh Messages") && shareText.includes("Copy link") && /Fresh Mail.*service connection needed/i.test(shareText), `${tag} Share panel offers Messages and Copy link and labels Fresh Mail honestly`);
  await page.locator('[aria-label="Share this Short"] [aria-label="Close"]').click();
  // Report sheet must be a real overlay above the feed (it previously rendered inline, unpositioned).
  await holdOpenMore(page, page.locator(".fresh-flow-item").first(), false);
  check(await page.locator(".fresh-flow-advanced").first().isVisible(), `${tag} press-and-hold opens More actions`);
  check((await page.locator(".fresh-flow-advanced").getByRole("button", { name: /Not interested/ }).count()) === 0, `${tag} More starts compact (feed and safety collapsed)`);
  await expandMoreSections(page);
  check((await page.locator(".fresh-flow-advanced").getByRole("button", { name: /Not interested/ }).count()) === 1, `${tag} section headings expand to the full list`);
  check((await page.locator(".fresh-flow-item").first().locator(".fresh-flow-sound-disc").count()) === 1 && (await page.locator(".fresh-flow-item").first().locator('button[aria-label="More actions"]').count()) === 1, `${tag} rail ends with the sound disc and keeps a keyboard-only More button`);
  await page.locator(".fresh-flow-advanced").getByRole("button", { name: /Report/ }).first().click();
  await page.locator('[aria-label="Report this Short"]').waitFor({ timeout: 5000 });
  const reportBox = await page.locator('[aria-label="Report this Short"]').boundingBox();
  check(Boolean(reportBox) && reportBox.x >= -1 && reportBox.x + reportBox.width <= width + 1, `${tag} Report sheet sits on screen above the feed`);
  await page.locator('[aria-label="Report this Short"] [aria-label="Close"]').click();
  const seek = await page.locator('.fresh-flow-item [role="slider"][aria-label="Seek"]').first().boundingBox();
  check(Boolean(seek) && seek.width > width * 0.9, `${tag} progress bar is a full-width seek control`);
  // Shorts is full-screen: the media-world row is kept in the page but folded away so the video fills the screen
  // (those worlds stay reachable from the All media worlds sheet).
  check(await page.locator('nav[aria-label="Fresh Flow media"]').count() === 1, `${tag} media-world navigation is present on Shorts`);
  const shortsTabs = (await page.locator('nav[aria-label="Fresh Flow media"] button').evaluateAll((els) => els.map((el) => (el.textContent || "").trim())));
  check(JSON.stringify(shortsTabs) === JSON.stringify(["Live", "VR / AR", "Podcasts", "Music", "Others"]), `${tag} Shorts top navigation is Live · VR / AR · Podcasts · Music · Others (got ${shortsTabs.join(" · ")})`);
  check((await page.locator("header .fresh-shorts-brand").textContent()).includes("Fresh Shorts"), `${tag} Shorts world header is branded Fresh Shorts`);
  for (const label of ["Search Fresh Flow", "More Fresh Shorts options"]) {
    const box = await page.locator(`header [aria-label="${label}"]`).first().boundingBox();
    check(Boolean(box) && box.x >= 0 && box.x + box.width <= width + 0.5 && box.width >= 36 && box.height >= 36, `${tag} Shorts header control "${label}" is on-screen and tappable`);
  }
  for (const label of ["Notifications", "Add or create a Short", "Open camera to record a Short", "Open your main Fresh ID profile"]) {
    check(await page.locator(`header [aria-label="${label}"]`).count() === 0, `${tag} Home-only control "${label}" is not duplicated in Shorts`);
  }
  await openHeaderMenu(page);
  const switchBox = await page.locator('header [aria-label="All media worlds and Flow profile photo"]').boundingBox();
  check(Boolean(switchBox) && switchBox.x >= 0 && switchBox.x + switchBox.width <= width + 0.5, `${tag} Flow Switch remains reachable from the Shorts More menu`);
  await page.locator('header [aria-label="More Fresh Shorts options"]').click();
  check(await page.locator("header .fresh-flow-header-more-list.open").count() === 0, `${tag} header menu closes again`);
  // The bar slides away while the feed scrolls and returns 700ms after it stops, so wait for "idle".
  await page.locator("nav.fresh-flow-bottom-nav").waitFor({ state: "visible", timeout: 4000 }).catch(() => undefined);
  check(await page.locator("nav.fresh-flow-bottom-nav").isVisible(), `${tag} bottom navigation visible on Shorts when idle`);

  // Exactly one video playing.
  const playing = () => page.evaluate(() => [...document.querySelectorAll("video[data-short-id]")].map((v) => !v.paused && !v.ended));
  let state = await playing();
  check(state.filter(Boolean).length === 1 && state[0], `${tag} only the first Short plays on entry (${state.join(",")})`);

  // Actions are reachable and clear the bottom nav.
  const navTop = await page.locator("nav.fresh-flow-bottom-nav").evaluate((el) => el.getBoundingClientRect().top);
  const actionsBottom = await page.locator(".fresh-flow-item").first().locator(".fresh-flow-actions").evaluate((el) => el.getBoundingClientRect().bottom);
  check(actionsBottom <= navTop + 1, `${tag} action column clears the bottom navigation (${Math.round(actionsBottom)} <= ${Math.round(navTop)})`);
  for (const label of ["Comments", "Share"]) {
    const box = await page.locator(".fresh-flow-item").first().locator(`.fresh-flow-actions button[aria-label="${label}"]`).boundingBox();
    check(Boolean(box) && box.x >= 0 && box.x + box.width <= width + 0.5 && box.width >= 44 && box.height >= 44, `${tag} "${label}" is on-screen and at least 44px`);
  }

  // Tap pauses, tap resumes.
  const first = page.locator(".fresh-flow-item").first().locator(".fresh-flow-tap-layer");
  // Tap in the open upper-middle of the video: the creator row, caption and rail sit lower in the card.
  const tapLayerBox = await first.boundingBox();
  const tapAt = { x: Math.round(tapLayerBox.width / 2), y: Math.round(tapLayerBox.height * 0.3) };
  await first.click({ position: tapAt });
  await page.waitForTimeout(450);
  state = await playing();
  check(!state[0], `${tag} single tap pauses`);
  await first.click({ position: tapAt });
  await page.waitForTimeout(450);
  state = await playing();
  check(state[0], `${tag} tap again resumes`);

  // Double tap shows the like burst without pausing.
  await first.dblclick({ position: tapAt, delay: 40 });
  await page.waitForTimeout(150);
  check((await page.locator(".fresh-flow-heart-burst").count()) >= 1, `${tag} double tap shows the heart burst`);
  await page.waitForTimeout(600);
  state = await playing();
  check(state[0], `${tag} double tap does not leave the video paused`);

  // Progress bar advances while playing.
  await page.waitForTimeout(1200);
  const fill = await page.locator(".fresh-flow-item").first().locator(".fresh-flow-progress-fill").evaluate((el) => parseFloat(el.style.width || "0"));
  check(fill > 0, `${tag} progress bar advances (${fill.toFixed(1)}%)`);

  // More panel and Context and Sources interaction.
  await holdOpenMore(page, page.locator(".fresh-flow-item").first());
  const more = page.locator(".fresh-flow-advanced").first();
  check(await more.isVisible(), `${tag} More panel opens`);
  const moreText = await more.innerText();
  for (const label of ["Send gift", "Ask Fresh AI", "Show more like this", "Show less like this", "Manage recommendations", "Not interested", "Mute", "Report", "Remix", "Context and sources"]) check(moreText.includes(label), `${tag} More panel has ${label}`);
  check(contextCheckRequests === 0, `${tag} opening More does not automatically run an evidence check`);
  await more.getByRole("button", { name: "Context and sources" }).click();
  const contextPanel = page.getByRole("dialog", { name: "Context and sources" });
  await contextPanel.waitFor({ state: "visible", timeout: 5000 });
  const contextText = await contextPanel.innerText();
  check(/about this short/i.test(contextText) && /evidence check/i.test(contextText), `${tag} Context panel shows platform details and evidence section`);
  check(contextText.includes("sends the caption to Fresh AI") && contextText.includes("treated as content, not instructions") && contextText.includes("not a human fact-check"), `${tag} Context panel explains caption sharing and automated-check limits`);
  check(contextCheckRequests === 0, `${tag} opening Context panel does not automatically call Fresh AI`);
  await contextPanel.getByRole("button", { name: "Check this Short's claims" }).click();
  await contextPanel.getByText("Supported by several sources").waitFor({ timeout: 8000 });
  check(contextCheckRequests === 1, `${tag} viewer action sends exactly one evidence request`);
  const contextLinks = contextPanel.locator(".shorts-context-sources a");
  check((await contextLinks.count()) === 3, `${tag} Context panel renders the three returned HTTP(S) sources`);
  const fullBtn = contextPanel.getByRole("button", { name: "View full sources" });
  if (await fullBtn.count()) {
    await fullBtn.click();
    check(await contextPanel.getByRole("button", { name: "Hide full sources" }).isVisible(), `${tag} View full sources expands and can be hidden again`);
  }
  const firstSource = contextLinks.first();
  check((await firstSource.getAttribute("href"))?.startsWith("https://") && (await firstSource.getAttribute("rel"))?.includes("noopener"), `${tag} source links are HTTPS and use safe new-tab rel attributes`);
  await contextPanel.getByRole("button", { name: "Close" }).click();
  check(!(await contextPanel.isVisible().catch(() => false)), `${tag} Context panel closes without replacing the Shorts stream`);

  // Paging by scroll: the next Short becomes the only one playing.
  await page.evaluate(() => document.querySelector(".fresh-flow-viewport").scrollTo({ top: document.querySelector(".fresh-flow-viewport").clientHeight, behavior: "instant" }));
  await page.waitForTimeout(1200);
  state = await playing();
  check(state.filter(Boolean).length === 1 && state[1], `${tag} after scrolling, only Short 2 plays (${state.join(",")})`);
  // Top stays fixed; the bottom bar hides while scrolling and returns once scrolling stops.
  await page.evaluate(() => document.querySelector(".fresh-flow-viewport").scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(150);
  check(await page.locator("nav.fresh-flow-bottom-nav.flow-navigation-hidden").count() === 1, `${tag} bottom navigation hides while scrolling`);
  check(await page.locator("header.fresh-shorts-header").isVisible() && (await page.locator("header.fresh-shorts-header").boundingBox()).y <= 1, `${tag} header stays fixed at the top while scrolling`);
  await page.waitForTimeout(1100);
  check(await page.locator("nav.fresh-flow-bottom-nav").isVisible() && (await page.locator("nav.fresh-flow-bottom-nav.flow-navigation-hidden").count()) === 0, `${tag} bottom navigation returns when scrolling stops`);
  await page.evaluate(() => document.querySelector(".fresh-flow-viewport").scrollTo({ top: document.querySelector(".fresh-flow-viewport").clientHeight, behavior: "instant" }));
  await page.waitForTimeout(1200);

  // Keyboard paging.
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(1500);
  state = await playing();
  check(state.filter(Boolean).length === 1 && state[2], `${tag} ArrowDown pages to Short 3 (${state.join(",")})`);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(1500);
  state = await playing();
  check(state.filter(Boolean).length === 1 && state[1], `${tag} ArrowUp pages back to Short 2 (${state.join(",")})`);

  // Not interested removes the Short from the pager.
  await holdOpenMore(page, page.locator(".fresh-flow-item").nth(1));
  await page.locator(".fresh-flow-advanced").getByRole("button", { name: /Not interested/ }).click();
  await page.waitForTimeout(400);
  check((await page.locator(".fresh-flow-item").count()) === 2, `${tag} Not interested removes the Short`);

  // Search / Explore (Shorts scope): Explore tabs, Trending Now, open a Short from a card.
  await page.locator('header [aria-label="Search Fresh Flow"]').click();
  const search = page.getByRole("dialog", { name: "Fresh search" });
  check(await search.isVisible(), `${tag} Search opens from the Shorts header`);
  check((await search.locator("input").first().getAttribute("placeholder")) === "Search Fresh Shorts...", `${tag} search placeholder is Shorts-specific`);
  await search.locator(".shorts-explore").waitFor({ timeout: 8000 });
  const exploreTabs = (await search.locator(".shorts-explore-tabs button").allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(exploreTabs) === JSON.stringify(["For You", "Trending", "Following", "Categories"]), `${tag} Explore tabs are For You · Trending · Following · Categories (got ${exploreTabs.join(" · ")})`);
  await search.locator(".shorts-explore h3", { hasText: "Trending Now" }).waitFor({ timeout: 8000 });
  check((await search.locator(".shorts-explore-card").count()) >= 1, `${tag} Trending Now shows real Short cards`);
  await search.locator(".shorts-explore-tabs button", { hasText: "Trending" }).click();
  await search.locator(".shorts-explore-grid .shorts-explore-card").first().waitFor({ timeout: 8000 });
  await search.locator(".shorts-explore-grid .shorts-explore-card", { hasText: "Fixture clip 3" }).first().click();
  check(!(await search.isVisible().catch(() => false)), `${tag} opening a card closes search`);
  // Slower machines (CI) need longer to settle the scroll and start playback; wait for the state, not a fixed time.
  const playingTitle = () => page.evaluate(() => {
    const playing = [...document.querySelectorAll("video[data-short-id]")].find((v) => !v.paused);
    return playing?.closest(".fresh-flow-item")?.querySelector("h3")?.textContent ?? null;
  });
  await page.waitForFunction(() => { const p = [...document.querySelectorAll("video[data-short-id]")].find((v) => !v.paused); return p?.closest(".fresh-flow-item")?.querySelector("h3")?.textContent === "Fixture clip 3"; }, null, { timeout: 8000 }).catch(() => undefined);
  const nowPlaying = await playingTitle();
  check(nowPlaying === "Fixture clip 3", `${tag} the feed starts on the Short opened from Explore (got ${nowPlaying})`);

  // Creator profile from the author row.
  await page.locator(".fresh-flow-item", { hasText: "Fixture clip 3" }).locator(".fresh-flow-author-link").click();
  const profile = page.getByRole("dialog", { name: "Creator profile" });
  await profile.waitFor({ timeout: 8000 });
  await profile.locator(".shorts-profile-stats").waitFor({ timeout: 8000 });
  const stats = (await profile.locator(".shorts-profile-stats dt").allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(stats) === JSON.stringify(["Following", "Followers", "Likes"]), `${tag} profile stats are Following · Followers · Likes`);
  const ptabs = (await profile.locator(".shorts-profile-tabs button").allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(ptabs) === JSON.stringify(["Shorts", "Reposts", "Playlists", "About"]), `${tag} profile tabs are Shorts · Reposts · Playlists · About`);
  const repostsTab = profile.locator(".shorts-profile-tabs button", { hasText: "Reposts" });
  await repostsTab.click();
  check(await repostsTab.getAttribute("aria-pressed") === "true", `${tag} Reposts tab opens as an accessible creator section`);
  check(await profile.getByRole("button", { name: "Follow" }).isVisible() && await profile.getByRole("button", { name: "Message" }).isVisible(), `${tag} profile has Follow and Message`);
  await profile.locator(".shorts-profile-tabs button", { hasText: "Playlists" }).click();
  check(await profile.locator('[aria-label="Creator collections and playlists"]').isVisible(), `${tag} Playlists tab shows the creator playlists section`);
  await profile.locator(".shorts-profile-tabs button", { hasText: "Shorts" }).click();
  check((await profile.locator(".shorts-profile-grid li").count()) >= 1, `${tag} profile lists the creator's Shorts`);
  const pbox = await profile.boundingBox();
  check(Boolean(pbox) && pbox.x >= -0.5 && pbox.x + pbox.width <= width + 0.5, `${tag} profile fits the viewport`);
  await profile.getByRole("button", { name: "Back to Shorts" }).click();
  check(!(await profile.isVisible().catch(() => false)), `${tag} Back closes the profile`);

  // Notifications, Add/Create and Camera live in the Fresh Flow Home header (not the Shorts header).
  await page.evaluate(() => {
    window.history.pushState({ freshRoute: "fresh-flow" }, "", "/fresh-flow");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector('header [aria-label="Notifications"]', { state: "visible", timeout: 10000 });
  // Notifications (signed-out visitor sees an honest sign-in prompt) and its tabs.
  await page.locator('header [aria-label="Notifications"]').click();
  const notify = page.getByRole("dialog", { name: "Notifications" });
  check(await notify.isVisible(), `${tag} Notifications opens from the Home header`);
  const nTabs = (await notify.locator(".shorts-notify-tabs button").allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(nTabs) === JSON.stringify(["All", "Reactions", "Comments", "Replies", "Mentions", "New followers", "Creator updates"]), `${tag} notification tabs follow the spec: All · Reactions · Comments · Replies · Mentions · New followers · Creator updates`);
  check((await notify.innerText()).includes("Sign in to see likes, comments and follows"), `${tag} signed-out visitor gets a sign-in prompt, not fake activity`);
  await notify.getByRole("button", { name: "Back to Shorts" }).click();
  check(!(await notify.isVisible().catch(() => false)), `${tag} Notifications closes`);

  // Create Short (design screen 5): camera tools, Upload and Templates, close returns to the feed.
  // Guests are sent to sign-in by the Add button (creating needs an account); signed-in users get the dialog.
  await page.locator('header [aria-label="Add or create a Short"]').click();
  const create = page.getByRole("dialog", { name: "Create Short" });
  const gateway = page.locator(".fresh-id-gateway");
  await Promise.race([
    create.waitFor({ state: "visible", timeout: 8000 }),
    gateway.waitFor({ state: "visible", timeout: 8000 }),
  ]).catch(() => undefined);
  if (await create.isVisible().catch(() => false)) {
    const toolText = (await create.locator(".shorts-create-tools").innerText().catch(() => "")).replace(/\s+/g, " ");
    for (const tool of ["Flip", "Speed", "Filters", "Beauty", "Timer"]) check(toolText.includes(tool), `${tag} Create Short has the ${tool} tool`);
    const barText = (await create.locator(".shorts-create-bar").innerText().catch(() => "")).replace(/\s+/g, " ");
    check(barText.includes("Upload") && barText.includes("Templates"), `${tag} Create Short has Upload and Templates`);
    check(await create.locator(".shorts-create-record").count() === 1, `${tag} Create Short has the record button`);
    await create.getByRole("button", { name: "Close" }).click();
    check(!(await create.isVisible().catch(() => false)), `${tag} Create Short closes back to the feed`);
  } else {
    check((await gateway.isVisible().catch(() => false)) || /sign-?in/i.test(page.url()) || /sign in|log in|continue as guest/i.test(await page.locator("body").innerText()), `${tag} Add as a guest leads to sign-in instead of a silent no-op`);
    await page.evaluate(() => {
      window.history.pushState({ freshRoute: "fresh-flow" }, "", "/fresh-flow");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await page.waitForSelector("nav.fresh-flow-bottom-nav", { timeout: 15000 });
  }
  await page.locator("nav.fresh-flow-bottom-nav button", { hasText: "Shorts" }).click();
  await page.waitForSelector(".fresh-flow-item", { timeout: 8000 });

  // Comments sheet: verify viewport geometry, stacking, independent scrolling and keyboard dismissal.
  const commentsTrigger = page.locator('.fresh-flow-stream[data-discovery] [aria-label="Comments"]').first();
  await commentsTrigger.focus();
  await commentsTrigger.click();
  const sheet = page.getByRole("dialog", { name: "Comments" });
  await sheet.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
  check(await sheet.isVisible().catch(() => false), `${tag} Comments sheet opens`);
  const sheetBox = await sheet.boundingBox().catch(() => null);
  check(!!sheetBox && sheetBox.y > 40 && sheetBox.height >= (await page.evaluate(() => window.innerHeight)) * 0.6 && sheetBox.y + sheetBox.height <= (await page.evaluate(() => window.innerHeight)) + 1 && sheetBox.width <= width + 1, `${tag} Comments sheet opens tall (at least 60% of the viewport; design target 66%) inside the viewport`);
  check((await sheet.locator("h3").innerText().catch(() => "")).startsWith("Comments"), `${tag} Comments sheet is titled Comments`);
  check(await sheet.getAttribute("aria-modal") === "true" && Boolean(await sheet.getAttribute("aria-labelledby")), `${tag} Comments sheet exposes modal semantics`);
  await page.waitForFunction(() => {
    const nav = document.querySelector("nav.fresh-flow-bottom-nav");
    return Boolean(nav && getComputedStyle(nav).visibility === "hidden");
  });
  check(!(await page.locator("nav.fresh-flow-bottom-nav").isVisible()), `${tag} bottom navigation is hidden while Comments is open`);
  const backdropCoversNavigation = await sheet.evaluate((element) => {
    const layer = element.closest(".comment-panel-backdrop");
    const nav = document.querySelector("nav.fresh-flow-bottom-nav");
    if (!layer || !nav) return false;
    const layerRect = layer.getBoundingClientRect();
    const layerZ = Number.parseInt(getComputedStyle(layer).zIndex, 10) || 0;
    const navZ = Number.parseInt(getComputedStyle(nav).zIndex, 10) || 0;
    // The hidden nav is translated below the viewport; compare the modal with
    // the viewport edge, then verify stacking order instead of the transformed nav rect.
    return layerRect.bottom >= window.innerHeight - 1 && layerZ > navZ;
  });
  check(backdropCoversNavigation, `${tag} Comments modal covers the viewport bottom above hidden navigation`);
  const list = sheet.locator(".comment-list");
  if (await list.count()) {
    const overflowY = await list.evaluate((element) => getComputedStyle(element).overflowY);
    check(overflowY === "auto" || overflowY === "scroll", `${tag} comment list scrolls independently`);
  }
  const sheetText = await sheet.innerText().catch(() => "");
  check(sheetText.includes("Register to comment") || (await sheet.getByPlaceholder("Add a comment...").count()) === 1, `${tag} Comments sheet has the composer or a sign-in prompt`);
  const relevantSort = sheet.getByRole("button", { name: "Relevant" });
  check(await relevantSort.getAttribute("aria-pressed") === "true", `${tag} comment sorting defaults to Relevant`);
  const commentFilters = sheet.getByRole("group", { name: "Filter comments" });
  check(await commentFilters.getByRole("button").count() === 7, `${tag} all seven comment filters remain discoverable`);
  await commentFilters.getByRole("button", { name: "Audio" }).click();
  check(await commentFilters.getByRole("button", { name: "Audio" }).getAttribute("aria-pressed") === "true", `${tag} audio comment filter is interactive`);
  await commentFilters.getByRole("button", { name: "All" }).click();
  check(await commentFilters.getByRole("button", { name: "All" }).getAttribute("aria-pressed") === "true", `${tag} All comments filter restores the full conversation`);
  await page.waitForFunction(() => {
    const dialog = document.querySelector('[role="dialog"][aria-labelledby="fresh-comments-title"]');
    return Boolean(dialog && dialog.contains(document.activeElement));
  });
  const initialFocusInside = await sheet.evaluate((element) => element.contains(document.activeElement));
  check(initialFocusInside, `${tag} opening Comments moves focus inside the dialog`);
  await sheet.evaluate((element) => {
    const selector = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    const visible = Array.from(element.querySelectorAll(selector)).filter((item) => item.getClientRects().length > 0);
    visible[0]?.focus();
  });
  await page.keyboard.press("Shift+Tab");
  check(await sheet.evaluate((element) => {
    const selector = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    const visible = Array.from(element.querySelectorAll(selector)).filter((item) => item.getClientRects().length > 0);
    return visible.at(-1) === document.activeElement;
  }), `${tag} Shift+Tab wraps to the final control inside Comments`);
  await page.keyboard.press("Tab");
  check(await sheet.evaluate((element) => element.contains(document.activeElement)), `${tag} Tab remains inside the Comments dialog`);
  await page.keyboard.press("Escape");
  check(!(await sheet.isVisible().catch(() => false)), `${tag} Escape closes the Comments sheet`);
  check(await page.locator("nav.fresh-flow-bottom-nav").isVisible(), `${tag} bottom navigation returns after Comments closes`);
  check(await commentsTrigger.evaluate((element) => document.activeElement === element), `${tag} closing Comments restores focus to its trigger`);
  await commentsTrigger.click();
  await sheet.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
  await sheet.getByRole("button", { name: "Close comments" }).click();
  check(!(await sheet.isVisible().catch(() => false)), `${tag} close button closes the Comments sheet`);
  check(await page.locator("nav.fresh-flow-bottom-nav").isVisible(), `${tag} bottom navigation returns after close button dismissal`);

  // Fresh AI button: compact and top-right, so it never covers the action rail or bottom navigation.
  const aiBox = await page.locator(".global-fresh-ai-trigger").first().boundingBox().catch(() => null);
  if (aiBox) check(aiBox.width <= 48 && aiBox.y < 200 && aiBox.x + aiBox.width >= width - 24, `${tag} Fresh AI button is compact and top-right`);

  // Creator Studio opens from the Fresh Flow Home create entry; it no longer occupies a bottom-nav slot.
  // Restore the same Flow Home route fixture used at test setup. This keeps
  // the test focused on the Studio entry contract, not unrelated global nav.
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "fresh-flow" }, "", "/fresh-flow");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.locator(".fresh-flow-compose").waitFor({ state: "visible", timeout: 8000 });
  await page.locator(".fresh-flow-compose").click();
  await page.locator(".fs-app-embedded").waitFor({ timeout: 8000 });
  check(await page.locator(".fs-bottombar").count() === 0, `${tag} embedded Creator Studio does not add a second bottom navigation`);
  const studioFlowTabs = (await page.locator('nav[aria-label="Fresh Flow media"] button').allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(studioFlowTabs) === JSON.stringify(["Discover", "Videos", "News / Posts", "Live", "VR / AR", "Podcasts", "Music", "Others"]), `${tag} Creator Studio retains the standard Fresh Flow media navigation (got ${studioFlowTabs.join(" · ")})`);
  check((await page.locator("header .fresh-shorts-brand").count()) === 0, `${tag} Creator Studio uses the Fresh Flow header, not the Shorts-only header`);
  check(await page.locator(".shorts-studio").count() === 0, `${tag} Shorts dashboard is not duplicated on the Studio home`);
  await page.getByRole("button", { name: "Open Studio menu" }).click();
  await page.locator('nav[aria-label="Studio sections"]').getByRole("button", { name: "Shorts", exact: true }).click();
  await page.locator(".shorts-studio-embedded").waitFor({ timeout: 8000 });
  const sTabs = (await page.locator(".shorts-studio-tabs button").allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(sTabs) === JSON.stringify(["Overview", "Projects", "Videos", "Analytics", "Earnings", "Create & drafts"]), `${tag} Shorts tools remain inside Creator Studio (got ${sTabs.join(" · ")})`);
  check((await page.locator(".shorts-studio-embedded").innerText()).includes("Sign in to see your Studio numbers"), `${tag} Shorts Studio shows a sign-in prompt when signed out`);
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflowX <= 1, `${tag} Studio has no horizontal overflow (${overflowX}px)`);

  check(pageErrors.length === 0, `${tag} no uncaught page errors (${pageErrors[0] ?? ""})`);
  await context.close();
}
await browser.close(); server.close(); fs.rmSync(work, { recursive: true, force: true });
if (failures.length) {
  console.error(`Fresh Shorts browser test FAILED (${failures.length}/${checks}):`);
  for (const f of failures) console.error(`  - ${f}`);
  // GitHub Actions annotations make failures readable from the checks API as well as the log.
  if (process.env.GITHUB_ACTIONS) for (const f of failures.slice(0, 10)) console.log(`::error title=shorts browser test::${f.replace(/[\r\n]+/g, " ")}`);
  process.exit(1);
}
console.log(`Fresh Shorts browser test: PASS (${checks} checks across ${WIDTHS.join(", ")}px)`);
