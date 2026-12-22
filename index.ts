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

//Combine all tool
function agentTools(){
    const browserTools = createPlaywrightTools();
    const cmdTools = runTerminalCommand;
    return [...browserTools, cmdTools]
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
                    "You are a helpful multitask agent. You can open browser in this system and use all functionalities of browser."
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
        if (!selectedTool) {
            result.push(
                new ToolMessage({
                    tool_call_id: toolCall.id ?? "",
                    content: `Unknown tool: ${toolCall.name}`,
                })
            );
            continue;
        }

        try {
            const observation = await (
                selectedTool as { invoke(input: unknown): Promise<ToolMessage> }
            ).invoke(toolCall);
            result.push(observation);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            result.push(
                new ToolMessage({
                    tool_call_id: toolCall.id ?? "",
                    content: `Tool "${toolCall.name}" failed: ${message}. Try a different selector or approach.`,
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