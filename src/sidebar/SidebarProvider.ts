import * as vscode from 'vscode';
import { runSearch } from '../search/searchEngine';
import { highlightResult } from '../editor/highlighter';

export class SidebarProvider implements vscode.WebviewViewProvider {
  private _view?: vscode.WebviewView;

  constructor(private readonly _extensionUri: vscode.Uri) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri],
    };

    webviewView.webview.html = this._getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (message) => {
      switch (message.type) {
        case 'search':
          await this.handleSearch(message.query, message.seq);
          break;
        case 'clearHighlight':
          vscode.commands.executeCommand('jump.clearHighlight');
          break;
        case 'jumpToResult':
          await highlightResult(message.result);
          break;
      }
    });
  }

  async handleSearch(query: string, seq?: number): Promise<void> {
    this._postMessage({ type: 'searchStart', seq });
    try {
      const results = await runSearch(query);
      if (results.length > 0) {
        await highlightResult(results[0]);
      }
      this._postMessage({ type: 'searchResults', results, seq });
    } catch (err) {
      console.error('[Jump] Search failed:', err);
      this._postMessage({ type: 'searchError', message: String(err), seq });
    }
  }

  private _postMessage(message: Record<string, unknown>): void {
    this._view?.webview.postMessage(message);
  }

  private _getHtml(_webview: vscode.Webview): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
<style>
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --amber:       #f59e0b;
  --amber-dim:   rgba(245,158,11,0.18);
  --amber-glow:  rgba(245,158,11,0.5);
  --border:      rgba(255,255,255,0.08);
  --border-hover:rgba(255,255,255,0.15);
  --surface:     rgba(255,255,255,0.03);
  --surface-hover:rgba(255,255,255,0.055);
}

body {
  font-family: var(--vscode-font-family);
  font-size: 13px;
  color: var(--vscode-foreground);
  background: var(--vscode-sideBar-background);
  padding: 0 0 24px;
  min-height: 100vh;
}

/* ── Header ─────────────────────────────────────── */
.header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 14px 14px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 14px;
}

.header-accent {
  width: 3px;
  height: 28px;
  border-radius: 2px;
  background: var(--amber);
  flex-shrink: 0;
  box-shadow: 0 0 8px var(--amber-glow);
}

.header-text { display: flex; flex-direction: column; gap: 2px; }

.wordmark {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--vscode-foreground);
  line-height: 1;
}

.wordmark span { color: var(--amber); }

.tagline {
  font-size: 10.5px;
  color: var(--vscode-descriptionForeground);
  letter-spacing: 0.01em;
  opacity: 0.75;
  line-height: 1;
}

/* ── Search ──────────────────────────────────────── */
.search-section {
  padding: 0 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.input-row {
  display: flex;
  gap: 6px;
  align-items: stretch;
}

#query {
  flex: 1;
  height: 34px;
  padding: 0 11px;
  background: rgba(0,0,0,0.25);
  color: var(--vscode-input-foreground);
  border: 1px solid rgba(255,255,255,0.11);
  border-radius: 7px;
  outline: none;
  font-size: 12.5px;
  font-family: inherit;
  transition: border-color 0.15s, box-shadow 0.15s;
}
#query::placeholder {
  color: var(--vscode-input-placeholderForeground);
  opacity: 0.5;
  font-style: italic;
}
#query:focus {
  border-color: var(--amber-glow);
  box-shadow: 0 0 0 2px var(--amber-dim);
}

#jumpBtn {
  height: 34px;
  padding: 0 14px;
  background: var(--amber);
  color: #000;
  border: none;
  border-radius: 7px;
  cursor: pointer;
  font-size: 12.5px;
  font-family: inherit;
  font-weight: 700;
  letter-spacing: 0.01em;
  white-space: nowrap;
  transition: background 0.12s, opacity 0.12s, box-shadow 0.12s;
  flex-shrink: 0;
}
#jumpBtn:hover:not(:disabled) {
  background: #fbbf24;
  box-shadow: 0 2px 10px rgba(245,158,11,0.35);
}
#jumpBtn:active:not(:disabled) { background: #d97706; }
#jumpBtn:disabled { opacity: 0.38; cursor: not-allowed; }

