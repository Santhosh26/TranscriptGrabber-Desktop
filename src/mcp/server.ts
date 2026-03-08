#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { extractVideoId, getVideoInfo, fetchTranscriptText } from '../main/services/youtube';
import { formatTranscript } from '../main/services/parser';
import type { TranscriptSegment } from '../shared/types';
import Database from 'better-sqlite3';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';

// ---------------------------------------------------------------------------
// SQLite helper — connects to the same DB as the Electron app (read-only)
// ---------------------------------------------------------------------------

function getUserDataPath(): string {
  switch (process.platform) {
    case 'win32':
      return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'),
        'transcript-grabber-desktop');
    case 'darwin':
      return path.join(os.homedir(), 'Library', 'Application Support',
        'transcript-grabber-desktop');
    default:
      return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'),
        'transcript-grabber-desktop');
  }
}

function getDb(): Database.Database | null {
  const dbPath = path.join(getUserDataPath(), 'transcripts.db');
  if (!fs.existsSync(dbPath)) return null;
  try {
    const db = new Database(dbPath, { readonly: true });
    db.pragma('journal_mode = WAL');
    return db;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// MCP Server
// ---------------------------------------------------------------------------

const server = new McpServer({
  name: 'transcript-grabber',
  version: '1.0.0',
});

// Tool: get_transcript
server.tool(
  'get_transcript',
  'Fetch the transcript/captions of a YouTube video. Returns the full transcript text with video metadata. Runs on the local machine to bypass YouTube IP restrictions.',
  {
    url: z.string().describe('YouTube video URL or video ID'),
    language: z.string().optional().describe('Language code (e.g. "en", "es"). Defaults to the first available track.'),
    format: z.enum(['plain', 'timestamped', 'srt']).optional().describe('Output format. plain = text only, timestamped = [MM:SS] prefix, srt = SubRip subtitle format. Defaults to timestamped.'),
  },
  async ({ url, language, format }) => {
    const videoId = extractVideoId(url);
    if (!videoId) {
      return { content: [{ type: 'text' as const, text: 'Error: Invalid YouTube URL or video ID.' }] };
    }

    const validFormat = format || 'timestamped';

    try {
      // Check local cache first
      if (language) {
        const db = getDb();
        if (db) {
          try {
            const row = db.prepare(
              `SELECT segments_json, video_title, channel_name, duration_seconds, caption_type
               FROM transcripts WHERE video_id = ? AND language_code = ?`
            ).get(videoId, language) as any;
            db.close();

            if (row) {
              const segments: TranscriptSegment[] = JSON.parse(row.segments_json);
              const formatted = formatTranscript(segments, validFormat);
              return {
                content: [{
                  type: 'text' as const,
                  text: `**${row.video_title}** by ${row.channel_name}\n` +
                    `Duration: ${formatDuration(row.duration_seconds)} | Captions: ${row.caption_type} | Language: ${language} | Source: cache\n\n` +
                    formatted,
                }],
              };
            }
          } catch {
            try { db.close(); } catch {}
          }
        }
      }

      // Fetch from YouTube
      const videoInfo = await getVideoInfo(videoId);

      let selectedTrack = videoInfo.captionTracks[0];
      if (language) {
        const requested = videoInfo.captionTracks.find(t => t.languageCode === language);
        if (requested) selectedTrack = requested;
      }

      const segments = await fetchTranscriptText(selectedTrack, videoId, videoInfo.apiKey);
      if (segments.length === 0) {
        return { content: [{ type: 'text' as const, text: 'Error: Transcript is empty.' }] };
      }

      const captionType = selectedTrack.kind === 'asr' ? 'auto-generated' : 'manual';
      const formatted = formatTranscript(segments, validFormat);

      const availableLangs = videoInfo.captionTracks
        .map(t => `${t.languageCode} (${t.languageName}${t.kind === 'asr' ? ', auto' : ''})`)
        .join(', ');

      return {
        content: [{
          type: 'text' as const,
          text: `**${videoInfo.title}** by ${videoInfo.channelName}\n` +
            `Duration: ${formatDuration(videoInfo.durationSeconds)} | Captions: ${captionType} | Language: ${selectedTrack.languageCode}\n` +
            `Available languages: ${availableLangs}\n\n` +
            formatted,
        }],
      };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }] };
    }
  }
);

