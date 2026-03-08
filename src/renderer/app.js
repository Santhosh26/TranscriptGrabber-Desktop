// ─── Platform Detection ───
if (window.electronAPI && window.electronAPI.platform === 'darwin') {
  document.body.classList.add('platform-darwin');
}

// ─── DOM Elements ───
const urlInput = document.getElementById('url-input');
const fetchBtn = document.getElementById('fetch-btn');
const fetchBtnLabel = fetchBtn.querySelector('.btn-label');
const errorMessage = document.getElementById('error-message');
const controls = document.getElementById('controls');
const videoTitle = document.getElementById('video-title');
const videoChannel = document.getElementById('video-channel');
const captionType = document.getElementById('caption-type');
const cacheBadge = document.getElementById('cache-badge');
const languageSelect = document.getElementById('language-select');
const formatSelect = document.getElementById('format-select');
const copyBtn = document.getElementById('copy-btn');
const copyBtnLabel = copyBtn.querySelector('span');
const downloadTxtBtn = document.getElementById('download-txt-btn');
const downloadSrtBtn = document.getElementById('download-srt-btn');
const transcriptSection = document.getElementById('transcript-section');
const transcriptOutput = document.getElementById('transcript-output');
const loading = document.getElementById('loading');
const statsBar = document.getElementById('stats-bar');
const searchBar = document.getElementById('search-bar');
const transcriptSearchInput = document.getElementById('transcript-search-input');
const searchClearBtn = document.getElementById('search-clear-btn');
const dropOverlay = document.getElementById('drop-overlay');

// Video thumbnail
const videoThumbLink = document.getElementById('video-thumb-link');
const videoThumbnail = document.getElementById('video-thumbnail');
const videoDuration = document.getElementById('video-duration');

// Batch mode elements
const batchOpenBtn = document.getElementById('batch-open-btn');
const batchModal = document.getElementById('batch-modal');
const batchCloseBtn = document.getElementById('batch-close-btn');
const batchTextarea = document.getElementById('batch-urls');
const batchStartBtn = document.getElementById('batch-start-btn');
const batchExportBtn = document.getElementById('batch-export-btn');
const batchProgress = document.getElementById('batch-progress');
const batchProgressFill = document.getElementById('batch-progress-fill');
const batchProgressText = document.getElementById('batch-progress-text');
const batchResults = document.getElementById('batch-results');

// Clipboard detection
const clipboardBar = document.getElementById('clipboard-bar');
const clipboardGrabBtn = document.getElementById('clipboard-grab-btn');
const clipboardDismissBtn = document.getElementById('clipboard-dismiss-btn');

// Title bar controls
const btnMinimize = document.getElementById('btn-minimize');
const btnMaximize = document.getElementById('btn-maximize');
const btnClose = document.getElementById('btn-close');
const btnHistory = document.getElementById('btn-history');

if (btnMinimize) btnMinimize.addEventListener('click', () => window.electronAPI.minimizeWindow());
if (btnMaximize) btnMaximize.addEventListener('click', () => window.electronAPI.maximizeWindow());
if (btnClose) btnClose.addEventListener('click', () => window.electronAPI.closeWindow());

// History sidebar elements
const historySidebar = document.getElementById('history-sidebar');
const historyCloseBtn = document.getElementById('history-close-btn');
const historySearchInput = document.getElementById('history-search-input');
const historyList = document.getElementById('history-list');
const historyStats = document.getElementById('history-stats');
const historyClearBtn = document.getElementById('history-clear-btn');

// ─── State ───
let currentData = null;
let historyOpen = false;

// ─── Event Listeners ───
fetchBtn.addEventListener('click', fetchTranscript);
urlInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') fetchTranscript();
});
copyBtn.addEventListener('click', copyToClipboard);
formatSelect.addEventListener('change', onFormatChange);
languageSelect.addEventListener('change', onLanguageChange);
downloadTxtBtn.addEventListener('click', () => saveTranscript('txt'));
downloadSrtBtn.addEventListener('click', () => saveTranscript('srt'));
transcriptSearchInput.addEventListener('input', onSearch);
searchClearBtn.addEventListener('click', clearSearch);

