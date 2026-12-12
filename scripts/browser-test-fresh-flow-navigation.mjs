#!/usr/bin/env node
/**
 * Browser test for the Fresh Flow two-navigation layout.
 *
 *   node scripts/browser-test-fresh-flow-navigation.mjs <dist-dir>
 *
 * Serves a built copy of the SPA (any bundler output with an index.html), blocks
 * every non-local network request, and drives Chromium as a signed-out visitor at
 * the phone widths the product targets. It checks layout and navigation
 * behavior only; it does not claim anything about live data or the backend.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const dist = process.argv[2];
if (!dist || !fs.existsSync(path.join(dist, "index.html"))) {
  console.error("usage: browser-test-fresh-flow-navigation.mjs <dist-dir containing index.html>");
  process.exit(2);
}

async function loadPlaywright() {
  try { return await import("playwright"); } catch { /* fall through to a global install */ }
  const globalRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
  return createRequire(path.join(globalRoot, "x.js"))("playwright");
}
const { chromium } = await loadPlaywright();

const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".webp": "image/webp" };
const distRoot = path.resolve(dist);
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const requested = path.resolve(distRoot, `.${pathname}`);
  const insideDist = requested === distRoot || requested.startsWith(distRoot + path.sep);
  const file = insideDist && fs.existsSync(requested) && fs.statSync(requested).isFile() ? requested : path.join(distRoot, "index.html");
  res.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).listen(0);
const origin = `http://localhost:${server.address().port}`;

const failures = [];
let checks = 0;
const check = (ok, label) => { checks += 1; if (!ok) failures.push(label); };

const browser = await chromium.launch();
for (const evt of ["uncaughtException", "unhandledRejection"]) process.on(evt, (error) => { if (process.env.GITHUB_ACTIONS) console.log(`::error title=navigation browser test threw::${String(error?.message ?? error).replace(/[\r\n]+/g, " ").slice(0, 600)}`); console.error(error); process.exit(1); });
const WIDTHS = [320, 360, 390, 430];
const fixtureAuthorId = "00000000-0000-4000-9000-000000000001";
const longVideoFixtures = [
  { id: "00000000-0000-4000-8000-000000000001", author_id: fixtureAuthorId, content: "The Long Journey — Chapter One", image_url: null, video_url: "https://example.invalid/long-video-one.mp4", like_count: 12, comment_count: 3, created_at: "2026-10-29T10:00:00Z" },
  { id: "00000000-0000-4000-8000-000000000002", author_id: fixtureAuthorId, content: "Learning the World: A Documentary", image_url: null, video_url: "https://example.invalid/long-video-two.mp4", like_count: 8, comment_count: 1, created_at: "2026-10-28T10:00:00Z" },
];

const seriesFixtures = [
  { id: "10000000-0000-4000-9000-000000000001", creator_id: fixtureAuthorId, title: "The Long Journey", description: "A two-part story", visibility: "public", created_at: "2026-10-27T10:00:00Z" },
];
const seasonFixtures = [
  { id: "20000000-0000-4000-9000-000000000001", series_id: seriesFixtures[0].id, season_number: 1, title: "Season 1", description: "" },
];
const episodeFixtures = [
  { id: "30000000-0000-4000-9000-000000000001", series_id: seriesFixtures[0].id, season_id: seasonFixtures[0].id, post_id: longVideoFixtures[0].id, episode_number: 1, title_override: null, description_override: null },
  { id: "30000000-0000-4000-9000-000000000002", series_id: seriesFixtures[0].id, season_id: seasonFixtures[0].id, post_id: longVideoFixtures[1].id, episode_number: 2, title_override: null, description_override: null },
];
const TOP_TABS = ["Discover", "Videos", "News / Posts", "Live", "VR / AR", "Podcasts", "Music", "Others"];

