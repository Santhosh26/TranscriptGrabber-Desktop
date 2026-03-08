import type { CaptionTrack, TranscriptSegment } from '../../shared/types';

// Default timeout for all YouTube HTTP requests (30 seconds)
const FETCH_TIMEOUT_MS = 30_000;

function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  return fetch(url, { ...init, signal: controller.signal })
    .catch((err) => {
      if (err.name === 'AbortError') {
        throw new Error('Request timed out — YouTube took too long to respond. Check your internet connection and try again.');
      }
      throw err;
    })
    .finally(() => clearTimeout(timer));
}

// User-Agent for watch page (desktop to get full metadata + captions)
const DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// ANDROID User-Agent for Innertube /player endpoint (bypasses POT requirement)
const ANDROID_USER_AGENT =
  'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip';

// Consent cookies to bypass EU consent screens that block page content
const CONSENT_COOKIES =
  'CONSENT=YES+cb.20210328-17-p0.en+FX+123; SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjMwODI5LjA3X3AxGgJlbiACGgYIgJnOlwY';

// ---------------------------------------------------------------------------
// Self-healing Innertube API Key Manager
// The API key is extracted fresh from YouTube pages. No hardcoded keys.
// If the cached key fails, it's invalidated and re-extracted on next request.
// ---------------------------------------------------------------------------

const API_KEY_PATTERNS = [
  /"INNERTUBE_API_KEY":\s*"([a-zA-Z0-9_-]+)"/,
  /"innertubeApiKey":\s*"([a-zA-Z0-9_-]+)"/,
  /ytcfg\.set\(\{[^}]*"INNERTUBE_API_KEY":\s*"([a-zA-Z0-9_-]+)"/,
];

let cachedApiKey: string | null = null;
let apiKeyFetchedAt = 0;
const API_KEY_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours

function extractApiKeyFromHtml(html: string): string | null {
  for (const pattern of API_KEY_PATTERNS) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  return null;
}

async function fetchApiKeyFromHomepage(): Promise<string | null> {
  try {
    const response = await fetchWithTimeout('https://www.youtube.com/', {
      headers: {
        'User-Agent': DESKTOP_USER_AGENT,
        'Accept-Language': 'en-US,en;q=0.9',
        'Cookie': CONSENT_COOKIES,
      },
    });
    if (!response.ok) return null;
    const html = await response.text();
    return extractApiKeyFromHtml(html);
  } catch {
    return null;
  }
}

function cacheApiKey(key: string): void {
  cachedApiKey = key;
  apiKeyFetchedAt = Date.now();
}

export function invalidateApiKey(): void {
  cachedApiKey = null;
  apiKeyFetchedAt = 0;
}

function getCachedApiKey(): string | null {
  if (!cachedApiKey) return null;
  if (Date.now() - apiKeyFetchedAt > API_KEY_MAX_AGE_MS) {
    cachedApiKey = null;
    return null;
  }
  return cachedApiKey;
}

/**
 * Extract a YouTube video ID from various URL formats.
 */
export function extractVideoId(input: string): string | null {
  try {
    const url = new URL(input);
    const hostname = url.hostname.replace('www.', '');

    if (hostname === 'youtube.com' || hostname === 'm.youtube.com') {
      if (url.pathname === '/watch') {
        return url.searchParams.get('v');
      }
      const pathMatch = url.pathname.match(/^\/(shorts|embed)\/([a-zA-Z0-9_-]{11})/);
      if (pathMatch) {
        return pathMatch[2];
      }
    }

    if (hostname === 'youtu.be') {
      const id = url.pathname.slice(1);
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) {
        return id;
      }
    }
  } catch {
    // Not a valid URL — check if it's a bare video ID
  }

  if (/^[a-zA-Z0-9_-]{11}$/.test(input.trim())) {
    return input.trim();
  }

  return null;
}

/**
 * Extract a JSON object from a string starting at the given brace position.
 * Uses brace counting while skipping string contents.
 */
function extractJsonObject(str: string, startIdx: number): string | null {
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];

    if (escape) { escape = false; continue; }
    if (ch === '\\' && inString) { escape = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;

    if (ch === '{') depth++;
    if (ch === '}') depth--;

    if (depth === 0) {
      return str.substring(startIdx, i + 1);
    }
  }

  return null;
}

