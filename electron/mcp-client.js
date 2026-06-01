async function loadSdk() {
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import(
    "@modelcontextprotocol/sdk/client/stdio.js"
  );
  return { Client, StdioClientTransport };
}

function sanitizeToolName(serverName, toolName) {
  return `${serverName}__${toolName}`.replace(/[^a-zA-Z0-9_]/g, "_");
}

async function connectMcpServers(mcpConfig) {
  const { Client, StdioClientTransport } = await loadSdk();
  const servers = mcpConfig?.mcpServers || {};
  const connected = [];

  for (const [name, server] of Object.entries(servers)) {
    if (server.url || !server.command) continue;

    const transport = new StdioClientTransport({
      command: server.command,
      args: server.args || [],
      env: { ...process.env, ...(server.env || {}) },
    });

    const client = new Client(
      { name: "blob-agent", version: "0.1.0" },
      { capabilities: {} }
    );
    await client.connect(transport);
    connected.push({ name, client });
  }

  return connected;
}

async function listToolEntries(connected) {
  const entries = [];

  for (const { name, client } of connected) {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      entries.push({
        server: name,
        client,
        mcpName: tool.name,
        anthropic: {
          name: sanitizeToolName(name, tool.name),
          description: tool.description || tool.name,
          input_schema: tool.inputSchema || { type: "object", properties: {} },
        },
      });
    }
  }

  return entries;
}

async function closeMcpServers(connected) {
  await Promise.all(
    connected.map(async ({ client }) => {
      try {
        await client.close();
      } catch {
        /* ignore */
      }
    })
  );
}

async function callMcpTool(entry, input) {
  const result = await entry.client.callTool({
    name: entry.mcpName,
    arguments: input,
  });
  return JSON.stringify(result.content ?? result);
}

module.exports = {
  connectMcpServers,
  listToolEntries,
  closeMcpServers,
  callMcpTool,
};