// History controls
if (btnHistory) btnHistory.addEventListener('click', toggleHistory);
if (historyCloseBtn) historyCloseBtn.addEventListener('click', toggleHistory);
if (historySearchInput) historySearchInput.addEventListener('input', onHistorySearch);
if (historyClearBtn) historyClearBtn.addEventListener('click', onClearHistory);

// Batch mode
if (batchOpenBtn) batchOpenBtn.addEventListener('click', openBatchModal);
if (batchCloseBtn) batchCloseBtn.addEventListener('click', closeBatchModal);
if (batchStartBtn) batchStartBtn.addEventListener('click', startBatch);
if (batchExportBtn) batchExportBtn.addEventListener('click', exportAllBatch);
if (batchModal) {
  batchModal.querySelector('.batch-modal-backdrop').addEventListener('click', closeBatchModal);
}

// Clipboard detection
if (clipboardGrabBtn) clipboardGrabBtn.addEventListener('click', grabFromClipboard);
if (clipboardDismissBtn) clipboardDismissBtn.addEventListener('click', dismissClipboardBar);

// ─── Keyboard Shortcuts ───
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !batchModal.classList.contains('hidden')) {
    closeBatchModal();
    return;
  }

  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;

  switch (e.key) {
    case 'h':
      e.preventDefault();
      toggleHistory();
      break;
    case 's':
      e.preventDefault();
      if (currentData) saveTranscript('txt');
      break;
    case 'f':
      // Only hijack Ctrl+F if transcript is visible
      if (currentData && !transcriptSection.classList.contains('hidden')) {
        e.preventDefault();
        transcriptSearchInput.focus();
      }
      break;
    case 'r':
      e.preventDefault();
      if (urlInput.value.trim()) {
        // Re-fetch bypassing cache
        fetchTranscriptRefresh();
      }
      break;
  }
});

// ─── Drag & Drop ───
let dragCounter = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropOverlay.classList.remove('hidden');
});

document.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter <= 0) {
    dragCounter = 0;
    dropOverlay.classList.add('hidden');
  }
});

document.addEventListener('dragover', (e) => {
  e.preventDefault();
});

document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.classList.add('hidden');

  // Try to get URL from dropped data
  const text = e.dataTransfer.getData('text/plain') || e.dataTransfer.getData('text/uri-list');
  if (text && isYouTubeUrl(text.trim())) {
    urlInput.value = text.trim();
    fetchTranscript();
  }
});

function isYouTubeUrl(text) {
  return /(?:youtube\.com|youtu\.be|youtube\.com\/shorts)/i.test(text) ||
         /^[a-zA-Z0-9_-]{11}$/.test(text);
}

// ─── Tray Event Listeners ───
if (window.electronAPI.onPasteAndGrab) {
  window.electronAPI.onPasteAndGrab((url) => {
    urlInput.value = url;
    fetchTranscript();
  });
}

if (window.electronAPI.onLoadVideo) {
  window.electronAPI.onLoadVideo((videoId, lang) => {
    urlInput.value = `https://www.youtube.com/watch?v=${videoId}`;
    languageSelect.value = lang;
    fetchTranscript();
  });
}

// ─── Formatting Functions (Client-side) ───