/**
 * Fetch the watch page to extract video metadata, caption tracks, and API key.
 */
async function fetchWatchPageData(videoId: string): Promise<{
  title: string;
  channelName: string;
  durationSeconds: number;
  captionTracks: CaptionTrack[];
  apiKey: string;
}> {
  const response = await fetchWithTimeout(`https://www.youtube.com/watch?v=${videoId}`, {
    headers: {
      'User-Agent': DESKTOP_USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Cookie': CONSENT_COOKIES,
    },
  });

  if (!response.ok) {
    throw new Error(`YouTube returned ${response.status} for video page`);
  }

  const html = await response.text();

  const hasPlayerResponse = html.includes('ytInitialPlayerResponse');
  if (!hasPlayerResponse) {
    if (html.includes('accounts.google.com/ServiceLogin')) {
      throw new Error('YouTube is showing a login page — could not access video');
    }
    if (html.includes('consent.youtube.com') && !html.includes('ytInitialData')) {
      throw new Error('YouTube is showing a consent page — could not access video');
    }
    throw new Error('YouTube page did not contain expected player data — video may be unavailable or region-restricted');
  }

  let title = 'Unknown Title';
  let channelName = 'Unknown Channel';
  let durationSeconds = 0;
  let captionTracks: CaptionTrack[] = [];

  const marker = 'ytInitialPlayerResponse';
  const markerIdx = html.indexOf(marker);
  if (markerIdx === -1) {
    throw new Error('Could not find player response in YouTube page — video may be unavailable');
  }

  const braceStart = html.indexOf('{', markerIdx);
  if (braceStart === -1) {
    throw new Error('Could not parse player response from YouTube page');
  }

  const jsonStr = extractJsonObject(html, braceStart);
  if (!jsonStr) {
    throw new Error('Could not extract player response JSON from YouTube page');
  }

  let playerResponse: any;
  try {
    playerResponse = JSON.parse(jsonStr);
  } catch {
    throw new Error('Failed to parse YouTube player response JSON');
  }

  // Check playability status
  const status = playerResponse.playabilityStatus;
  if (status?.status === 'ERROR') {
    throw new Error(`Video unavailable: ${status.reason || 'unknown error'}`);
  }
  if (status?.status === 'LOGIN_REQUIRED') {
    throw new Error('Video is private or age-restricted — cannot fetch transcript');
  }
  if (status?.status === 'UNPLAYABLE') {
    throw new Error(`Video is unplayable: ${status.reason || 'unknown reason'}`);
  }

  // Extract video metadata
  const videoDetails = playerResponse.videoDetails || {};
  title = videoDetails.title || title;
  channelName = videoDetails.author || channelName;
  durationSeconds = parseInt(videoDetails.lengthSeconds || '0', 10);

  // Extract caption tracks
  const captionsData = playerResponse.captions?.playerCaptionsTracklistRenderer;
  if (!captionsData?.captionTracks?.length) {
    throw new Error('No captions available for this video');
  }

  captionTracks = captionsData.captionTracks.map((track: any) => ({
    baseUrl: track.baseUrl,
    languageCode: track.languageCode,
    languageName: track.name?.simpleText || track.name?.runs?.[0]?.text || track.languageCode,
    kind: track.kind || '',
  }));

  // Extract INNERTUBE_API_KEY — try cached, then watch page, then homepage
  let apiKey = getCachedApiKey();
  if (!apiKey) {
    apiKey = extractApiKeyFromHtml(html);
    if (apiKey) {
      cacheApiKey(apiKey);
    } else {
      // Watch page extraction failed — try YouTube homepage as fallback
      apiKey = await fetchApiKeyFromHomepage();
      if (apiKey) {
        cacheApiKey(apiKey);
      }
    }
  }

  if (!apiKey) {
    throw new Error('Could not extract YouTube API key — YouTube may have changed their page structure. Please update TranscriptGrabber to the latest version.');
  }

  return { title, channelName, durationSeconds, captionTracks, apiKey };
}

