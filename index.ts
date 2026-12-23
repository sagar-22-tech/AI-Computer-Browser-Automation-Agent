import { ChatGoogle } from "@langchain/google";
import { createPlaywrightTools } from "./tools/browser.ts";
import { getUserInput } from "./tools/user_input.ts";
import { config } from "dotenv";
import {
    MessagesValue,
    ReducedValue,
    StateSchema,
    type ConditionalEdgeRouter,
    type GraphNode,
    END,
    StateGraph,
    START,
    MemorySaver,
} from "@langchain/langgraph";
import { z } from "zod";
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "langchain";
import { runTerminalCommand } from "./tools/terminal.ts";

config();

const model = new ChatGoogle("gemini-2.5-flash");

// Combine all tools
function agentTools() {
    const browserTools = createPlaywrightTools();
    const cmdTools = runTerminalCommand;
    return [...browserTools, cmdTools];
}

const tools = agentTools();
const toolsByName = Object.fromEntries(
    tools.map((tool) => [tool.name, tool])
);
const Tools = Object.values(toolsByName);
const modelWithTools = model.bindTools(Tools);

const MessageState = new StateSchema({
    messages: MessagesValue,
    llmCalls: new ReducedValue(
        z.number().default(0),
        { reducer: (x, y) => x + y }
    ),
});

const llmCall: GraphNode<typeof MessageState> = async (state) => {
    return {
        messages: [
            await modelWithTools.invoke([
                new SystemMessage(
                    "You are a helpful multitask agent running on Linux. " +
                    "You can control a web browser using the provided browser tools, and run local terminal commands via `run_terminal_command`. " +
                    "Never use osascript (this is Linux, not macOS). " +
                    "Never simulate, fake, or mock an action with a script if the real action fails. " +
                    "If you lack a tool (such as clicking or typing) to complete a task, tell the user honestly what is missing."
                ),
                ...state.messages,
            ]),
        ],
        llmCalls: 1,
    };
};

const toolNode: GraphNode<typeof MessageState> = async (state) => {
    const lastMessage = state.messages.at(-1);
    if (lastMessage == null || !AIMessage.isInstance(lastMessage)) {
        return { messages: [] };
    }

    const result: ToolMessage[] = [];
    for (const toolCall of lastMessage.tool_calls ?? []) {
        const selectedTool = toolsByName[toolCall.name];
        console.log(`[tool] ${toolCall.name}`, JSON.stringify(toolCall.args));

        if (!selectedTool) {
            result.push(
                new ToolMessage({
                    tool_call_id: toolCall.id ?? "",
                    content: `Unknown tool: ${toolCall.name}. Do not call this tool again.`,
                })
            );
            continue;
        }

        try {
            const observation = await (
                selectedTool as { invoke(input: unknown): Promise<unknown> }
            ).invoke(toolCall);

            let toolMessage: ToolMessage;
            if (observation instanceof ToolMessage) {
                toolMessage = observation;
            } else {
                toolMessage = new ToolMessage({
                    tool_call_id: toolCall.id ?? "",
                    content:
                        typeof observation === "string"
                            ? observation
                            : JSON.stringify(observation),
                });
            }

            console.log(`[tool result] ${toolCall.name}:`, toolMessage.content);
            result.push(toolMessage);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            console.error(`[tool error] ${toolCall.name}:`, message);
            result.push(
                new ToolMessage({
                    tool_call_id: toolCall.id ?? "",
                    content: `Tool "${toolCall.name}" failed: ${message}. Do not retry the exact same action. If you have already failed twice on this step, stop and report the error to the user.`,
                })
            );
        }
    }
    return { messages: result };
};

const shouldContinue: ConditionalEdgeRouter<{
    InputSchema: typeof MessageState;
    Nodes: "toolNode";
}> = (state) => {
    const lastMessage = state.messages.at(-1);
    if (!lastMessage || !AIMessage.isInstance(lastMessage)) {
        return END;
    }

    if (lastMessage.tool_calls?.length) {
        return "toolNode";
    }

    return END;
};

const checkpointer = new MemorySaver();

const agent = new StateGraph(MessageState)
    .addNode("llmCall", llmCall)
    .addNode("toolNode", toolNode)
    .addEdge(START, "llmCall")
    .addConditionalEdges("llmCall", shouldContinue, ["toolNode", END])
    .addEdge("toolNode", "llmCall")
    .compile({ checkpointer });

const threadConfig = {
    configurable: { thread_id: "browser-session-1" },
    recursionLimit: 100,
};

while (true) {
    const query: string = await getUserInput();
    const normalized = query.trim().toLowerCase();

    if (normalized === "exit" || normalized === "quit") {
        console.log("Exiting agent...");
        break;
    }

    if (!normalized) {
        continue;
    }

    const result = await agent.invoke(
        { messages: [new HumanMessage(query)] },
        threadConfig
    );

    const lastMessage = result.messages.at(-1);
    if (lastMessage) {
        console.log(`\n[AI]: ${lastMessage.text}\n`);
    }
}