function formatTimestamp(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatSrtTimestamp(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function formatPlainText(segments) {
  return segments.map((seg) => seg.text).join('\n');
}

function formatTimestamped(segments) {
  return segments
    .map((seg) => `[${formatTimestamp(seg.start)}] ${seg.text}`)
    .join('\n');
}

function formatSRT(segments) {
  return segments
    .map((seg, i) => {
      const startTs = formatSrtTimestamp(seg.start);
      const endTs = formatSrtTimestamp(seg.start + seg.duration);
      return `${i + 1}\n${startTs} --> ${endTs}\n${seg.text}`;
    })
    .join('\n\n');
}

function formatTimestampedHTML(segments, videoId) {
  return segments
    .map((seg) => {
      const timestamp = formatTimestamp(seg.start);
      const youtubeUrl = `https://youtu.be/${videoId}?t=${Math.floor(seg.start)}`;
      return `[<a href="${youtubeUrl}" target="_blank" rel="noopener">${timestamp}</a>] ${escapeHtml(seg.text)}`;
    })
    .join('\n');
}

function formatTranscriptLocal(segments, format) {
  switch (format) {
    case 'plain':
      return formatPlainText(segments);
    case 'timestamped':
      return formatTimestamped(segments);
    case 'srt':
      return formatSRT(segments);
    default:
      return formatTimestamped(segments);
  }
}

function formatDuration(seconds) {
  if (!seconds) return '';
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h ${rm}m`;
}

function formatRelativeDate(dateStr) {
  const date = new Date(dateStr + 'Z');
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString();
}

function sanitizeFilename(name) {
  return name.replace(/[<>:"/\\|?*]/g, '_').replace(/_{2,}/g, '_').substring(0, 200);
}

// ─── Main Fetch (via IPC) ───
async function fetchTranscript() {
  const url = urlInput.value.trim();
  if (!url) {
    showError('Please enter a YouTube URL.');
    return;
  }

  showLoading(true);
  hideError();

  try {
    const data = await window.electronAPI.fetchTranscript(
      url,
      languageSelect.value || undefined,
      formatSelect.value
    );

    currentData = data;
    renderResult(data);
    if (historyOpen) loadHistory();
  } catch (err) {
    showError(err.message || 'Something went wrong.');
  } finally {
    showLoading(false);
  }
}

async function fetchTranscriptRefresh() {
  const url = urlInput.value.trim();
  if (!url) return;

  showLoading(true);
  hideError();

  try {
    const data = await window.electronAPI.fetchTranscript(
      url,
      languageSelect.value || undefined,
      formatSelect.value,
      true // refresh = bypass cache
    );

    currentData = data;
    renderResult(data);
    if (historyOpen) loadHistory();
  } catch (err) {
    showError(err.message || 'Something went wrong.');
  } finally {
    showLoading(false);
  }
}

// ─── Render the transcript result ───
function renderResult(data) {
  videoTitle.textContent = data.videoTitle;
  videoChannel.textContent = data.channelName;

  // Video thumbnail
  const thumbUrl = `https://i.ytimg.com/vi/${data.videoId}/hqdefault.jpg`;
  videoThumbnail.src = thumbUrl;
  videoThumbLink.href = `https://www.youtube.com/watch?v=${data.videoId}`;
  videoThumbLink.classList.remove('hidden');

  // Duration
  if (data.durationSeconds) {
    videoDuration.textContent = formatDuration(data.durationSeconds);
  } else {
    videoDuration.textContent = '';
  }

  captionType.textContent = data.captionType === 'auto-generated' ? 'Auto-generated' : 'Manual';
  captionType.className = `badge ${data.captionType === 'auto-generated' ? 'auto' : 'manual'}`;

  if (data.cached) {
    cacheBadge.textContent = 'From cache';
    cacheBadge.title = `Cached at ${new Date(data.cachedAt + 'Z').toLocaleString()}`;
    cacheBadge.classList.remove('hidden');
  } else {
    cacheBadge.classList.add('hidden');
  }

  const currentLangs = Array.from(languageSelect.options).map((o) => o.value).join(',');
  const newLangs = data.availableLanguages.map((l) => l.code).join(',');
  if (currentLangs !== newLangs) {
    languageSelect.innerHTML = '';
    for (const lang of data.availableLanguages) {
      const option = document.createElement('option');
      option.value = lang.code;
      option.textContent = `${lang.name}${lang.isAutoGenerated ? ' (auto)' : ''}`;
      languageSelect.appendChild(option);
    }
  }
  languageSelect.value = data.selectedLanguage;

  displayTranscript(data.formatted, formatSelect.value);
  updateStats(data.segments);

  controls.classList.remove('hidden');
  transcriptSection.classList.remove('hidden');
  statsBar.classList.remove('hidden');
  searchBar.classList.remove('hidden');
}

function displayTranscript(text, format) {
  transcriptOutput.textContent = text;
  transcriptOutput.classList.remove('transcript-lines');

  if (format === 'timestamped' && currentData && currentData.segments) {
    const htmlContent = formatTimestampedHTML(currentData.segments, currentData.videoId);
    transcriptOutput.innerHTML = htmlContent;
    transcriptOutput.classList.add('transcript-lines');
  }
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// ─── Client-side format switching ───
function onFormatChange() {
  if (!currentData || !currentData.segments) return;
  const formatted = formatTranscriptLocal(currentData.segments, formatSelect.value);
  displayTranscript(formatted, formatSelect.value);
}

// ─── Language change (requires new fetch) ───
async function onLanguageChange() {
  if (!currentData) return;

  showLoading(true);
  hideError();

  try {
    const data = await window.electronAPI.fetchTranscript(
      urlInput.value.trim(),
      languageSelect.value,
      formatSelect.value
    );

    currentData = data;
    renderResult(data);
  } catch (err) {
    showError(err.message || 'Failed to load transcript for selected language');
  } finally {
    showLoading(false);
  }
}

// ─── Copy to clipboard ───
async function copyToClipboard() {
  if (!currentData) return;

  const text = formatTranscriptLocal(currentData.segments, formatSelect.value);

  try {
    await navigator.clipboard.writeText(text);
    showCopyFeedback();
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    showCopyFeedback();
  }
}

function showCopyFeedback() {
  const originalText = copyBtnLabel.textContent;
  copyBtnLabel.textContent = 'Copied!';
  copyBtn.classList.add('copied');
  setTimeout(() => {
    copyBtnLabel.textContent = originalText;
    copyBtn.classList.remove('copied');
  }, 2000);
}

// ─── Save transcript via native dialog ───
async function saveTranscript(format) {
  if (!currentData) return;

  let content, ext, filterName;

  if (format === 'txt') {
    content = formatPlainText(currentData.segments);
    ext = 'txt';
    filterName = 'Text Files';
  } else if (format === 'srt') {
    content = formatSRT(currentData.segments);
    ext = 'srt';
    filterName = 'SRT Subtitle Files';
  } else {
    return;
  }

  const filename = `${sanitizeFilename(currentData.videoTitle)}.${ext}`;

  try {
    const savedPath = await window.electronAPI.saveFile(
      filename,
      content,
      [{ name: filterName, extensions: [ext] }]
    );

    if (savedPath) {
      showSaveFeedback(format === 'txt' ? downloadTxtBtn : downloadSrtBtn);
    }
  } catch (err) {
    console.error('Save failed:', err);
  }
}

function showSaveFeedback(btn) {
  const label = btn.querySelector('span');
  const originalText = label.textContent;
  label.textContent = 'Saved!';
  btn.style.borderColor = 'rgba(34, 197, 94, 0.3)';
  btn.style.color = '#4ade80';
  setTimeout(() => {
    label.textContent = originalText;
    btn.style.borderColor = '';
    btn.style.color = '';
  }, 2000);
}

// ─── Transcript search ───
function onSearch(e) {
  const query = e.target.value.toLowerCase().trim();

  if (!query) {
    clearSearch();
    return;
  }

  searchClearBtn.classList.remove('hidden');

  if (!currentData || !currentData.segments) return;

  const highlightedSegments = currentData.segments.map((seg) => ({
    ...seg,
    text: highlightSearchTerm(seg.text, query),
  }));

  const formatted = formatTranscriptLocal(highlightedSegments, formatSelect.value);
  displayTranscript(formatted, formatSelect.value);
}

function highlightSearchTerm(text, term) {
  const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escapedTerm})`, 'gi');
  return text.replace(regex, '<mark class="transcript-highlight">$1</mark>');
}

function clearSearch() {
  transcriptSearchInput.value = '';
  searchClearBtn.classList.add('hidden');

  if (currentData) {
    const formatted = formatTranscriptLocal(currentData.segments, formatSelect.value);
    displayTranscript(formatted, formatSelect.value);
  }
}

// ─── Stats calculation ───
function updateStats(segments) {
  const wordCount = segments.reduce((sum, seg) => sum + seg.text.split(/\s+/).length, 0);
  const segmentCount = segments.length;
  const readTimeMinutes = Math.ceil(wordCount / 200);
  const readTimeStr = readTimeMinutes === 1 ? '1 min' : `${readTimeMinutes} min`;

  document.getElementById('word-count').textContent = `${wordCount.toLocaleString()} words`;
  document.getElementById('segment-count').textContent = `${segmentCount} segments`;
  document.getElementById('read-time').textContent = `~${readTimeStr} read`;
}

// ─── History Sidebar ───

function toggleHistory() {
  historyOpen = !historyOpen;
  historySidebar.classList.toggle('open', historyOpen);
  document.body.classList.toggle('sidebar-open', historyOpen);

  if (historyOpen) {
    loadHistory();
    historySearchInput.value = '';
  }
}

async function loadHistory() {
  try {
    const [entries, stats] = await Promise.all([
      window.electronAPI.getHistory(),
      window.electronAPI.getStorageStats(),
    ]);
    renderHistoryList(entries);
    renderHistoryStats(stats);
  } catch (err) {
    console.error('Failed to load history:', err);
  }
}

function renderHistoryStats(stats) {
  if (stats.totalTranscripts === 0) {
    historyStats.textContent = '';
    return;
  }
  historyStats.textContent = `${stats.totalTranscripts} transcript${stats.totalTranscripts === 1 ? '' : 's'} saved`;
}

function renderHistoryList(entries) {
  if (!entries || entries.length === 0) {
    historyList.innerHTML = '<p class="history-empty">No transcripts yet.</p>';
    return;
  }

  historyList.innerHTML = entries.map(entry => {
    const isActive = currentData && currentData.videoId === entry.videoId;
    return `
      <div class="history-item${isActive ? ' active' : ''}" data-video-id="${escapeAttr(entry.videoId)}" data-lang="${escapeAttr(entry.languageCode)}" data-id="${escapeAttr(entry.id)}">
        <img class="history-thumb" src="${escapeAttr(entry.thumbnailUrl || '')}" alt="" loading="lazy" onerror="this.style.display='none'">
        <div class="history-item-info">
          <div class="history-item-title">${escapeHtml(entry.videoTitle || 'Untitled')}</div>
          <div class="history-item-meta">${escapeHtml(entry.channelName || '')} &middot; ${formatDuration(entry.durationSeconds)} &middot; ${formatRelativeDate(entry.fetchedAt)}</div>
        </div>
        <button class="history-item-delete" data-delete-id="${escapeAttr(entry.id)}" title="Delete">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;
  }).join('');

  historyList.querySelectorAll('.history-item').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.history-item-delete')) return;
      const videoId = el.dataset.videoId;
      const lang = el.dataset.lang;
      loadFromHistory(videoId, lang);
    });
  });

  historyList.querySelectorAll('.history-item-delete').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.deleteId;
      await window.electronAPI.deleteHistory(id);
      loadHistory();
    });
  });
}