// Tool: list_languages
server.tool(
  'list_languages',
  'List available caption/subtitle languages for a YouTube video.',
  {
    url: z.string().describe('YouTube video URL or video ID'),
  },
  async ({ url }) => {
    const videoId = extractVideoId(url);
    if (!videoId) {
      return { content: [{ type: 'text' as const, text: 'Error: Invalid YouTube URL or video ID.' }] };
    }

    try {
      const videoInfo = await getVideoInfo(videoId);
      const lines = videoInfo.captionTracks.map(t =>
        `- **${t.languageCode}**: ${t.languageName}${t.kind === 'asr' ? ' (auto-generated)' : ' (manual)'}`
      );

      return {
        content: [{
          type: 'text' as const,
          text: `**${videoInfo.title}** by ${videoInfo.channelName}\n` +
            `Duration: ${formatDuration(videoInfo.durationSeconds)}\n\n` +
            `Available languages:\n${lines.join('\n')}`,
        }],
      };
    } catch (err: any) {
      return { content: [{ type: 'text' as const, text: `Error: ${err.message}` }] };
    }
  }
);

// Tool: search_history
server.tool(
  'search_history',
  'Search previously fetched transcripts stored locally. Uses full-text search across video titles, channel names, and transcript content.',
  {
    query: z.string().describe('Search query'),
  },
  async ({ query }) => {
    const db = getDb();
    if (!db) {
      return { content: [{ type: 'text' as const, text: 'No local transcript database found. Fetch some transcripts with the desktop app first.' }] };
    }

    try {
      const rows = db.prepare(
        `SELECT t.video_id, t.video_title, t.channel_name, t.language_code,
                t.caption_type, t.duration_seconds, t.segment_count, t.fetched_at
         FROM transcripts t
         JOIN transcripts_fts fts ON t.rowid = fts.rowid
         WHERE transcripts_fts MATCH ?
         ORDER BY t.fetched_at DESC
         LIMIT 20`
      ).all(query) as any[];
      db.close();

      if (rows.length === 0) {
        return { content: [{ type: 'text' as const, text: `No transcripts found matching "${query}".` }] };
      }

      const lines = rows.map(r =>
        `- **${r.video_title}** by ${r.channel_name} [${r.language_code}, ${r.caption_type}] — ` +
        `${r.segment_count} segments, ${formatDuration(r.duration_seconds)} — fetched ${r.fetched_at}\n` +
        `  Video ID: ${r.video_id}`
      );

      return {
        content: [{
          type: 'text' as const,
          text: `Found ${rows.length} transcript(s) matching "${query}":\n\n${lines.join('\n\n')}`,
        }],
      };
    } catch (err: any) {
      try { db.close(); } catch {}
      return { content: [{ type: 'text' as const, text: `Error searching history: ${err.message}` }] };
    }
  }
);

// Tool: list_history
server.tool(
  'list_history',
  'List recently fetched transcripts from the local cache.',
  {
    limit: z.number().min(1).max(100).optional().describe('Number of entries to return (default 20)'),
  },
  async ({ limit }) => {
    const db = getDb();
    if (!db) {
      return { content: [{ type: 'text' as const, text: 'No local transcript database found. Fetch some transcripts with the desktop app first.' }] };
    }

    try {
      const rows = db.prepare(
        `SELECT video_id, video_title, channel_name, language_code,
                caption_type, duration_seconds, segment_count, fetched_at
         FROM transcripts
         ORDER BY fetched_at DESC
         LIMIT ?`
      ).all(limit || 20) as any[];
      db.close();

      if (rows.length === 0) {
        return { content: [{ type: 'text' as const, text: 'No transcripts in history yet.' }] };
      }

      const lines = rows.map(r =>
        `- **${r.video_title}** by ${r.channel_name} [${r.language_code}, ${r.caption_type}] — ` +
        `${r.segment_count} segments, ${formatDuration(r.duration_seconds)} — fetched ${r.fetched_at}\n` +
        `  Video ID: ${r.video_id}`
      );

      return {
        content: [{
          type: 'text' as const,
          text: `${rows.length} transcript(s) in history:\n\n${lines.join('\n\n')}`,
        }],
      };
    } catch (err: any) {
      try { db.close(); } catch {}
      return { content: [{ type: 'text' as const, text: `Error listing history: ${err.message}` }] };
    }
  }
);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('MCP server failed to start:', err);
  process.exit(1);
});
