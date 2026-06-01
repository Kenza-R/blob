const { Agent, CursorAgentError } = require("@cursor/sdk");
const {
  connectMcpServers,
  listToolEntries,
  closeMcpServers,
  callMcpTool,
} = require("./mcp-client");

const CLAUDE_MODEL = "claude-sonnet-4-20250514";
const MAX_TOOL_ROUNDS = 12;

function toMcpServers(config) {
  const servers = config?.mcpServers || {};
  return Object.entries(servers).map(([name, server]) => {
    if (server.url) {
      return {
        name,
        transport: "http",
        url: server.url,
        headers: server.headers,
      };
    }
    return {
      name,
      transport: "stdio",
      command: server.command,
      args: server.args || [],
      env: server.env,
    };
  });
}

function extractText(content) {
  return (content || [])
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const err = new Error("Cancelled");
    err.name = "AbortError";
    throw err;
  }
}

async function anthropicRequest(apiKey, body, signal) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const text = await response.text();
    return { ok: false, error: `Claude API error (${response.status}): ${text}` };
  }

  return { ok: true, data: await response.json() };
}

async function runClaudeWithMcp(prompt, mcpConfig, options = {}) {
  const { signal } = options;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error: "Set ANTHROPIC_API_KEY in your environment.",
    };
  }

  let connected = [];
  try {
    connected = await connectMcpServers(mcpConfig);
    const toolEntries = await listToolEntries(connected);
    const tools = toolEntries.map((entry) => entry.anthropic);
    const messages = [{ role: "user", content: prompt }];

    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      throwIfAborted(signal);

      const payload = {
        model: CLAUDE_MODEL,
        max_tokens: 4096,
        messages,
      };
      if (tools.length) payload.tools = tools;

      const result = await anthropicRequest(apiKey, payload, signal);
      if (!result.ok) return result;

      const data = result.data;
      const text = extractText(data.content);

      if (data.stop_reason !== "tool_use") {
        return {
          ok: true,
          text: text || "(done, no text output)",
          provider: "claude",
          mcpTools: tools.length,
        };
      }

      messages.push({ role: "assistant", content: data.content });

      const toolResults = [];
      for (const block of data.content) {
        throwIfAborted(signal);
        if (block.type !== "tool_use") continue;

        const entry = toolEntries.find((t) => t.anthropic.name === block.name);
        let content;
        try {
          if (!entry) throw new Error(`Unknown tool: ${block.name}`);
          content = await callMcpTool(entry, block.input || {});
        } catch (err) {
          content = `Error: ${err.message}`;
        }

        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content,
        });
      }

      messages.push({ role: "user", content: toolResults });
    }

    return { ok: false, error: "Claude hit max tool rounds" };
  } catch (err) {
    if (signal?.aborted || err.name === "AbortError") {
      return { ok: false, cancelled: true };
    }
    return { ok: false, error: String(err) };
  } finally {
    await closeMcpServers(connected);
  }
}

async function runCursorPrompt(prompt, mcpConfig, options = {}) {
  const { signal, onCursorRun } = options;
  const apiKey = process.env.CURSOR_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      error:
        "Set CURSOR_API_KEY in your environment. Get one at cursor.com/dashboard/integrations",
    };
  }

  const mcpServers = toMcpServers(mcpConfig);
  const chunks = [];

  try {
    const agent = await Agent.create({
      apiKey,
      model: { id: "composer-2.5" },
      local: { cwd: process.env.HOME || process.cwd(), settingSources: [] },
      mcpServers: mcpServers.length ? mcpServers : undefined,
    });

    try {
      const run = await agent.send(prompt);
      onCursorRun?.(run);

      for await (const event of run.stream()) {
        if (signal?.aborted) {
          await run.cancel();
          return { ok: false, cancelled: true };
        }
        if (event.type === "assistant") {
          for (const block of event.message.content) {
            if (block.type === "text") chunks.push(block.text);
          }
        }
      }

      if (signal?.aborted) {
        await run.cancel();
        return { ok: false, cancelled: true };
      }

      const result = await run.wait();
      if (result.status === "cancelled") {
        return { ok: false, cancelled: true };
      }
      if (result.status === "error") {
        return { ok: false, error: "Agent run failed", runId: result.id };
      }

      return {
        ok: true,
        text: chunks.join("") || "(done, no text output)",
        runId: result.id,
        provider: "cursor",
      };
    } finally {
      await agent[Symbol.asyncDispose]?.();
    }
  } catch (err) {
    if (signal?.aborted || err.name === "AbortError") {
      return { ok: false, cancelled: true };
    }
    if (err instanceof CursorAgentError) {
      return { ok: false, error: err.message };
    }
    return { ok: false, error: String(err) };
  }
}

async function runAgentPrompt(prompt, mcpConfig, options = {}) {
  const { signal } = options;
  throwIfAborted(signal);

  const hasClaude = Boolean(process.env.ANTHROPIC_API_KEY);
  const hasCursor = Boolean(process.env.CURSOR_API_KEY);

  if (hasClaude) {
    const claudeResult = await runClaudeWithMcp(prompt, mcpConfig, options);
    if (claudeResult.ok || claudeResult.cancelled) return claudeResult;

    if (hasCursor) {
      throwIfAborted(signal);
      const cursorResult = await runCursorPrompt(prompt, mcpConfig, options);
      if (cursorResult.ok) {
        return { ...cursorResult, fallback: true };
      }
      if (cursorResult.cancelled) return cursorResult;
    }
    return claudeResult;
  }

  if (hasCursor) {
    return runCursorPrompt(prompt, mcpConfig, options);
  }

  return {
    ok: false,
    error: "Set ANTHROPIC_API_KEY and/or CURSOR_API_KEY in your environment.",
  };
}

module.exports = { runAgentPrompt };