function escapeAttr(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function loadFromHistory(videoId, languageCode) {
  showLoading(true);
  hideError();

  try {
    const data = await window.electronAPI.fetchTranscript(
      `https://www.youtube.com/watch?v=${videoId}`,
      languageCode,
      formatSelect.value
    );

    currentData = data;
    urlInput.value = `https://www.youtube.com/watch?v=${videoId}`;
    renderResult(data);
    renderActiveHistoryItem(videoId);
  } catch (err) {
    showError(err.message || 'Failed to load from history.');
  } finally {
    showLoading(false);
  }
}

function renderActiveHistoryItem(videoId) {
  historyList.querySelectorAll('.history-item').forEach(el => {
    el.classList.toggle('active', el.dataset.videoId === videoId);
  });
}

let historySearchTimeout = null;
async function onHistorySearch(e) {
  const query = e.target.value.trim();
  clearTimeout(historySearchTimeout);

  historySearchTimeout = setTimeout(async () => {
    try {
      if (!query) {
        const entries = await window.electronAPI.getHistory();
        renderHistoryList(entries);
      } else {
        const entries = await window.electronAPI.searchHistory(query);
        renderHistoryList(entries);
      }
    } catch (err) {
      console.error('History search failed:', err);
    }
  }, 200);
}

async function onClearHistory() {
  const count = historyList.querySelectorAll('.history-item').length;
  if (count === 0) return;

  if (!confirm(`Delete all ${count} saved transcripts?`)) return;

  await window.electronAPI.clearHistory();
  loadHistory();
}

// ─── Batch Processing ───
let batchResultsData = [];

function openBatchModal() {
  batchModal.classList.remove('hidden');
  batchTextarea.focus();
  // Reset state
  batchProgress.classList.add('hidden');
  batchResults.classList.add('hidden');
  batchExportBtn.classList.add('hidden');
  batchStartBtn.disabled = false;
  batchStartBtn.textContent = 'Start Batch';
  batchProgressFill.style.width = '0%';
  batchResultsData = [];
}

function closeBatchModal() {
  batchModal.classList.add('hidden');
}

async function startBatch() {
  const rawText = batchTextarea.value.trim();
  if (!rawText) return;

  const lines = rawText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length === 0) return;

  batchStartBtn.disabled = true;
  batchStartBtn.textContent = 'Processing...';
  batchProgress.classList.remove('hidden');
  batchResults.classList.remove('hidden');
  batchExportBtn.classList.add('hidden');
  batchResultsData = [];

  // Expand playlist URLs into individual video URLs
  let urls = [];
  batchProgressText.textContent = 'Resolving URLs...';
  batchResults.innerHTML = '';

  for (const line of lines) {
    if (isPlaylistUrl(line)) {
      try {
        const videos = await window.electronAPI.fetchPlaylistVideos(line);
        for (const v of videos) {
          urls.push({ url: `https://www.youtube.com/watch?v=${v.videoId}`, label: v.title });
        }
      } catch (err) {
        // Add the playlist as a failed entry
        batchResultsData.push({ url: line, success: false, error: err.message, label: line });
      }
    } else {
      urls.push({ url: line, label: line });
    }
  }

  const total = urls.length + batchResultsData.length;
  let completed = batchResultsData.length;

  // Render initial results list
  renderBatchResults(total);

  // Process with concurrency limit of 3
  let nextIndex = 0;

  async function processNext() {
    while (nextIndex < urls.length) {
      const idx = nextIndex++;
      const { url, label } = urls[idx];

      try {
        const data = await window.electronAPI.fetchTranscript(url);
        batchResultsData.push({ url, success: true, data, label: data.videoTitle || label });
      } catch (err) {
        batchResultsData.push({ url, success: false, error: err.message, label });
      }

      completed++;
      const pct = Math.round((completed / total) * 100);
      batchProgressFill.style.width = `${pct}%`;
      batchProgressText.textContent = `${completed} / ${total}`;
      renderBatchResults(total);
    }
  }

  const concurrency = Math.min(3, urls.length);
  const workers = [];
  for (let i = 0; i < concurrency; i++) {
    workers.push(processNext());
  }
  await Promise.all(workers);

  batchStartBtn.textContent = 'Done';
  const successCount = batchResultsData.filter(r => r.success).length;
  if (successCount > 0) {
    batchExportBtn.classList.remove('hidden');
  }

  // Refresh history
  if (historyOpen) loadHistory();
}

