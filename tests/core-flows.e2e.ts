import { expect, test, type Page } from "@playwright/test";
import { handleMissingProviderSetup } from "./domain-overview-test-utils";

const PAGES = [
  "",
  "/work",
  "/keywords",
  "/saved",
  "/audit",
  "/rank-tracking",
  "/settings",
];

async function openDefaultProject(page: Page) {
  await page.goto("/app");
  await page.waitForURL(/\/p\/[^/]+\/?$/);
  return page.url().replace(/\/$/, "");
}

/** Uncaught exceptions and server errors seen while the test runs. */
function watchForFailures(page: Page) {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
  page.on("response", (response) => {
    if (response.status() >= 500)
      failures.push(`${response.status()} ${response.url()}`);
  });
  return failures;
}

async function expectNoSidewaysScroll(page: Page, label: string) {
  // The shell clips the document, so overflow shows up in the page's own
  // scroll containers. Tables scroll inside their own boxes and don't count.
  const overflow = await page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLElement>(
        "#main-content, #main-content .page-pad",
      ),
    ].map((element) => element.scrollWidth - element.clientWidth),
  );
  expect(
    Math.max(...overflow),
    `${label} scrolls sideways`,
  ).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  await handleMissingProviderSetup(page);
});

for (const viewport of [
  { width: 1400, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`main pages load cleanly at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const failures = watchForFailures(page);
    const projectUrl = await openDefaultProject(page);
    for (const path of PAGES) {
      await page.goto(projectUrl + path);
      await expect(page.locator("main h1").first()).toBeVisible();
      await expectNoSidewaysScroll(page, path || "home");
    }
    expect(failures).toEqual([]);
  });
}

test("Back returns to the page before the /app redirect", async ({ page }) => {
  const projectUrl = await openDefaultProject(page);
  await page.goto(`${projectUrl}/work`);
  await page.goto("/app");
  await page.waitForURL(/\/p\/[^/]+\/?$/);
  await page.goBack();
  await expect(page).toHaveURL(`${projectUrl}/work`);
});

test("project settings keep a rejected domain and say why", async ({
  page,
}) => {
  const name = `e2e project ${Date.now()}`;
  await page.goto("/projects");
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForURL(/\/p\/[^/]+\/?$/);

  await page.goto(`${page.url().replace(/\/$/, "")}/settings`);
  const domain = page.getByLabel(/^Domain/);
  await domain.fill("not a domain!!");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByText("Enter a valid domain, like acme.com."),
  ).toBeVisible();
  await expect(domain).toHaveValue("not a domain!!");

  await page.getByRole("button", { name: "Archive project" }).click();
  await page.getByRole("button", { name: "Yes, archive project" }).click();
  await page.waitForURL(/\/p\/[^/]+\/?$/);
});

test("INC-024: rank tracking keeps primary action labels visible", async ({
  page,
}) => {
  const projectUrl = await openDefaultProject(page);
  await page.goto(`${projectUrl}/rank-tracking`);
  const button = page
    .getByRole("button", { name: "Add Domain", exact: true })
    .first();
  await expect(button).toBeVisible();
  const [label, background] = await button.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.color, style.backgroundColor];
  });
  expect(label).not.toBe(background);
});

test("audit scope follows a path and keeps an explicit selection", async ({
  page,
}) => {
  const projectUrl = await openDefaultProject(page);
  await page.goto(`${projectUrl}/audit`);
  const url = page.getByPlaceholder("https://example.com", { exact: true });
  await url.fill("https://example.org/blog");
  await expect(
    page.getByText("Crawl only /blog and its subpages."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Domain", exact: true }).click();
  await url.fill("https://example.org/docs");
  await expect(
    page.getByText("Crawl pages across the whole site."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Subfolder", exact: true }).click();
  await url.fill("https://example.org");
  await page.getByRole("button", { name: "Start Audit", exact: true }).click();
  await expect(
    page.getByText("Add a path to use Subfolder (e.g. example.com/blog)"),
  ).toBeVisible();
});

test("rank tracking names a duplicate domain", async ({ page }) => {
  const domain = `e2e-${Date.now()}.com`;
  const projectUrl = await openDefaultProject(page);
  const addDomain = async (value: string) => {
    await page.goto(`${projectUrl}/rank-tracking`);
    await page.getByRole("button", { name: "Add Domain" }).first().click();
    await page.getByLabel("Target Domain").fill(value);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Add Domain" })
      .click();
  };

  await addDomain(domain);
  await expect(page.getByText("Domain added for rank tracking")).toBeVisible();
  await addDomain(domain.toUpperCase());
  await expect(
    page.getByText(
      "This domain is already tracked for this country, city and language.",
    ),
  ).toBeVisible();
  // The dialog stays open with the domain, lowercased when the field blurred.
  await expect(page.getByLabel("Target Domain")).toHaveValue(domain);

  await page.goto(`${projectUrl}/rank-tracking`);
  await page.getByRole("button", { name: `Archive ${domain}` }).click();
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(page.getByRole("link", { name: `Open ${domain}` })).toHaveCount(
    0,
  );
});

test("INC-029: public docs include the article before and after hydration", async ({
  page,
}) => {
  const response = await page.goto("/docs/getting-started");
  expect(response?.status()).toBe(200);
  expect(await response?.text()).toContain("Create a project");
  await expect(
    page.getByRole("heading", { name: "2. Create a project" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Google Search Console", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Before you start" }),
  ).toBeVisible();
});
