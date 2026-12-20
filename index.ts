
import { ChatGoogle } from "@langchain/google";
import { createPlaywrightTools } from "./tools/browser.ts";
import { getUserInput } from "./tools/user_input.ts";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { config } from "dotenv";

config();

async function main() {
    const llm = new ChatGoogle("gemini-2.5-flash");

    const tools = createPlaywrightTools();

    const agent = createReactAgent({
        llm,
        tools,
    });

    const query = await getUserInput();

    const result = await agent.invoke({
        messages: [
            {
                role: "user",
                content: `
You are an AI browser automation agent.

When a task requires browser interaction:
1. Call open_browser first.
2. Use navigate to open the required website.
3. Use get_page_text to inspect the page.
4. Use click_element and fill_input to interact.
5. Verify the result before finishing.

User task: ${query}
`,
            },
        ],
    });

    console.log("\n--- AGENT TRACE ---");

    for (const message of result.messages) {
        console.log("Type:", message.getType());
        console.log("Content:", message.content);

        if ("tool_calls" in message) {
            console.log("Tool calls:", message.tool_calls);
        }
    }
}

main().catch(console.error);