function isPlaylistUrl(text) {
  try {
    const url = new URL(text);
    return url.searchParams.has('list') && !url.searchParams.has('v');
  } catch {
    return false;
  }
}

function renderBatchResults(total) {
  batchResults.innerHTML = batchResultsData.map((r, i) => {
    const icon = r.success
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const statusClass = r.success ? 'success' : 'error';
    const errorText = r.error ? `<span class="batch-result-error">${escapeHtml(r.error)}</span>` : '';

    return `
      <div class="batch-result-item ${statusClass}" data-batch-idx="${i}">
        <span class="batch-result-icon ${statusClass}">${icon}</span>
        <span class="batch-result-title">${escapeHtml(r.label || r.url)}</span>
        ${errorText}
      </div>
    `;
  }).join('');

  // Click to load a successful result
  batchResults.querySelectorAll('.batch-result-item.success').forEach(el => {
    el.addEventListener('click', () => {
      const idx = parseInt(el.dataset.batchIdx, 10);
      const result = batchResultsData[idx];
      if (result && result.data) {
        currentData = result.data;
        urlInput.value = result.url;
        renderResult(result.data);
        closeBatchModal();
      }
    });
  });
}

async function exportAllBatch() {
  const successResults = batchResultsData.filter(r => r.success && r.data);
  if (successResults.length === 0) return;

  const combined = successResults.map(r => {
    const header = `=== ${r.data.videoTitle} ===\n${r.data.channelName}\n`;
    const text = formatPlainText(r.data.segments);
    return header + '\n' + text;
  }).join('\n\n' + '─'.repeat(60) + '\n\n');

  const filename = `batch_transcripts_${successResults.length}_videos.txt`;

  try {
    await window.electronAPI.saveFile(
      filename,
      combined,
      [{ name: 'Text Files', extensions: ['txt'] }]
    );
  } catch (err) {
    console.error('Batch export failed:', err);
  }
}