/* ── Example chips ───────────────────────────────── */
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.chip {
  font-size: 10.5px;
  font-family: inherit;
  color: var(--vscode-descriptionForeground);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 20px;
  padding: 3px 9px;
  cursor: pointer;
  transition: color 0.12s, border-color 0.12s, background 0.12s;
  line-height: 1.4;
}
.chip:hover {
  color: var(--vscode-foreground);
  border-color: rgba(245,158,11,0.45);
  background: var(--amber-dim);
}

/* ── Toolbar ─────────────────────────────────────── */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 18px;
  padding: 0 12px;
  margin-top: 2px;
}

#status {
  font-size: 10.5px;
  color: var(--vscode-descriptionForeground);
  letter-spacing: 0.01em;
}

#clearBtn {
  font-size: 10.5px;
  color: var(--vscode-descriptionForeground);
  background: none;
  border: 1px solid transparent;
  cursor: pointer;
  padding: 2px 7px;
  border-radius: 4px;
  font-family: inherit;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s, color 0.12s, border-color 0.12s, background 0.12s;
}
#clearBtn.visible { opacity: 1; pointer-events: auto; }
#clearBtn:hover {
  color: var(--vscode-foreground);
  border-color: var(--border-hover);
  background: var(--surface);
}

/* ── Divider ─────────────────────────────────────── */
.divider {
  height: 1px;
  background: var(--border);
  margin: 12px 0 10px;
}

/* ── Loading dots ────────────────────────────────── */
.loading {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 24px 0;
  justify-content: center;
}
.dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--amber);
  animation: dotpulse 1.3s ease-in-out infinite both;
  opacity: 0.4;
}
.dot:nth-child(2) { animation-delay: 0.18s; }
.dot:nth-child(3) { animation-delay: 0.36s; }
@keyframes dotpulse {
  0%, 80%, 100% { transform: scale(0.55); opacity: 0.25; }
  40%           { transform: scale(1);    opacity: 1;    }
}

/* ── Results list ────────────────────────────────── */
#results {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 10px;
}

/* ── Card ────────────────────────────────────────── */
.card {
  padding: 10px 11px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s, transform 0.1s;
  user-select: none;
  position: relative;
  overflow: hidden;
}
.card::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 0;
  background: var(--amber);
  border-radius: 2px 0 0 2px;
  transition: width 0.12s;
}
.card:hover {
  background: var(--surface-hover);
  border-color: var(--border-hover);
  transform: translateY(-1px);
}
.card:active { transform: translateY(0); }

.card.best {
  background: rgba(245,158,11,0.06);
  border-color: rgba(245,158,11,0.3);
  padding-left: 14px;
}
.card.best::before { width: 3px; }
.card.best:hover {
  background: rgba(245,158,11,0.10);
  border-color: rgba(245,158,11,0.55);
}

/* ── Card header ─────────────────────────────────── */
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.best-badge {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--amber);
}

/* ── Confidence pill ─────────────────────────────── */
.conf {
  font-size: 9.5px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 20px;
  line-height: 1;
  letter-spacing: 0.02em;
}
.conf.high { background: rgba(74,222,128,0.12);  color: #4ade80; }
.conf.mid  { background: rgba(245,158,11,0.15);  color: #fbbf24; }
.conf.low  { background: rgba(148,163,184,0.1);  color: #94a3b8; }

/* ── File path ───────────────────────────────────── */
.card-path {
  font-size: 10.5px;
  margin-bottom: 5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: flex;
  align-items: baseline;
  gap: 0;
}
.path-dir  { color: var(--vscode-descriptionForeground); opacity: 0.65; }
.path-file { color: var(--vscode-foreground); font-weight: 600; }
.path-line { color: var(--vscode-descriptionForeground); opacity: 0.55; }

/* ── Code preview ────────────────────────────────── */
.card-code {
  font-family: var(--vscode-editor-font-family, 'Menlo', 'Consolas', monospace);
  font-size: 11px;
  color: var(--vscode-editor-foreground, var(--vscode-foreground));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.85;
  line-height: 1.5;
}

/* ── Card footer ─────────────────────────────────── */
.card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 7px;
}

.explain-btn {
  font-size: 9.5px;
  font-weight: 500;
  color: var(--vscode-descriptionForeground);
  background: none;
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 2px 7px;
  cursor: pointer;
  font-family: inherit;
  transition: color 0.12s, border-color 0.12s, background 0.12s;
}
.explain-btn:hover {
  color: var(--vscode-foreground);
  border-color: rgba(245,158,11,0.5);
  background: var(--amber-dim);
}

/* ── Explain panel ───────────────────────────────── */
.explain-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
  padding-top: 7px;
  border-top: 1px solid var(--border);
}
.explain-row[hidden] { display: none; }
.explain-label {
  width: 100%;
  font-size: 9.5px;
  color: var(--vscode-descriptionForeground);
  opacity: 0.6;
  margin-bottom: 2px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.match-pill {
  font-size: 10px;
  font-weight: 600;
  padding: 2px 7px;
  border-radius: 20px;
  background: rgba(99,179,237,0.12);
  color: #63b3ed;
  font-family: var(--vscode-editor-font-family, monospace);
  border: 1px solid rgba(99,179,237,0.2);
}

/* ── Empty state ─────────────────────────────────── */
.empty {
  text-align: center;
  padding: 28px 12px 20px;
  line-height: 1.6;
}
.empty-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--vscode-foreground);
  opacity: 0.7;
  margin-bottom: 6px;
}
.empty-body {
  font-size: 11px;
  color: var(--vscode-descriptionForeground);
  opacity: 0.6;
}