for (const width of WIDTHS) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: true, isMobile: true, colorScheme: "light" });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: async (payload) => { window.__lastSharePayload = payload; } });
  });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route((url) => !url.href.startsWith(origin), (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.host === "example.invalid" && requestUrl.pathname === "/rest/v1/posts") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(longVideoFixtures) });
    }
    if (requestUrl.host === "example.invalid" && requestUrl.pathname === "/rest/v1/user_public_profiles") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: fixtureAuthorId, full_name: "Fresh Cinema Creator", username: "cinemacreator" }]) });
    }
    if (requestUrl.host === "example.invalid" && requestUrl.pathname === "/rest/v1/fresh_video_series") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(seriesFixtures) });
    }
    if (requestUrl.host === "example.invalid" && requestUrl.pathname === "/rest/v1/fresh_video_seasons") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(seasonFixtures) });
    }
    if (requestUrl.host === "example.invalid" && requestUrl.pathname === "/rest/v1/fresh_video_episodes") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(episodeFixtures) });
    }
    if (requestUrl.host === "example.invalid") return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    return route.abort();
  });
  // Fresh Flow is available to authenticated and guest users, not anonymous
  // signed-out sessions. Establish the real guest state through Fresh ID first.
  await page.goto(`${origin}/auth/sign-in`);
  try {
    await page.waitForSelector(".fresh-id-gateway", { timeout: 15000 });
  } catch {
    throw new Error(`Fresh ID gateway did not render. URL: ${page.url()}. Page text: ${(await page.locator("body").innerText()).slice(0, 1200)}. Page errors: ${pageErrors.join(" | ")}`);
  }
  const guestButton = page.locator(".auth-footer-links .guest-btn");
  if (await guestButton.count() !== 1) {
    throw new Error(`Fresh ID guest entry was not rendered. Page text: ${(await page.locator("body").innerText()).slice(0, 1200)}`);
  }
  await guestButton.click({ timeout: 15000 });
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "fresh-flow" }, "", "/fresh-flow");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  // The Fresh Flow home header keeps the media tabs in the DOM but may collapse them
  // (the compact Home header prioritises notification / create / camera / profile), so
  // wait for the nav to be attached rather than visible.
  await page.waitForSelector('nav[aria-label="Fresh Flow media"]', { state: "attached", timeout: 15000 });
  const tag = `@${width}px`;
  const topNav = page.locator('nav[aria-label="Fresh Flow media"]');
  const topNavVisible = await topNav.isVisible();
  console.log(`${tag} top media tabs visible: ${topNavVisible}`);
  // Opens a media world: by a real click when the tabs are shown, otherwise by activating
  // the (hidden) tab button directly so routing is still covered.
  const openWorld = async (label) => {
    const button = topNav.locator("button").filter({ hasText: new RegExp(`^\\s*${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first();
    if (topNavVisible) await button.click(); else await button.evaluate((el) => el.click());
  };

  // Exactly two navigations: the top media bar and the bottom bar.
  check((await page.locator('nav[aria-label="Fresh Flow media"]').count()) === 1, `${tag} exactly one top media navigation`);
  check((await page.locator("nav.fresh-flow-bottom-nav:visible").count()) === 1, `${tag} exactly one visible Flow bottom navigation`);
  for (const forbidden of [".fresh-flow-section-bar", ".fresh-flow-back-button", ".fresh-flow-flow-switch-trigger", ".fresh-flow-avatar-action", ".fresh-flow-avatar-camera"]) {
    check((await page.locator(forbidden).count()) === 0, `${tag} no ${forbidden} (third nav strip / stacked avatar buttons)`);
  }

  // Top tabs exist, in order, and exactly one is current.
  const tabs = await page.locator('nav[aria-label="Fresh Flow media"] button').allTextContents();
  check(JSON.stringify(tabs.map((t) => t.trim())) === JSON.stringify(TOP_TABS), `${tag} top tabs are ${TOP_TABS.join(" · ")} (got ${tabs.join(" · ")})`);
  check((await page.locator('nav[aria-label="Fresh Flow media"] button[aria-current="page"]').count()) === 1, `${tag} one current top tab`);

  // Bottom bar destinations.
  const bottom = (await page.locator("nav.fresh-flow-bottom-nav .fresh-nav-label").allInnerTexts()).map((t) => t.trim());
  check(JSON.stringify(bottom) === JSON.stringify(["Home", "Shorts", "Video", "Messages", "Fresh Mail"]), `${tag} shared bottom bar is Home · Shorts · Video · Messages · Fresh Mail (got ${bottom.join(" · ")})`);

  // No horizontal page overflow; controls are reachable and not covered.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(overflow <= 1, `${tag} no horizontal page overflow (${overflow}px)`);
  for (const selector of ['[aria-label="Search Fresh Flow"]', '[aria-label="All media worlds and Flow profile photo"]', '[aria-label="Open your main Fresh ID profile"]']) {
    const target = page.locator(`header ${selector}`).first();
    const box = await target.boundingBox();
    check(Boolean(box) && box.x >= 0 && box.x + box.width <= width + 0.5, `${tag} ${selector} is inside the viewport`);
    check(Boolean(box) && box.width >= 36 && box.height >= 36, `${tag} ${selector} tap target is at least 36px`);
    const covered = await target.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
      return !(hit && (hit === element || element.contains(hit)));
    });
    check(!covered, `${tag} ${selector} is not covered by another element`);
  }
  for (const label of topNavVisible ? tabs : []) {
    const box = await page.locator('nav[aria-label="Fresh Flow media"] button', { hasText: label }).first().boundingBox();
    check(Boolean(box) && box.height >= 44, `${tag} top tab "${label.trim()}" is at least 44px tall`);
  }
  const bottomBoxes = await page.locator("nav.fresh-flow-bottom-nav button").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  check(bottomBoxes.length === 5 && bottomBoxes.every((h) => h >= 44), `${tag} bottom items are at least 44px tall`);

  // Each top tab navigates and becomes the single current tab.
  for (const label of ["Videos", "News / Posts", "Podcasts", "Others", "Discover"]) {
    await openWorld(label);
    await page.waitForTimeout(150);
    const current = await page.locator('nav[aria-label="Fresh Flow media"] button[aria-current="page"]').allTextContents();
    check(current.length === 1 && current[0].trim() === label, `${tag} clicking ${label} makes it the only current tab (got ${current.join(",")})`);
    check((await page.locator('nav[aria-label="Fresh Flow media"]').count()) === 1, `${tag} still exactly one top navigation after opening ${label}`);
  }

  // Long Videos product surfaces: discovery, details, cinema, library and settings.
  await openWorld("Videos");
  await page.waitForSelector(".fresh-long", { timeout: 10000 });
  check(await page.getByRole("heading", { name: "Long Videos", exact: true }).isVisible(), `${tag} Long Videos discovery opens`);
  check(await page.getByRole("button", { name: "Upload video" }).isVisible(), `${tag} dedicated Long Video upload entry is available`);
  check(await page.locator(".fresh-long-tools button").count() === 5, `${tag} contextual tools stay compact and avoid duplicate global navigation`);
  const featuredTitle = page.getByText("The Long Journey — Chapter One").first();
  await featuredTitle.waitFor({ state: "visible", timeout: 10000 });
  check(await featuredTitle.isVisible(), `${tag} fixture-backed published-video contract renders featured content`);
  check(await page.getByRole("heading", { name: "Latest long videos" }).isVisible(), `${tag} default discovery does not claim personalized ranking`);
  check(await page.locator(".fresh-long-feature-copy button[aria-pressed]").first().isVisible(), `${tag} video reactions are available`);
  await page.locator(".fresh-long-feature-copy button", { hasText: "Share" }).click();
  const sharedUrl = await page.evaluate(() => window.__lastSharePayload?.url ?? "");
  check(sharedUrl.includes("videoId=00000000-0000-4000-8000-000000000001"), `${tag} share creates a video-specific Fresh Flow deep link`);
  await page.getByRole("button", { name: "Explore" }).click();
  check(await page.getByRole("heading", { name: "Explore Long Videos" }).isVisible(), `${tag} Explore screen opens`);
  check(await page.locator(".fresh-long-explore-grid button").count() === 6, `${tag} Explore exposes all six browsing categories`);
  await page.locator(".fresh-long-explore-grid button", { hasText: "Discover" }).click();
  await page.getByLabel("Search long videos").fill("Documentary");
  check(await page.getByText("Learning the World: A Documentary").first().isVisible(), `${tag} search filters long-form video results`);
  await page.locator(".fresh-long-search button").click();
  await page.locator(".fresh-long-feature-copy button", { hasText: "Details" }).click();
  const videoDetails = page.getByRole("dialog", { name: /Details for The Long Journey/ });
  check(await videoDetails.isVisible(), `${tag} video details screen opens`);
  await videoDetails.getByRole("button", { name: "Watch later" }).click();
  check(await videoDetails.getByRole("button", { name: "Saved" }).isVisible(), `${tag} watch-later action updates state`);
  await videoDetails.getByRole("button", { name: "Watch now" }).click();
  check(await page.locator(".fresh-long-player").isVisible(), `${tag} cinema player opens from details`);
  check(await page.getByRole("region", { name: "Series episode navigation" }).isVisible(), `${tag} cinema player shows the active series episode context`);
  const episodeNav = page.locator(".fresh-long-episode-player-controls");
  check(await episodeNav.getByRole("button", { name: "Play previous episode" }).isDisabled(), `${tag} first episode has no previous episode`);
  await episodeNav.getByRole("button", { name: "Next episode" }).click();
  check(await page.locator(".fresh-long-player").getAttribute("aria-label") === "Learning the World: A Documentary", `${tag} next episode switches the cinema player to the linked episode video`);
  check((await page.locator(".fresh-long-episode-player small").innerText()).includes("Episode 2"), `${tag} episode position updates after navigation`);
  check(await episodeNav.getByRole("button", { name: "Next episode" }).isDisabled(), `${tag} final episode has no next episode`);
  await page.locator(".fresh-long-player-meta button", { hasText: "Open discussion" }).click();
  check(await page.locator(".fresh-long-player").count() === 0, `${tag} opening discussion closes cinema player`);
  check(await page.locator(".fresh-long-comments").isVisible(), `${tag} video discussion panel opens`);
  // The discussion is now a styled bottom sheet with its own close button (the plain button sits underneath it).
  await page.locator(".fresh-long-comments").getByRole("button", { name: "Close comments" }).click();
  check(await page.locator(".fresh-long-comments").count() === 0, `${tag} video discussion closes from the sheet`);
  await page.locator(".fresh-long-feature-copy .fresh-long-author-link").click();
  check(await page.getByRole("heading", { name: "Fresh Cinema Creator" }).isVisible(), `${tag} dedicated creator channel opens`);
  check(await page.getByText("Videos from @cinemacreator").isVisible(), `${tag} creator channel lists its videos`);
  check(await page.getByRole("button", { name: "Sign in to follow" }).isVisible(), `${tag} guest follow action requires Fresh ID sign-in`);
  await page.getByRole("button", { name: "Back to Discover" }).click();
  await page.getByRole("button", { name: "Your Library" }).click();
  check(await page.getByRole("heading", { name: "Your Library" }).isVisible(), `${tag} library screen opens`);
  check(await page.getByText("The Long Journey — Chapter One").first().isVisible(), `${tag} saved video appears in library`);
  check(await page.getByRole("heading", { name: "Your playlists" }).isVisible(), `${tag} personal playlists section is present`);
  check(await page.getByText("Sign in with Fresh ID to create and sync playlists.").isVisible(), `${tag} playlist creation correctly requires Fresh ID`);
  await page.getByRole("button", { name: "Back to Discover" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  check(await page.getByRole("heading", { name: "Playback Settings" }).isVisible(), `${tag} playback settings screen opens`);
  await page.locator(".fresh-long-settings select").selectOption("1.5");
  check(await page.locator(".fresh-long-settings select").inputValue() === "1.5", `${tag} preferred playback speed is selectable`);
  await page.locator(".fresh-long-settings label").filter({ hasText: "Data saver" }).locator("input").check();
  check(await page.locator(".fresh-long-settings label").filter({ hasText: "Data saver" }).locator("input").isChecked(), `${tag} data saver preference toggles`);
  const storedPreferences = await page.evaluate(() => JSON.parse(localStorage.getItem("fresh-flow-long-video-playback-v1") || "{}"));
  check(storedPreferences.dataSaver === true && storedPreferences.playbackSpeed === "1.5", `${tag} playback preferences persist on this device`);
  await page.getByRole("button", { name: "Back to Discover" }).click();

  // A shared Fresh Flow URL must reopen the exact video in the cinema player.
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "feed" }, "", "/");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForTimeout(200);
  await page.evaluate((videoId) => {
    window.history.replaceState({ freshRoute: "fresh-flow" }, "", `/fresh-flow?videoId=${videoId}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, "00000000-0000-4000-8000-000000000001");
  await page.waitForSelector(".fresh-long-player", { timeout: 15000 });
  check(await page.locator(".fresh-long-player").getAttribute("aria-label") === "The Long Journey — Chapter One", `${tag} shared video deep link opens the correct cinema player`);
  await page.locator(".fresh-long-player-bar button[aria-label='Close cinema player']").click();

  // Direct legacy /studio URLs resolve to the canonical in-Flow Creator Studio.
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "studio" }, "", "/studio");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector(".fs-app-embedded", { timeout: 10000 });
  check(await page.locator("nav.fresh-flow-bottom-nav:visible").count() === 1, `${tag} legacy /studio URL opens the unified Studio inside Fresh Flow`);
  // Device tools open inside the same Studio (no second workspace); the old /studio-editor URL is kept only for old links.
  await page.getByRole("button", { name: "Open Studio menu" }).click();
  await page.locator('nav[aria-label="Studio sections"]').getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByRole("button", { name: "Quick edit a file on this device" }).click();
  await page.waitForSelector(".studio-workspace", { timeout: 10000 });
  check(await page.locator(".fs-app-embedded .studio-workspace").count() === 1, `${tag} Quick edit opens the device tools inside Creator Studio`);
  check(await page.locator(".studio-workspace h1").count() === 0, `${tag} the tools do not present a second "Fresh Studio" workspace`);
  check(await page.getByRole("button", { name: /Studio dashboard/ }).count() === 0, `${tag} the tools offer no second Studio dashboard`);
  check(new URL(page.url()).pathname !== "/studio-editor", `${tag} Quick edit no longer leaves Studio for the legacy URL`);

  // Image projects: create one, edit a real picture, and get the saved adjustments back after a full reload.
  const studioNav = async (label) => {
    await page.getByRole("button", { name: "Open Studio menu" }).click();
    await page.locator('nav[aria-label="Studio sections"]').getByRole("button", { name: label, exact: true }).click();
  };
  await studioNav("Create");
  await page.locator(".fs-kind", { hasText: "Image / artwork" }).click();
  await page.getByLabel("Project name").fill("E2E picture");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForSelector('[aria-label="Photo editor"] input[type=range]', { timeout: 10000 });
  check(await page.locator('[aria-label="Photo editor"]').count() >= 1, `${tag} a new image project opens the photo editor`);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEklEQVR4nGP8z8Dwn4EIwDiqEAAbpAIF1GmBXwAAAABJRU5ErkJggg==", "base64");
  await page.locator('[aria-label="Photo editor"] input[type=file]').setInputFiles({ name: "pic.png", mimeType: "image/png", buffer: png });
  await page.waitForSelector('img[alt^="Preview of"]', { timeout: 10000 });
  await page.locator('[aria-label="Photo editor"] input[type=range]').first().fill("130");
  await page.getByRole("button", { name: "Rotate right" }).click();
  await page.waitForTimeout(1800);
  check((await page.locator(".fs-save").first().textContent())?.includes("All changes saved"), `${tag} photo adjustments autosave to the project`);
  await page.getByRole("button", { name: "Publish this picture" }).click();
  await page.waitForSelector(".creator-media-preview img", { timeout: 15000 });
  check(await page.locator(".creator-media-preview img").isVisible(), `${tag} Publish this picture arrives on the Publish page with the edited picture attached`);
  await page.reload();
  await page.waitForSelector(".fs-app-embedded", { timeout: 10000 });
  await studioNav("Content");
  await page.getByRole("button", { name: "Open E2E picture" }).first().click();
  await page.waitForSelector('[aria-label="Photo editor"], [aria-label="Photo editor entry"]', { timeout: 10000 });
  if (await page.locator('[aria-label="Photo editor"]').count() === 0) await page.getByRole("button", { name: "Open photo editor" }).click();
  await page.waitForSelector('[aria-label="Photo editor"] input[type=range]', { timeout: 10000 });
  check(await page.locator('[aria-label="Photo editor"] input[type=range]').first().inputValue() === "130", `${tag} the saved brightness comes back after a reload`);
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "fresh-flow-long-videos" }, "", "/fresh-flow-long-videos");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector(".fresh-long", { timeout: 10000 });

  // The Long Videos upload handoff must open Creator Studio in video-only mode.
  await page.evaluate(() => {
    sessionStorage.setItem("fresh-flow-create-intent", JSON.stringify({ action: "long-video", requestedAt: new Date().toISOString() }));
    sessionStorage.setItem("fresh-creator-start-tab", "publish");
    window.history.replaceState({ freshRoute: "creator" }, "", "/creation");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector(".fs-app-embedded", { timeout: 10000 });
  await page.waitForSelector(".creator-studio-dashboard", { timeout: 10000 });
  check(await page.locator(".creator-studio-dashboard").count() === 1, `${tag} legacy /creation URL opens the unified Studio shell and retains the existing publisher`);
  const longVideoMode = page.locator(".creator-mode-switch button", { hasText: "Long Video" });
  await longVideoMode.waitFor({ state: "visible", timeout: 10000 });
  await page.waitForFunction(() => document.querySelector(".creator-mode-switch button.active")?.textContent?.trim() === "Long Video", { timeout: 10000 });
  check(await longVideoMode.evaluate((element) => element.classList.contains("active")), `${tag} Creator Studio opens with Long Video mode active`);
  check(await page.getByLabel("Long Video title").isVisible(), `${tag} Long Video title metadata field is available`);
  check(await page.getByLabel("Long Video category").isVisible(), `${tag} Long Video category metadata field is available`);
  check(await page.getByLabel("Long Video tags").isVisible(), `${tag} Long Video tags metadata field is available`);
  check(await page.getByLabel("Long Video visibility").isVisible(), `${tag} Long Video visibility metadata field is available`);
  check(await page.getByLabel("Schedule Long Video").isVisible(), `${tag} scheduled publishing field is available`);
  check(await page.getByRole("button", { name: "Choose custom thumbnail" }).isVisible(), `${tag} custom thumbnail upload control is available`);
  const creatorAccept = await page.locator(".creator-studio-dashboard input[type=file][accept^='video/']").getAttribute("accept");
  check(creatorAccept === "video/mp4,video/webm,video/quicktime", `${tag} Long Video publishing accepts video files only`);
  await page.evaluate(() => {
    window.history.replaceState({ freshRoute: "fresh-flow-long-videos" }, "", "/fresh-flow-long-videos");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  await page.waitForSelector(".fresh-long", { timeout: 10000 });

  // Fresh Flow Home opens Creator Studio through its create entry, without a dedicated bottom-bar slot.
  await page.locator('nav[aria-label="Fresh Flow media"] button', { hasText: "Discover" }).click();
  check(await page.locator(".fresh-flow-compose").isVisible(), `${tag} Creator Studio remains discoverable from the Fresh Flow Home create entry`);
  await page.locator(".fresh-flow-compose").click();
  await page.waitForSelector(".fs-app-embedded", { timeout: 10000 });
  check(await page.locator(".fs-bottombar").count() === 0, `${tag} embedded Creator Studio does not render a duplicate Studio bottom bar`);
  check(await page.locator("nav.fresh-flow-bottom-nav:visible").count() === 1, `${tag} Fresh Flow bottom navigation remains visible inside Creator Studio`);
  check(await page.locator('nav[aria-label="Fresh Flow media"]').count() === 1, `${tag} Fresh Flow media navigation remains available inside Creator Studio`);
  await page.getByRole("button", { name: "Open Studio menu" }).click();
  await page.locator('nav[aria-label="Studio sections"]').getByRole("button", { name: "Shorts", exact: true }).click();
  await page.waitForSelector(".shorts-studio-embedded", { timeout: 10000 });
  check(await page.locator(".shorts-studio-embedded").isVisible(), `${tag} Shorts metrics and tools remain embedded in unified Studio`);
  await page.locator(".shorts-studio-tabs button", { hasText: "Create & drafts" }).click();
  await page.waitForSelector(".creator-studio-dashboard", { timeout: 10000 });
  check(await page.locator(".creator-studio-dashboard").isVisible(), `${tag} existing Creator drafts and publishing dashboard remains available inside Studio`);

  // Bottom Shorts is current on the Shorts route and the top bar then has no current tab.
  await page.locator("nav.fresh-flow-bottom-nav button", { hasText: "Shorts" }).click();
  await page.waitForTimeout(300);
  check((await page.locator("nav.fresh-flow-bottom-nav button.active .fresh-nav-label").allInnerTexts()).map((t) => t.trim()).join() === "Shorts", `${tag} Shorts is the active bottom item on the Shorts route`);

  // All-worlds sheet exposes the relocated Fresh Flow photo controls.
  // On Shorts the media-worlds control lives in the header's "more" menu.
  await page.locator('header [aria-label="More Fresh Shorts options"]').click();
  await page.locator('header [aria-label="All media worlds and Flow profile photo"]').click();
  const dialog = page.getByRole("dialog", { name: "Fresh Flow media worlds" });
  check(await dialog.isVisible(), `${tag} all-worlds sheet opens`);
  check(await dialog.getByRole("button", { name: "Upload" }).isVisible() && await dialog.getByRole("button", { name: "Camera" }).isVisible(), `${tag} Flow photo Upload/Camera controls live in the sheet`);
  await dialog.getByRole("button", { name: "Close Flow Switch" }).click();
  check(!(await dialog.isVisible().catch(() => false)), `${tag} all-worlds sheet closes`);

  check(pageErrors.length === 0, `${tag} no uncaught page errors (${pageErrors[0] ?? ""})`);
  await context.close();
}

await browser.close();
server.close();
if (failures.length) {
  if (process.env.GITHUB_ACTIONS) for (const f of failures.slice(0, 10)) console.log(`::error title=navigation browser test::${f.replace(/[\r\n]+/g, " ")}`);
  console.error(`Fresh Flow navigation browser test FAILED (${failures.length}/${checks}):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log(`Fresh Flow navigation browser test: PASS (${checks} checks across ${WIDTHS.join(", ")}px)`);
