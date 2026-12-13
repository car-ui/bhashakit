import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import fs from "fs";
import path from "path";

test("1. Landing renders and CTAs navigate", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make any app speak Bharat" })).toBeVisible();
  await page.getByRole("link", { name: "Try the sample app" }).click();
  await expect(page).toHaveURL(/\/demo/);

  await page.goto("/");
  await page.getByRole("link", { name: "Translate your repo" }).click();
  await expect(page).toHaveURL(/\/translate/);
});

test("2. Demo runs cache-first hi + ta, switches to Tamil, downloads zip, and supports live re-translate", async ({ page }) => {
  let translateCalls = 0;
  page.on("request", (req) => {
    if (req.url().includes("/api/translate")) translateCalls += 1;
  });

  await page.goto("/demo");
  await page.getByRole("button", { name: "Make it Bharat-ready" }).click();

  await expect(page.getByRole("button", { name: "Download language pack" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Translation Review (82 rows)")).toBeVisible();
  expect(translateCalls).toBe(0);

  await page.getByRole("button", { name: "Tamil (தமிழ்)" }).click();
  const phoneText = await page.getByTestId("phone-screen").innerText();
  expect(/[\u0B80-\u0BFF]/.test(phoneText)).toBe(true);

  await page.getByRole("button", { name: "Pseudo-L10n (+35%)" }).click();
  const pseudoText = await page.getByTestId("phone-screen").innerText();
  expect(pseudoText).toContain("[!!");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download language pack" }).click(),
  ]);
  const dlPath = await download.path();
  expect(dlPath).toBeTruthy();
  const buf = fs.readFileSync(dlPath!);
  const zip = await JSZip.loadAsync(buf);
  expect(zip.file("locales/hi.json")).toBeTruthy();
  expect(zip.file("locales/ta.json")).toBeTruthy();
  expect(zip.file("REPORT.md")).toBeTruthy();

  await page.getByRole("button", { name: "Translate live now" }).click();
  await expect(page.getByRole("button", { name: "Download language pack" })).toBeVisible({ timeout: 30_000 });
  expect(translateCalls).toBeGreaterThan(0);
});

test("4. Translate upload Android strings.xml -> kn zip", async ({ page }) => {
  await page.goto("/translate");
  await page.getByRole("button", { name: "Upload file" }).click();
  const fixturePath = path.resolve(__dirname, "../../api/tests/fixtures/strings.xml");
  await page.locator('input[type="file"]').setInputFiles(fixturePath);

  await expect(page.getByText(/Extracted/)).toBeVisible();
  await expect(page.getByText("Pre-flight i18n Audit")).toBeVisible();
  // Deselect hi, select kn, enable 5-Model MBR Consensus
  await page.getByRole("button", { name: /Kannada/ }).click();
  await page.getByRole("button", { name: /Hindi/ }).click();
  await page.getByLabel(/5-Model chrF MBR Consensus/).click();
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

  // Also verify live Scan JSX/TSX tab extracts hardcoded React strings
  await page.getByRole("button", { name: "Scan JSX/TSX" }).click();
  await page.getByRole("button", { name: /Scan JSX & extract keys/ }).click();
  await expect(page.getByText(/Extracted 4 strings/)).toBeVisible();
});

test("5. Model page renders without NaN or undefined and runs Live Playground", async ({ page }) => {
  await page.goto("/model");
  await expect(page.getByRole("heading", { name: /Model, Dataset/ })).toBeVisible();
  await page.getByRole("button", { name: "Compare live" }).click();
  await expect(page.getByText("Fast Single Model", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Multi-Model chrF MBR Consensus", { exact: true })).toBeVisible({ timeout: 15_000 });
  const body = await page.locator("body").innerText();
  expect(body).not.toContain("NaN");
  expect(body).not.toContain("undefined");
});

test("6. Screenshots at 1280px and 390px", async ({ page }) => {
  const outDir = path.resolve(__dirname, "../test-results");
  fs.mkdirSync(outDir, { recursive: true });
  for (const route of ["/", "/demo", "/translate", "/model"]) {
    const slug = route === "/" ? "home" : route.slice(1);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(route);
    await page.screenshot({ path: path.join(outDir, `${slug}-1280.png`), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route);
    await page.screenshot({ path: path.join(outDir, `${slug}-390.png`), fullPage: true });
  }
});
