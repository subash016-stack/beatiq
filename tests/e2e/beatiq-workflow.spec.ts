import fs from "fs";
import path from "path";
import { expect, test } from "@playwright/test";

const SHOTS_DIR = path.join(
  process.env.BEATIQ_SHOTS_DIR || path.join(process.cwd(), "test-results", "qa-shots")
);

test.describe("BeatIQ full 12-step end-to-end QA", () => {
  test.beforeAll(() => {
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
  });

  test("BDM workflow, Tamil toggle, special outlets, and Manager review", async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const failedResponses: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // Mobile viewport for BDM PWA flow
    await page.setViewportSize({ width: 390, height: 844 });

    // Step 1: Landing page
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "BeatIQ" })).toBeVisible();
    await expect(page.getByText("Right Outlet. Right Conversation. Reliable Evidence.")).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "01-landing.png"), fullPage: true });
    await page.getByRole("link", { name: /Sign in to BeatIQ/i }).click();

    // Step 2: Login as Prakash M (BDM002 - Madurai)
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole("button", { name: /Prakash M \(BDM002\)/i }).click();
    await page.screenshot({ path: path.join(SHOTS_DIR, "02-login.png"), fullPage: true });
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/bdm$/);

    // Step 3: BDM Today + EN/Tamil toggle
    await expect(page.getByRole("heading", { name: "Prakash M" })).toBeVisible();
    await expect(page.getByText(/Madurai/).first()).toBeVisible();
    await expect(page.getByText(/Jul 2026/).first()).toBeVisible();
    await expect(page.getByText("Recommended Outlets").first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "03-bdm-today-en.png"), fullPage: true });

    await page.getByRole("button", { name: "Toggle language" }).click();
    await expect(page.getByText("பரிந்துரைக்கப்பட்ட கடைகள்").first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "03b-bdm-today-ta.png"), fullPage: true });
    await page.getByRole("button", { name: "Toggle language" }).click();
    await expect(page.getByText("Recommended Outlets").first()).toBeVisible();

    // Check horizontal overflow on mobile
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow, "BDM Today should not overflow horizontally at 390px").toBe(false);

    // Step 4: BDM Outlets + search + Add to Plan
    await page.getByRole("link", { name: "Outlets" }).first().click();
    await expect(page).toHaveURL(/\/bdm\/outlets$/);
    await page.getByPlaceholder(/OA0215/).fill("OA0215");
    await expect(page.getByRole("link", { name: "Sri Krishna Electronics" })).toBeVisible();
    const addPlanBtn = page.getByRole("button", { name: /Add to Plan/i }).first();
    const inPlanBtn = page.getByRole("button", { name: /In Plan/i }).first();
    if (await addPlanBtn.isVisible()) {
      await addPlanBtn.click();
      await expect(inPlanBtn).toBeVisible();
    }
    await page.screenshot({ path: path.join(SHOTS_DIR, "04-bdm-outlets.png"), fullPage: true });

    // Step 5: Outlet Intelligence (OA0215)
    await page.getByRole("link", { name: "Sri Krishna Electronics" }).click();
    await expect(page).toHaveURL(/\/bdm\/outlets\/OA0215$/);
    await expect(page.getByText("-74.5%").first()).toBeVisible();
    await expect(page.getByText("Legacy · Unverified").first()).toBeVisible();
    await expect(page.getByText(/5 \/ 5 items/).first()).toBeVisible();
    await expect(page.locator("svg.recharts-surface").first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "05-oa0215-intel.png"), fullPage: true });

    // Step 6: Visit Capture & Submit (OA0215)
    await page.getByRole("link", { name: /Start Visit/i }).first().click();
    await expect(page).toHaveURL(/\/bdm\/outlets\/OA0215\/visit$/);
    const yesButtons = page.getByRole("button", { name: "YES", exact: true });
    const countYes = await yesButtons.count();
    expect(countYes).toBeLessThanOrEqual(5);
    expect(countYes).toBeGreaterThan(0);
    for (let i = 0; i < countYes; i++) {
      await yesButtons.nth(i).click();
    }

    await page.locator("select").nth(2).selectOption("PRICING_CONCERN");
    await page
      .getByPlaceholder(/8 units iPhone 15\/16/)
      .fill("6 units iPhone 16 — Playwright E2E QA");
    await page
      .getByPlaceholder(/Summary of owner conversation/)
      .fill("Browser E2E QA simulated visit");
    await page.getByRole("checkbox").check();
    await page
      .getByPlaceholder(/Basement mall shop/)
      .fill("Simulated laptop QA — no physical GPS/photo");
    await page.screenshot({ path: path.join(SHOTS_DIR, "06-visit-form.png"), fullPage: true });

    await page.getByRole("button", { name: /Submit Visit/i }).click();
    await expect(page.getByRole("heading", { name: /Visit submitted|Visit already confirmed/i })).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "06b-visit-submitted.png"), fullPage: true });

    // Step 7: BDM Visits
    await page.getByRole("button", { name: /View Visits & Drafts/i }).click();
    await expect(page).toHaveURL(/\/bdm\/visits$/);
    await expect(page.getByText("Browser E2E QA simulated visit").first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "07-bdm-visits.png"), fullPage: true });

    // Step 8: BDM Follow-ups
    await page.getByRole("link", { name: "Follow-ups" }).click();
    await expect(page).toHaveURL(/\/bdm\/follow-ups$/);
    await expect(page.getByText(/Sri Krishna Electronics/).first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "08-bdm-followups.png"), fullPage: true });

    // Step 9: BDM Profile + Sign Out
    await page.getByRole("link", { name: "Profile" }).click();
    await expect(page).toHaveURL(/\/bdm\/profile$/);
    await expect(page.getByText("BDM002").first()).toBeVisible();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Step 10: Shared-wall (OA0007) & stopped billing (OA0096) in Tirunelveli
    await page.getByRole("button", { name: /Praveen K \(BDM010\)/i }).click();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/bdm$/);

    await page.goto("/bdm/outlets/OA0007", { waitUntil: "networkidle" });
    await expect(page.getByText(/Shared GPS Coordinates \(Adjacent Shop\)/i).first()).toBeVisible();
    await expect(page.getByText(/OA0806/).first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "10-oa0007-shared-wall.png"), fullPage: true });

    await page.goto("/bdm/outlets/OA0096", { waitUntil: "networkidle" });
    await expect(page.getByText(/Data discrepancy/i).first()).toBeVisible();
    await page.goto("/bdm/profile", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Step 11: Missing master GPS + Dormant contradiction (OA0043) in Vellore
    await page.getByRole("button", { name: /Dhanush P \(BDM005\)/i }).click();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/bdm$/);

    await page.goto("/bdm/outlets/OA0043", { waitUntil: "networkidle" });
    await expect(page.getByText(/Master GPS missing/i).first()).toBeVisible();
    await expect(page.getByText(/Data discrepancy/i).first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "11-oa0043-missing-gps.png"), fullPage: true });
    await page.goto("/bdm/profile", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    // Desktop viewport for Manager Dashboard
    await page.setViewportSize({ width: 1280, height: 800 });

    // Step 12: Manager Overview, Territories, Outlets filter, Review Queue, Follow-ups, Data Quality
    await page.getByRole("button", { name: /Regional Manager/i }).click();
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/manager$/);
    await expect(page.getByText("820").first()).toBeVisible();
    await expect(page.getByText("5,904").first()).toBeVisible();
    await expect(page.locator("svg.recharts-surface").first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "12a-manager-overview.png"), fullPage: true });

    await page.getByRole("link", { name: "Territories" }).click();
    await expect(page).toHaveURL(/\/manager\/territories$/);
    await expect(page.getByRole("row")).toHaveCount(13); // 1 header + 12 territories
    await page.screenshot({ path: path.join(SHOTS_DIR, "12b-manager-territories.png"), fullPage: true });

    // Click Madurai to test territoryId query filter
    await page.getByRole("link", { name: "Madurai" }).click();
    await expect(page).toHaveURL(/\/manager\/outlets\?territoryId=terr-madurai/);
    await expect(page.getByText(/67 outlets across/i)).toBeVisible();

    await page.getByRole("link", { name: "Visit Review" }).click();
    await expect(page).toHaveURL(/\/manager\/reviews$/);
    await expect(page.getByText("Browser E2E QA simulated visit").first()).toBeVisible();
    await page.getByPlaceholder(/Reviewer note/i).first().fill("Playwright QA approved");
    await page.getByRole("button", { name: "Approve Visit" }).first().click();
    await expect(page.getByText(/APPROVED/).first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "12c-manager-reviews.png"), fullPage: true });

    await page.getByRole("link", { name: "Follow-ups" }).click();
    await expect(page).toHaveURL(/\/manager\/follow-ups$/);
    await expect(page.getByText(/Sri Krishna Electronics/).first()).toBeVisible();

    await page.getByRole("link", { name: "Data Quality" }).click();
    await expect(page).toHaveURL(/\/manager\/data-quality$/);
    await expect(page.getByText("bdms.csv").first()).toBeVisible();
    await expect(page.getByText("Not supplied").first()).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS_DIR, "12d-manager-data-quality.png"), fullPage: true });

    // Final assertions for runtime cleanliness
    expect(pageErrors, `Page errors: ${pageErrors.join(" | ")}`).toEqual([]);
    expect(failedResponses, `Failed HTTP responses: ${failedResponses.join(" | ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  });
});