/* ── Pre-search state ────────────────────────────── */
.pre-search {
  text-align: center;
  padding: 24px 12px 18px;
  line-height: 1.65;
}
.pre-search-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--vscode-foreground);
  opacity: 0.6;
  margin-bottom: 6px;
}
.pre-search-body {
  font-size: 11px;
  color: var(--vscode-descriptionForeground);
  opacity: 0.5;
}
</style>
</head>
<body>

  <!-- Header -->
  <div class="header">
    <div class="header-accent"></div>
    <div class="header-text">
      <div class="wordmark">Jump<span>.</span></div>
      <div class="tagline">Find code from memory</div>
    </div>
  </div>

  <!-- Search -->
  <div class="search-section">
    <div class="input-row">
      <input
        id="query"
        type="text"
        placeholder="describe what you remember..."
        autocomplete="off"
        spellcheck="false"
      />
      <button id="jumpBtn">Jump</button>
    </div>

    <!-- Example chips -->
    <div class="chips">
      <button class="chip" data-query="user age check form validate">user age check form</button>
      <button class="chip" data-query="auth token refresh logic">auth token refresh</button>
      <button class="chip" data-query="submit button loading state">submit loading state</button>
    </div>
  </div>

  <!-- Toolbar -->
  <div class="toolbar">
    <span id="status"></span>
    <button id="clearBtn" title="Remove highlight from editor">Clear glow</button>
  </div>

  <div class="divider"></div>

  <!-- Results / empty states -->
  <div id="results">
    <div class="pre-search">
      <div class="pre-search-title">Describe what you remember</div>
      <div class="pre-search-body">Jump finds the closest match in your codebase and opens it instantly.</div>
    </div>
  </div>

  <script>
    const vscode    = acquireVsCodeApi();
    const queryEl   = document.getElementById('query');
    const jumpBtn   = document.getElementById('jumpBtn');
    const clearBtn  = document.getElementById('clearBtn');
    const statusEl  = document.getElementById('status');
    const resultsEl = document.getElementById('results');

    let searchSeq    = 0;
    let debounceTimer = null;

    // ---- Search -------------------------------------------------------

    function search() {
      const query = queryEl.value.trim();
      if (!query) return;
      const seq = ++searchSeq;
      jumpBtn.disabled = true;
      statusEl.textContent = 'Searching...';
      showLoading();
      vscode.postMessage({ type: 'search', query: query, seq: seq });
    }

    function scheduleSearch() {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(search, 320);
    }

    jumpBtn.addEventListener('click', function() {
      clearTimeout(debounceTimer);
      search();
    });

    queryEl.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        clearTimeout(debounceTimer);
        search();
      }
    });

    queryEl.addEventListener('input', scheduleSearch);

    // Example chips
    document.querySelectorAll('.chip').forEach(function(chip) {
      chip.addEventListener('click', function() {
        queryEl.value = chip.getAttribute('data-query');
        clearTimeout(debounceTimer);
        queryEl.focus();
        search();
      });
    });

    clearBtn.addEventListener('click', function() {
      vscode.postMessage({ type: 'clearHighlight' });
      clearBtn.classList.remove('visible');
      statusEl.textContent = 'Glow cleared';
    });

    // ---- Rendering ----------------------------------------------------

    function showLoading() {
      clearBtn.classList.remove('visible');
      resultsEl.innerHTML =
        '<div class="loading">' +
          '<div class="dot"></div><div class="dot"></div><div class="dot"></div>' +
        '</div>';
    }

    function confClass(pct) {
      if (pct >= 80) return 'high';
      if (pct >= 65) return 'mid';
      return 'low';
    }

    function splitPath(p) {
      var idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\\\'));
      if (idx === -1) return { dir: '', file: p };
      return { dir: p.slice(0, idx + 1), file: p.slice(idx + 1) };
    }

    function esc(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function renderResults(results) {
      var frag = document.createDocumentFragment();

      if (!results || results.length === 0) {
        var el = document.createElement('div');
        el.className = 'empty';
        el.innerHTML =
          '<div class="empty-title">No matches found</div>' +
          '<div class="empty-body">Try simpler or fewer keywords.</div>';
        frag.appendChild(el);
        resultsEl.innerHTML = '';
        resultsEl.appendChild(frag);
        return;
      }

      results.forEach(function(result, idx) {
        var isBest = idx === 0;
        var cls    = confClass(result.confidence);
        var parts  = splitPath(result.relativePath);
        var terms  = result.matchedTerms || [];

        var card = document.createElement('div');
        card.className = 'card' + (isBest ? ' best' : '');

        // Header (best only)
        var headerHtml = isBest
          ? '<div class="card-header">' +
              '<span class="best-badge">Best match</span>' +
              '<span class="conf ' + cls + '">' + result.confidence + '%</span>' +
            '</div>'
          : '';

        // Path + preview
        var pathHtml =
          '<div class="card-path">' +
            '<span class="path-dir">' + esc(parts.dir) + '</span>' +
            '<span class="path-file">' + esc(parts.file) + '</span>' +
            '<span class="path-line">:' + result.line + '</span>' +
          '</div>' +
          '<div class="card-code">' + esc(result.text.trim()) + '</div>';

        // Footer
        var confPill = !isBest
          ? '<span class="conf ' + cls + '">' + result.confidence + '%</span>'
          : '<span></span>';

        var footerHtml =
          '<div class="card-footer">' +
            confPill +
            '<button class="explain-btn">Why?</button>' +
          '</div>';

        // Explain panel
        var pillsHtml = terms.length
          ? '<span class="explain-label">Matched keywords</span>' +
            terms.map(function(t) {
              return '<span class="match-pill">' + esc(t) + '</span>';
            }).join('')
          : '';

        var explainHtml = '<div class="explain-row" hidden>' + pillsHtml + '</div>';

        card.innerHTML = headerHtml + pathHtml + footerHtml + explainHtml;

        card.addEventListener('click', function(e) {
          if (e.target.closest('.explain-btn')) return;
          vscode.postMessage({ type: 'jumpToResult', result: result });
        });

        var explainBtn = card.querySelector('.explain-btn');
        var explainPanel = card.querySelector('.explain-row');
        explainBtn.addEventListener('click', function(e) {
          e.stopPropagation();
          if (explainPanel.hasAttribute('hidden')) {
            explainPanel.removeAttribute('hidden');
            explainBtn.textContent = 'Hide';
          } else {
            explainPanel.setAttribute('hidden', '');
            explainBtn.textContent = 'Why?';
          }
        });

        frag.appendChild(card);
      });

      // Single write — zero flicker
      resultsEl.innerHTML = '';
      resultsEl.appendChild(frag);
    }

    // ---- Message bus --------------------------------------------------

    window.addEventListener('message', function(event) {
      var msg = event.data;
      switch (msg.type) {

        case 'searchResults':
          if (msg.seq !== searchSeq) break;
          jumpBtn.disabled = false;
          statusEl.textContent = msg.results.length
            ? msg.results.length + ' result' + (msg.results.length !== 1 ? 's' : '')
            : '';
          if (msg.results.length > 0) clearBtn.classList.add('visible');
          renderResults(msg.results);
          break;

        case 'searchError':
          if (msg.seq !== searchSeq) break;
          jumpBtn.disabled = false;
          statusEl.textContent = 'Error';
          resultsEl.innerHTML =
            '<div class="empty">' +
              '<div class="empty-title">Something went wrong</div>' +
              '<div class="empty-body">' + esc(msg.message) + '</div>' +
            '</div>';
          break;
      }
    });
  </script>
</body>
</html>`;
  }
}