// ─── Clipboard Monitoring ───
let lastClipboardUrl = '';
let clipboardCheckInterval = null;

function startClipboardMonitoring() {
  if (clipboardCheckInterval) return;

  clipboardCheckInterval = setInterval(async () => {
    if (document.hidden) return; // Only check when window is visible

    try {
      const text = await window.electronAPI.readClipboard();
      const trimmed = (text || '').trim();
      if (trimmed && trimmed !== lastClipboardUrl && isYouTubeUrl(trimmed)) {
        // Don't show if the URL is already in the input
        if (trimmed === urlInput.value.trim()) return;
        lastClipboardUrl = trimmed;
        showClipboardBar(trimmed);
      }
    } catch {}
  }, 2000);
}

function showClipboardBar(url) {
  const barText = document.getElementById('clipboard-bar-text');
  barText.textContent = 'YouTube URL detected in clipboard';
  clipboardBar.classList.remove('hidden');
  clipboardBar.dataset.url = url;
}

function dismissClipboardBar() {
  clipboardBar.classList.add('hidden');
}

function grabFromClipboard() {
  const url = clipboardBar.dataset.url;
  if (url) {
    urlInput.value = url;
    fetchTranscript();
  }
  dismissClipboardBar();
}

// Start clipboard monitoring
startClipboardMonitoring();

// ─── UI Helpers ───
function showError(message) {
  errorMessage.textContent = message;
  errorMessage.classList.remove('hidden');
}

function hideError() {
  errorMessage.classList.add('hidden');
}

function showLoading(show) {
  if (show) {
    loading.classList.remove('hidden');
    fetchBtn.disabled = true;
    fetchBtnLabel.textContent = 'Grabbing...';
  } else {
    loading.classList.add('hidden');
    fetchBtn.disabled = false;
    fetchBtnLabel.textContent = 'Grab';
  }
}
