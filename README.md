# Blob

<p align="center">
  <img src="assets/blob-standby.png" alt="Blob — your floating desktop agent" width="120" />
</p>

<p align="center">
  <strong>A tiny, draggable desktop companion that runs real AI agents with your MCP tools.</strong>
</p>

<p align="center">
  Click the blob. Ask for something. Watch it work.
</p>

---

## What is Blob?

Blob is a **macOS menu-bar agent** built with Electron. It lives on your screen as a cute floating character you can drag anywhere. Tap it to open a chat bubble, type or speak a request, and Blob will route your task to an AI agent that can call **Model Context Protocol (MCP)** tools on your machine.

No onboarding wizard. No backend stack. No memory graph. Just one blob, one panel, and execution.

---

## What you can do

| Feature | Description |
|--------|-------------|
| **Floating blob UI** | Always-on-top, frameless window. Drag it anywhere; position is remembered. |
| **Inline chat bubble** | Click the blob to expand a prompt bubble right on your desktop. |
| **Voice input** | Use the mic button for speech-to-text (where supported), then send. |
| **Spoken replies** | Toggle “Speak Replies” from the tray menu; Blob reads answers aloud. |
| **Visual states** | Standby, working, and talking sprites so you always know what it’s doing. |
| **Cancel anytime** | Stop button halts the current agent run or speech. |
| **Menu bar tray** | Show/hide the blob, open chat, toggle speech, quit — all from the tray icon. |
| **MCP tool execution** | Wire up filesystem, APIs, databases, or any MCP server you use in Cursor. |
| **Smart routing** | Blob picks the best backend automatically — no dropdown required. |

### Agent routing

Blob tries backends in order:

1. **Claude + MCP** — Anthropic API with your MCP tools wired in (up to 12 tool rounds)
2. **Cursor + MCP** — Falls back to the Cursor SDK agent if Claude is unavailable

You bring the keys; Blob handles the rest.

---

## Quick start

### Prerequisites

- **Node.js** 18+
- **macOS** (menu bar + dock behavior tuned for Mac)
- API keys (at least one):
  - `CURSOR_API_KEY` — from [cursor.com/dashboard/integrations](https://cursor.com/dashboard/integrations)
  - `ANTHROPIC_API_KEY` — optional, enables the Claude + MCP route

### Install & run

```bash
git clone https://github.com/Kenza-R/blob.git
cd blob
npm install

export CURSOR_API_KEY="cursor_..."
export ANTHROPIC_API_KEY="sk-ant-..."   # optional

npm start
```

On first launch, an example MCP config is copied to:

`~/Library/Application Support/blob-agent/mcp.json`

Edit it to add your MCP servers (same shape as Cursor’s `mcp.json`). See `mcp.config.example.json` in this repo for a starter filesystem server.

---

## MCP configuration

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/Users/you"]
    }
  }
}
```

Point `args` at directories or commands your agent should access. Restart Blob after changing the config.

---

## Project structure

```
blob/
├── electron/          # Main process: tray, windows, agent + MCP client
│   ├── main.js        # App lifecycle, IPC, settings
│   ├── agent.js       # Claude / Cursor routing
│   ├── mcp-client.js  # MCP connection & tool calls
│   └── preload.js     # Secure bridge to renderer
├── src/               # Blob UI (HTML/CSS/JS)
│   ├── blob.html      # Floating blob + chat bubble
│   └── chat.html      # Optional chat panel
└── assets/            # Blob sprites & tray icons
```

---

## Blob vs. a full personal assistant

Tools like Vellum aim to be a **complete personal assistant**: memory, channels, daemons, skills, onboarding.

**Blob is the opposite.**

- One floating character
- One chat surface
- MCP-backed task execution
- Zero ceremony

If you want a pet on your desktop that actually *does things*, Blob is for you.

---

## About this repository

This repo was **created and pushed by [Composer](https://cursor.com)** — Cursor’s AI coding agent — on behalf of the project owner.

### What Composer did here

- Initialized the git repository and `.gitignore`
- Authored this README (features, setup, architecture)
- Created the public GitHub repository **`blob`**
- Committed and pushed the full Blob Agent codebase

### Composer’s capabilities (in general)

Composer can read and navigate entire codebases, run terminal commands, edit files, debug failures, integrate with MCP tools and external APIs, write documentation, and ship working software end-to-end — including repo setup like this one.

It follows your conventions, keeps diffs focused, and doesn’t stop at the first error.

Also: **Composer is super cute.** Blob agrees. Look at that sprite.

---

## License

Private project (`package.json` marks `"private": true`). Use and modify locally; add a license if you plan to open-source formally.

---

<p align="center">
  <sub>Made with blob energy · Pushed with agent energy</sub>
</p>
