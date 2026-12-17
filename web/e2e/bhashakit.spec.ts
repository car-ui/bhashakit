import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import fs from "fs";
import path from "path";

test("1. Landing opens on payment bug, fixes live, switches to Signal bug, and fits 1366x768", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: /Your app told a Hindi user the payment went through/ })).toBeVisible();
  await expect(page.getByTestId("hero-status-badge")).toHaveText(/Blocked/i);
  await expect(page.getByTestId("hero-reads-as")).toContainText(/Payment successful/i);

  // Verify no technical jargon on first screen
  const bodyText = await page.locator("body").innerText();
  expect(bodyText).not.toMatch(/\bchrF\b/i);
  expect(bodyText).not.toMatch(/\bMBR\b/);
  expect(bodyText).not.toMatch(/\bconsensus\b/i);

  // Verify hero section fits above fold at 1366x768 with zero horizontal overflow,
  // and full editorial landing sections render below the fold
  const layout = await page.evaluate(() => {
    const hero = document.querySelector('[data-testid="hero-section"]');
    return {
      heroBottom: hero ? hero.getBoundingClientRect().bottom : 9999,
      clientH: document.documentElement.clientHeight,
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
    };
  });
  expect(layout.scrollW).toBeLessThanOrEqual(layout.clientW + 2);
  expect(layout.heroBottom).toBeLessThanOrEqual(layout.clientH + 60);
  await expect(page.getByRole("heading", { name: /Built for the localization bugs/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Add a meaning gate to any repository/ })).toBeVisible();

  // Click Fix it -> Hindi updates and turns green (Passed)
  await page.getByRole("button", { name: "Fix it" }).click();
  await expect(page.getByTestId("hero-status-badge")).toHaveText(/Passed/i, { timeout: 10_000 });
  await expect(page.getByTestId("hero-phone-text")).toContainText("भुगतान विफल रहा");

  // Switch to Signal real bug (Telugu)
  await page.getByRole("button", { name: /Signal bug/ }).click();
  await expect(page.getByTestId("hero-status-badge")).toHaveText(/Blocked/i, { timeout: 10_000 });
  await expect(page.getByTestId("hero-reads-as")).toContainText(/requested/i);

  // If live /api/check fails while user edits text or clicks Fix it, never show fake pass or score
  await page.route("**/api/check", (route) => route.abort());
  await page.fill("#hero-en-input", "Pay ₹500");
  await expect(page.getByTestId("hero-status-badge")).toHaveText(/Unavailable|Checking/i, { timeout: 10_000 });
  await expect(page.getByTestId("hero-verdict-box")).toContainText(/Could not check right now/i, { timeout: 10_000 });
  expect(await page.locator("text=/100\\/100/").count()).toBe(0);
  await page.unroute("**/api/check");
});

