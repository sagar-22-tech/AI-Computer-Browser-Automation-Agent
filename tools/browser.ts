
import { tool } from "@langchain/core/tools";
import { chromium, type Browser, type Page } from "playwright";
import { z } from "zod";

export function createPlaywrightTools() {
    let browser: Browser | null = null;
    let page: Page | null = null;

    const openBrowser = tool(
        async () => {
            if (page && !page.isClosed()) {
                return `Browser is already ready.
Current URL: ${page.url()}`;
            }

            console.log("Connecting to your personal Chrome...");

            browser = await chromium.connectOverCDP(
                "extension://chrome",
                {
                    timeout: 120_000,
                    headers: {
                        "x-playwright-extension-token":
                            process.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN!,
                        "x-playwright-extension-client-name":
                            "LangGraph AI Browser Agent",
                    },
                }
            );

            const context = browser.contexts()[0];

            if (!context) {
                throw new Error("No Chrome context available");
            }

            page = await context.newPage();

            console.log("New Chrome tab created!");

            return `Successfully connected to personal Chrome.
A new tab is ready.
Current URL: ${page.url()}`;
        },
        {
            name: "open_browser",
            description:
                "Connect to the user's personal Chrome and open a new tab. Call this before any browser operation.",
            schema: z.object({}),
        }
    );

    const navigate = tool(
        async ({ url }) => {
            if (!page || page.isClosed()) {
                return "Browser not ready. Call open_browser first.";
            }

            await page.goto(url, {
                waitUntil: "domcontentloaded",
                timeout: 30000,
            });

            return `Navigated to ${page.url()}
Title: ${await page.title()}`;
        },
        {
            name: "navigate",
            description:
                "Navigate the currently connected Chrome tab to a URL.",
            schema: z.object({
                url: z.string().url(),
            }),
        }
    );

    const clickElement = tool(
        async ({ selector }) => {
            if (!page || page.isClosed()) {
                return "Browser not ready. Call open_browser first.";
            }

            await page.locator(selector).first().click({
                timeout: 10000,
            });

            return `Clicked element: ${selector}`;
        },
        {
            name: "click_element",
            description:
                "Click an element on the current webpage using CSS or Playwright selectors.",
            schema: z.object({
                selector: z.string(),
            }),
        }
    );

    const fillInput = tool(
        async ({ selector, value }) => {
            if (!page || page.isClosed()) {
                return "Browser not ready. Call open_browser first.";
            }

            await page.locator(selector).first().fill(value, {
                timeout: 10000,
            });

            return `Filled ${selector} with "${value}"`;
        },
        {
            name: "fill_input",
            description:
                "Fill an input field on the current webpage.",
            schema: z.object({
                selector: z.string(),
                value: z.string(),
            }),
        }
    );

    const getPageText = tool(
        async () => {
            if (!page || page.isClosed()) {
                return "Browser not ready. Call open_browser first.";
            }

            const text = await page.locator("body").innerText();

            return text.slice(0, 8000);
        },
        {
            name: "get_page_text",
            description:
                "Extract visible text from the currently open webpage.",
            schema: z.object({}),
        }
    );
    const pressKey = tool(
        async ({ key }) => {
            if (!page || page.isClosed()) {
                return "Browser not ready. Call open_browser first.";
            }

            await page.keyboard.press(key);
            return `Pressed key: ${key}`;
        },
        {
            name: "press_key",
            description: "Press a keyboard key on the current page (e.g., Enter, Escape, ArrowUp).",
            schema: z.object({
                key: z.string(),
            }),
        }
    );
    const typeAndSendTool = tool(
        async ({ selector, text, pressEnter = true }) => {
            const activePage = page;
            if (!activePage || activePage.isClosed()) {
                return "Browser not ready. Call open_browser first.";
            }

            const locator = activePage.locator(selector).first();
            await locator.waitFor({ state: "visible", timeout: 10000 });
            await locator.click();
            await locator.fill(text);
            if (pressEnter) {
                await locator.press("Enter");
            }
            return `Typed "${text}" into ${selector}${pressEnter ? " and pressed Enter" : ""}.`;
        },
        {
            name: "type_text",
            description:
                "Types text into an input or textarea on the current webpage and optionally presses Enter. " +
                "For ChatGPT, the prompt input selector is usually '#prompt-textarea'.",
            schema: z.object({
                selector: z.string().describe("CSS selector for the input/textarea"),
                text: z.string().describe("Text to type"),
                pressEnter: z.boolean().optional().default(true),
            }),
        }
    );

    const waitTool = tool(
        async ({ seconds }) => {
            await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
            return `Waited ${seconds} seconds.`;
        },
        {
            name: "wait_seconds",
            description: "Waits for the specified number of seconds (e.g., to let a page or response load).",
            schema: z.object({
                seconds: z.number().min(1).max(60),
            }),
        }
    );

    return [
        openBrowser,
        navigate,
        clickElement,
        fillInput,
        getPageText,
        pressKey,
        typeAndSendTool,
        waitTool
    ];
}