/**
 * Fetch video metadata and caption tracks.
 */
export async function getVideoInfo(videoId: string): Promise<{
  title: string;
  channelName: string;
  durationSeconds: number;
  captionTracks: CaptionTrack[];
  apiKey: string;
}> {
  return fetchWatchPageData(videoId);
}


/**
 * Fetch the transcript text for a caption track.
 *
 * Primary method: ANDROID /player endpoint to get fresh baseUrls (bypasses POT requirement),
 * then fetch XML from those baseUrls.
 * Fallback: use the baseUrl from the watch page (may need POT in some cases).
 */
export async function fetchTranscriptText(
  captionTrack: CaptionTrack,
  videoId?: string,
  apiKey?: string
): Promise<TranscriptSegment[]> {
  const errors: string[] = [];

  // Method 1: ANDROID /player endpoint -> baseUrl XML (most reliable, no POT needed)
  if (videoId && apiKey) {
    try {
      return await fetchViaAndroidPlayer(videoId, captionTrack.languageCode, apiKey);
    } catch (err: any) {
      errors.push(`android-player: ${err.message}`);

      // If the /player endpoint returned 403 or similar, the API key may be stale.
      // Invalidate it so the next getVideoInfo() call extracts a fresh one.
      if (err.message.includes('403') || err.message.includes('401')) {
        invalidateApiKey();
      }
    }
  }

  // Method 2: baseUrl from watch page (may fail due to POT requirement)
  try {
    return await fetchViaTimedtextXml(captionTrack);
  } catch (err: any) {
    errors.push(`timedtext-xml: ${err.message}`);
  }

  throw new Error(`All transcript fetch methods failed: ${errors.join('; ')}`);
}

/**
 * Fetch transcript via ANDROID Innertube /player endpoint.
 * The ANDROID client returns baseUrls that don't require POT tokens.
 */
