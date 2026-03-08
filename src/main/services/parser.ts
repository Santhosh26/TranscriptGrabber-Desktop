import type { TranscriptSegment } from '../../shared/types';

function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatSrtTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function formatPlainText(segments: TranscriptSegment[]): string {
  return segments.map((seg) => seg.text).join('\n');
}

export function formatTimestamped(segments: TranscriptSegment[]): string {
  return segments
    .map((seg) => `[${formatTimestamp(seg.start)}] ${seg.text}`)
    .join('\n');
}

export function formatSrt(segments: TranscriptSegment[]): string {
  return segments
    .map((seg, i) => {
      const startTs = formatSrtTimestamp(seg.start);
      const endTs = formatSrtTimestamp(seg.start + seg.duration);
      return `${i + 1}\n${startTs} --> ${endTs}\n${seg.text}`;
    })
    .join('\n\n');
}

export function formatTranscript(
  segments: TranscriptSegment[],
  format: 'plain' | 'timestamped' | 'srt'
): string {
  switch (format) {
    case 'plain':
      return formatPlainText(segments);
    case 'timestamped':
      return formatTimestamped(segments);
    case 'srt':
      return formatSrt(segments);
    default:
      return formatTimestamped(segments);
  }
}
