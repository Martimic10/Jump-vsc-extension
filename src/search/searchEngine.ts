import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

export interface SearchResult {
  filePath: string;
  relativePath: string;
  line: number;
  text: string;
  score: number;
  confidence: number;   // 50-95, normalized percentage
  matchedTerms: string[]; // which query terms matched this line
}

const MAX_FILES          = 250;
const MAX_MATCHES        = 300;  // reduced from 1000 for speed
const TOP_N              = 5;
const EARLY_EXIT_STRONG  = 60;   // stop scanning once we have this many multi-term hits

const IGNORE_PATTERN =
  '{**/node_modules/**,**/.git/**,**/dist/**,**/build/**,**/coverage/**,**/out/**}';

const FILE_GLOB =
  '**/*.{ts,tsx,js,jsx,mjs,cjs,py,go,rs,java,cs,cpp,c,h,rb,php,swift,kt,vue,svelte,html,css,scss,json,yaml,yml,md,sh,bash,zsh}';

const FUNCTION_KEYWORDS = [
  'validate', 'check', 'handle', 'submit', 'process', 'verify',
  'parse', 'format', 'render', 'update', 'create', 'delete',
  'fetch', 'load', 'save', 'init', 'compute', 'calculate',
];

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export async function runSearch(query: string): Promise<SearchResult[]> {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    vscode.window.showWarningMessage('Jump: No workspace folder is open.');
    return [];
  }

  const terms = tokenize(query);
  if (terms.length === 0) return [];

  const rootUri = workspaceFolders[0].uri;

  const allFiles = await vscode.workspace.findFiles(FILE_GLOB, IGNORE_PATTERN);
  const files = allFiles.slice(0, MAX_FILES);

  const candidates: SearchResult[] = [];
  let strongHits = 0;

  for (const fileUri of files) {
    if (candidates.length >= MAX_MATCHES) break;
    if (strongHits >= EARLY_EXIT_STRONG) break;  // enough quality hits found

    const { hits, strong } = scanFile(fileUri, rootUri, terms, MAX_MATCHES - candidates.length);
    candidates.push(...hits);
    strongHits += strong;
  }

  return rankResults(candidates, terms);
}

// ---------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------

function scanFile(
  fileUri: vscode.Uri,
  rootUri: vscode.Uri,
  terms: string[],
  remaining: number
): { hits: SearchResult[]; strong: number } {
  let content: string;
  try {
    content = fs.readFileSync(fileUri.fsPath, 'utf8');
  } catch {
    return { hits: [], strong: 0 };
  }

  if (content.slice(0, 512).includes('\0')) return { hits: [], strong: 0 };

  const relativePath = path.relative(rootUri.fsPath, fileUri.fsPath);
  const lines = content.split('\n');
  const hits: SearchResult[] = [];
  let strong = 0;

  for (let i = 0; i < lines.length; i++) {
    if (hits.length >= remaining) break;

    const lineText = lines[i];
    if (lineText.trim().length === 0) continue;

    const lower = lineText.toLowerCase();
    const matched = terms.filter((t) => lower.includes(t));
    if (matched.length === 0) continue;

    hits.push({
      filePath: fileUri.fsPath,
      relativePath,
      line: i + 1,
      text: lineText,
      score: 0,
      confidence: 0,
      matchedTerms: matched,
    });

    if (matched.length >= 2) strong++;
  }

  return { hits, strong };
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

function rankResults(candidates: SearchResult[], terms: string[]): SearchResult[] {
  if (candidates.length === 0) return [];

  const matchedLinesByFile = new Map<string, Set<number>>();
  for (const c of candidates) {
    if (!matchedLinesByFile.has(c.filePath)) {
      matchedLinesByFile.set(c.filePath, new Set());
    }
    matchedLinesByFile.get(c.filePath)!.add(c.line);
  }

  for (const candidate of candidates) {
    candidate.score = scoreCandidate(
      candidate,
      terms,
      matchedLinesByFile.get(candidate.filePath)!
    );
  }

  const scores = candidates.map((c) => c.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const range = maxScore - minScore;

  for (const candidate of candidates) {
    candidate.confidence =
      range === 0
        ? 95
        : Math.round(50 + ((candidate.score - minScore) / range) * 45);
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, TOP_N);
}

// ---------------------------------------------------------------------------
// Scoring rules
// ---------------------------------------------------------------------------

function scoreCandidate(
  candidate: SearchResult,
  terms: string[],
  matchedLinesInFile: Set<number>
): number {
  const lower = candidate.text.toLowerCase();
  const filename = path.basename(candidate.relativePath).toLowerCase();
  let score = 0;

  // Rule 1: per-term line match (+25 each)
  let matchCount = 0;
  for (const term of terms) {
    if (lower.includes(term)) {
      score += 25;
      matchCount++;
    }
  }

  // Rule 2: multi-keyword bonus (+20 when >=2 terms hit same line)
  if (matchCount >= 2) score += 20;

  // Rule 3: proximity bonus (+10 per neighbouring matched line within +-2)
  for (let delta = 1; delta <= 2; delta++) {
    if (matchedLinesInFile.has(candidate.line - delta)) score += 10;
    if (matchedLinesInFile.has(candidate.line + delta)) score += 10;
  }

  // Rule 4: filename match (+8 per term in filename)
  for (const term of terms) {
    if (filename.includes(term)) score += 8;
  }

  // Rule 5: short/clean line bonus (up to +5, linear over 20-120 chars)
  const len = candidate.text.trim().length;
  if (len <= 120) {
    score += Math.max(0, Math.round(5 * (1 - (len - 20) / 100)));
  }

  // Rule 6: function-like semantic keyword (+6, at most once)
  if (FUNCTION_KEYWORDS.some((kw) => lower.includes(kw))) score += 6;

  return score;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s_\-./\\()\[\]{},;:'"!?@#$%^&*+=|<>~`]+/)
    .filter((t) => t.length > 1);
}