async function fetchViaAndroidPlayer(
  videoId: string,
  lang: string,
  apiKey: string
): Promise<TranscriptSegment[]> {
  const response = await fetchWithTimeout(
    `https://www.youtube.com/youtubei/v1/player?key=${apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': ANDROID_USER_AGENT,
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
          },
        },
        videoId,
      }),
    }
  );

  if (!response.ok) {
    throw new Error(`ANDROID /player returned ${response.status}`);
  }

  const data: any = await response.json();

  if (data.playabilityStatus?.status !== 'OK') {
    throw new Error(`Video ${data.playabilityStatus?.status}: ${data.playabilityStatus?.reason || 'unknown'}`);
  }

  const tracks = data.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!tracks || tracks.length === 0) {
    throw new Error('No caption tracks in ANDROID player response');
  }

  // Find the requested language track
  let selectedTrack = tracks[0];
  const requested = tracks.find((t: any) => t.languageCode === lang);
  if (requested) {
    selectedTrack = requested;
  }

  // Fetch the XML from the baseUrl
  const xmlResp = await fetchWithTimeout(selectedTrack.baseUrl, {
    headers: { 'User-Agent': ANDROID_USER_AGENT },
  });

  if (!xmlResp.ok) {
    throw new Error(`ANDROID timedtext returned ${xmlResp.status}`);
  }

  const xml = await xmlResp.text();
  if (!xml || xml.length === 0) {
    throw new Error('ANDROID timedtext response was empty');
  }

  return parseTranscriptXml(xml);
}

/**
 * Fetch transcript via baseUrl from watch page (fallback).
 */
async function fetchViaTimedtextXml(captionTrack: CaptionTrack): Promise<TranscriptSegment[]> {
  const response = await fetchWithTimeout(captionTrack.baseUrl, {
    headers: {
      'User-Agent': DESKTOP_USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
      'Cookie': CONSENT_COOKIES,
    },
  });

  if (!response.ok) {
    throw new Error(`timedtext returned ${response.status}`);
  }

  const xml = await response.text();

  if (!xml || xml.length === 0) {
    throw new Error('Transcript response was empty (may require POT token)');
  }

  return parseTranscriptXml(xml);
}

function parseTranscriptXml(xml: string): TranscriptSegment[] {
  const segments: TranscriptSegment[] = [];

  // Format 3: <p t="ms" d="ms">text</p> (ANDROID client returns this)
  const newFormatRegex = /<p\s+t="(\d+)"\s+d="(\d+)"[^>]*>([\s\S]*?)<\/p>/g;
  // Classic: <text start="sec" dur="sec">text</text>
  const oldFormatRegex = /<text\s+start="([\d.]+)"\s+dur="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;

  let match;
  let isNewFormat = false;

  while ((match = newFormatRegex.exec(xml)) !== null) {
    isNewFormat = true;
    const startMs = parseInt(match[1], 10);
    const durationMs = parseInt(match[2], 10);
    let text = match[3];

    // Strip inline tags (e.g. <s> segments in auto-generated captions)
    text = text.replace(/<[^>]*>/g, '');
    text = decodeHtmlEntities(text).trim();

    if (!text) continue;

    segments.push({
      start: startMs / 1000,
      duration: durationMs / 1000,
      text,
    });
  }

  if (!isNewFormat) {
    while ((match = oldFormatRegex.exec(xml)) !== null) {
      const start = parseFloat(match[1]);
      const duration = parseFloat(match[2]);
      let text = match[3];

      text = text.replace(/<[^>]*>/g, '');
      text = decodeHtmlEntities(text).trim();

      if (!text) continue;

      segments.push({ start, duration, text });
    }
  }

  if (segments.length === 0) {
    throw new Error('No segments found in XML response');
  }

  return segments;
}

/**
 * Extract a playlist ID from a YouTube URL.
 */
export function extractPlaylistId(input: string): string | null {
  try {
    const url = new URL(input);
    const list = url.searchParams.get('list');
    if (list && list.length > 0) return list;
  } catch {
    // Not a valid URL
  }
  return null;
}

export interface PlaylistVideo {
  videoId: string;
  title: string;
  durationText: string;
  thumbnailUrl: string;
}

/**
 * Fetch the list of videos in a YouTube playlist.
 */
export async function fetchPlaylistVideos(playlistId: string): Promise<PlaylistVideo[]> {
  const response = await fetchWithTimeout(`https://www.youtube.com/playlist?list=${playlistId}`, {
    headers: {
      'User-Agent': DESKTOP_USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Cookie': CONSENT_COOKIES,
    },
  });

  if (!response.ok) {
    throw new Error(`YouTube returned ${response.status} for playlist page`);
  }

  const html = await response.text();

  const marker = 'var ytInitialData';
  let markerIdx = html.indexOf(marker);
  if (markerIdx === -1) {
    // Try alternate form
    markerIdx = html.indexOf('window["ytInitialData"]');
  }
  if (markerIdx === -1) {
    throw new Error('Could not find playlist data on YouTube page');
  }

  const braceStart = html.indexOf('{', markerIdx);
  if (braceStart === -1) {
    throw new Error('Could not parse playlist data from YouTube page');
  }

  const jsonStr = extractJsonObject(html, braceStart);
  if (!jsonStr) {
    throw new Error('Could not extract playlist data JSON from YouTube page');
  }

  let initialData: any;
  try {
    initialData = JSON.parse(jsonStr);
  } catch {
    throw new Error('Failed to parse YouTube playlist data JSON');
  }

  const videos: PlaylistVideo[] = [];

  // Navigate the response structure to find video renderers
  const tabs = initialData?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
  for (const tab of tabs) {
    const contents = tab?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const section of contents) {
      const items =
        section?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents || [];
      for (const item of items) {
        const renderer = item.playlistVideoRenderer;
        if (!renderer?.videoId) continue;

        videos.push({
          videoId: renderer.videoId,
          title: renderer.title?.runs?.[0]?.text || renderer.title?.simpleText || 'Unknown',
          durationText: renderer.lengthText?.simpleText || renderer.lengthText?.runs?.[0]?.text || '',
          thumbnailUrl: `https://i.ytimg.com/vi/${renderer.videoId}/default.jpg`,
        });
      }
    }
  }

  if (videos.length === 0) {
    throw new Error('No videos found in playlist — it may be private or empty');
  }

  return videos;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(parseInt(num, 10)))
    .replace(/\n/g, ' ');
}