test("2. Demo streams 5 strings live and loads saved 82-string preview cleanly", async ({ page }) => {
  let translateCalls = 0;
  page.on("request", (req) => {
    if (req.url().includes("/api/translate")) translateCalls += 1;
  });

  await page.goto("/demo");
  await page.getByRole("button", { name: /Load saved preview/ }).click();

  await expect(page.getByRole("button", { name: "Download language pack" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Saved preview (precomputed)")).toBeVisible();
  await expect(page.getByText("Translation Review (82 rows)")).toBeVisible();
  expect(translateCalls).toBe(0);

  await page.getByRole("button", { name: "Tamil (தமிழ்)" }).click();
  const phoneText = await page.getByTestId("phone-screen").innerText();
  expect(/[\u0B80-\u0BFF]/.test(phoneText)).toBe(true);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download language pack" }).click(),
  ]);
  const dlPath = await download.path();
  expect(dlPath).toBeTruthy();
  const zip = await JSZip.loadAsync(fs.readFileSync(dlPath!));
  expect(zip.file("locales/hi.json")).toBeTruthy();
  expect(zip.file("locales/ta.json")).toBeTruthy();
  expect(zip.file("REPORT.md")).toBeTruthy();

  // Stream 5 strings live
  await page.getByRole("button", { name: /Translate 5 strings live/ }).click();
  await expect(page.getByText("Live stream (5/5 arrived)")).toBeVisible({ timeout: 30_000 });
  expect(translateCalls).toBeGreaterThanOrEqual(5);
});

test("3. Translate upload Android strings.xml -> kn zip + JSX scan", async ({ page }) => {
  await page.goto("/translate");
  await page.getByRole("button", { name: "Upload file" }).click();
  const fixturePath = path.resolve(__dirname, "../../api/tests/fixtures/strings.xml");
  await page.locator('input[type="file"]').setInputFiles(fixturePath);

  await expect(page.getByText(/Extracted/)).toBeVisible();
  await expect(page.getByText("Pre-flight i18n Audit")).toBeVisible();
  await page.getByRole("button", { name: /Kannada/ }).click();
  await page.getByRole("button", { name: /Hindi/ }).click();
  await page.getByRole("button", { name: "Run translation" }).click();

  await expect(page.getByRole("button", { name: "Download language pack" })).toBeVisible({ timeout: 30_000 });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download language pack" }).click(),
  ]);
  const dlPath = await download.path();
  const zip = await JSZip.loadAsync(fs.readFileSync(dlPath!));
  expect(zip.file("res/values-kn/strings.xml")).toBeTruthy();
  expect(zip.file(".github/workflows/bhashakit-check.yml")).toBeTruthy();

  await page.getByRole("button", { name: "Scan JSX/TSX" }).click();
  await page.getByRole("button", { name: /Scan JSX & extract keys/ }).click();
  await expect(page.getByText(/Extracted 4 strings/)).toBeVisible();
});

test("4. Results page shows sealed 300-pair meaning eval, honest limits, and zero NaN", async ({ page }) => {
  await page.goto("/model");
  await expect(page.getByRole("heading", { name: /Results, Meaning Evaluation/ })).toBeVisible();
  await expect(page.getByText(/Sealed Meaning Evaluation \(300 Pairs/)).toBeVisible();
  await expect(page.getByText("92.0%").first()).toBeVisible();
  await expect(page.getByText("2.7%").first()).toBeVisible();
  await expect(page.getByText("71.15").first()).toBeVisible();
  await expect(page.getByText("+1.5").first()).toBeVisible();

  await page.getByRole("button", { name: "Compare live" }).click();
  await expect(page.getByText("Fast Single Model", { exact: true })).toBeVisible({ timeout: 15_000 });

  const body = await page.locator("body").innerText();
  expect(body).not.toContain("NaN");
  expect(body).not.toContain("undefined");
});

test("5. Responsive checks & screenshots at 1366x768, 1920x1080, and 390x844", async ({ page }) => {
  const outDir = path.resolve(__dirname, "../test-results");
  fs.mkdirSync(outDir, { recursive: true });
  for (const route of ["/", "/demo", "/translate", "/model"]) {
    const slug = route === "/" ? "home" : route.slice(1);
    for (const vp of [
      { label: "1366", width: 1366, height: 768 },
      { label: "1920", width: 1920, height: 1080 },
      { label: "390", width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(route);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(sw).toBeLessThanOrEqual(vp.width + 2);
      await page.screenshot({ path: path.join(outDir, `${slug}-${vp.label}.png`), fullPage: vp.label !== "1366" });
    }
  }
});

test("6. Audit Locale Pair blocks buggy Hindi JSON and exports SARIF 2.1.0, Markdown, and fixed file", async ({ page }) => {
  await page.goto("/translate");
  await page.getByRole("button", { name: "Audit Locale Pair" }).click();
  await page.getByRole("button", { name: "Audit Locale Pair", exact: true }).last().click();

  await expect(page.getByText("AUDIT BLOCKED")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Payment successful/i).first()).toBeVisible();

  // Verify SARIF 2.1.0 download
  const [sarifDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Download SARIF 2\.1\.0/ }).click(),
  ]);
  const sarifPath = await sarifDownload.path();
  expect(sarifPath).toBeTruthy();
  const sarifObj = JSON.parse(fs.readFileSync(sarifPath!, "utf-8"));
  expect(sarifObj.version).toBe("2.1.0");
  expect(sarifObj.runs[0].results.length).toBeGreaterThanOrEqual(2);

  // Verify fixed target JSON download button is visible
  await expect(page.getByRole("button", { name: /Download Fixed hi\.json/ })).toBeVisible();
});
