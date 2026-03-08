# TranscriptGrabber Desktop

A beautiful desktop app that extracts YouTube transcripts instantly. Runs on your local machine to bypass YouTube's IP restrictions that block cloud-hosted solutions.

Also includes an **MCP server** so AI assistants (Claude Desktop, Claude Code, OpenClaw) can fetch transcripts directly.

## Features

- Paste any YouTube URL and get the full transcript in seconds
- Multiple formats: plain text, timestamped, SRT subtitles
- Local SQLite caching with full-text search across all transcripts
- History sidebar with instant recall of past transcripts
- Batch processing: paste multiple URLs or a playlist link
- System tray integration with quick actions
- Drag & drop YouTube URLs onto the app window
- Native file export with save dialog (TXT, SRT, VTT)
- Clipboard monitoring for YouTube URLs
- Video thumbnails with clickable timestamp links
- Custom frameless window with dark theme
- MCP server for AI assistant integration

## Installation

### Download

Grab the latest release from the [Releases](../../releases) page:

| Platform | File | Description |
|----------|------|-------------|
| Windows  | `TranscriptGrabber Setup 1.0.0.exe` | Installer (recommended) |
| Windows  | `TranscriptGrabber 1.0.0.exe` | Portable (no install needed) |

### Build from Source

```bash
git clone <repo-url>
cd TranscriptGrabber-Desktop
npm install
npm run build:win     # Windows installer + portable
npm run build:mac     # macOS DMG + zip
npm run build:linux   # Linux AppImage + deb
```

## Usage

1. Launch TranscriptGrabber
2. Paste a YouTube URL into the input field
3. Click "Grab Transcript" or press Enter
4. Switch between Plain, Timestamped, and SRT formats
5. Copy to clipboard or save to file with Ctrl+S

### Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+H` | Toggle history sidebar |
| `Ctrl+S` | Save transcript to file |
| `Ctrl+F` | Search within transcript |
| `Ctrl+R` | Re-fetch (bypass cache) |

## MCP Server

TranscriptGrabber includes an MCP (Model Context Protocol) server that lets AI assistants fetch YouTube transcripts through your local machine.

### Available Tools

| Tool | Description |
|------|-------------|
| `get_transcript` | Fetch transcript for a YouTube URL. Supports language selection and format (plain/timestamped/srt). |
| `list_languages` | List available caption languages for a video. |
| `search_history` | Full-text search across locally cached transcripts. |
| `list_history` | List recently fetched transcripts from cache. |

### Setup for Claude Code

```bash
claude mcp add transcript-grabber -- node /path/to/TranscriptGrabber-Desktop/dist/mcp/server.js
```

### Setup for Claude Desktop

Add to your `claude_desktop_config.json` (Settings > Developer > Edit Config):

```json
{
  "mcpServers": {
    "transcript-grabber": {
      "command": "node",
      "args": ["/path/to/TranscriptGrabber-Desktop/dist/mcp/server.js"]
    }
  }
}
```

### Setup for OpenClaw

Add to your MCP servers configuration:

```json
{
  "command": "node",
  "args": ["/path/to/TranscriptGrabber-Desktop/dist/mcp/server.js"]
}
```

> **Note:** The MCP server requires Node.js 18+ installed. It reuses the same YouTube fetching logic and local SQLite cache as the desktop app.

### MCP Example

Once configured, you can ask your AI assistant:

- "Get the transcript for this YouTube video: https://youtube.com/watch?v=..."
- "What languages are available for this video?"
- "Search my transcript history for 'machine learning'"

## Development

```bash
npm run dev          # Compile TypeScript and launch the app
npm run build:ts     # Compile TypeScript only
npm run mcp          # Run MCP server standalone
npm run start        # Same as dev
```

### Project Structure

```
src/
  main/                 # Electron main process (TypeScript)
    main.ts             # App entry, window creation
    preload.ts          # contextBridge API for renderer
    ipc-handlers.ts     # IPC handler registration
    tray.ts             # System tray
    services/
      youtube.ts        # YouTube transcript fetching
      parser.ts         # Format: plain, timestamped, SRT
      storage.ts        # SQLite cache and history
  mcp/
    server.ts           # MCP server (standalone, no Electron dependency)
  renderer/             # Electron renderer (vanilla HTML/CSS/JS)
    index.html
    style.css
    app.js
  shared/
    types.ts            # Shared TypeScript interfaces
```

## Tech Stack

- **Electron** — Desktop shell (Chromium + Node.js)
- **TypeScript** — Main process and MCP server
- **better-sqlite3** — Local SQLite for caching and history (with FTS5 full-text search)
- **@modelcontextprotocol/sdk** — MCP server implementation
- **electron-builder** — Packaging and distribution

## License

MIT
