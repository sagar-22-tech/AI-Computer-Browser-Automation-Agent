import { tool } from "@langchain/core/tools";
import { type Page } from "playwright";
import { z } from "zod";


export function createPlaywrightTools(page: Page) {
  const navigate = tool(
    async ({ url }) => {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      return `Navigated to ${page.url()} | Title: ${await page.title()}`;
    },
    {
      name: "navigate",
      description: "Open a URL in the browser.",
      schema: z.object({ url: z.string().url() }),
    }
  );

  const clickElement = tool(
    async ({ selector }) => {
      await page.locator(selector).first().click({ timeout: 5000 });
      return `Clicked element matching: ${selector}`;
    },
    {
      name: "click_element",
      description: "Click an element using a CSS or Playwright text selector (e.g., 'text=Sign In').",
      schema: z.object({ selector: z.string() }),
    }
  );

  const fillInput = tool(
    async ({ selector, value }) => {
      await page.locator(selector).first().fill(value);
      return `Filled ${selector} with "${value}"`;
    },
    {
      name: "fill_input",
      description: "Type text into an input field.",
      schema: z.object({
        selector: z.string(),
        value: z.string(),
      }),
    }
  );

  const getPageText = tool(
    async () => {
      const text = await page.innerText("body");
      // Truncate to avoid blowing up Gemini's context window
      return text.slice(0, 8000);
    },
    {
      name: "get_page_text",
      description: "Read visible text on the current webpage.",
      schema: z.object({}),
    }
  );

  return [navigate, clickElement, fillInput, getPageText];
}