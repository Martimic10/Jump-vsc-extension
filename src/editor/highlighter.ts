import * as vscode from 'vscode';
import { SearchResult } from '../search/searchEngine';

const AUTO_CLEAR_MS = 10_000;

// Soft yellow glow — transparent fill + amber left-border stripe.
// isWholeLine ensures the decoration spans the full editor width.
const highlightDecoration = vscode.window.createTextEditorDecorationType({
  isWholeLine: true,
  backgroundColor: 'rgba(255, 200, 0, 0.10)',
  borderWidth: '0 0 0 3px',
  borderStyle: 'solid',
  borderColor: 'rgba(255, 200, 0, 0.55)',
  overviewRulerColor: 'rgba(255, 200, 0, 0.8)',
  overviewRulerLane: vscode.OverviewRulerLane.Left,
});

// Module-level state — only one highlight is active at a time
let activeEditor: vscode.TextEditor | undefined;
let autoCleanTimer: ReturnType<typeof setTimeout> | undefined;
let editorChangeDisposable: vscode.Disposable | undefined;

/**
 * Opens the file for `result`, scrolls to the target line (centered),
 * and applies the highlight decoration.
 * Auto-clears after AUTO_CLEAR_MS and whenever the user switches files.
 */
export async function highlightResult(result: SearchResult): Promise<void> {
  const uri = vscode.Uri.file(result.filePath);
  const targetLine = result.line - 1; // VSCode lines are 0-indexed

  const document = await vscode.workspace.openTextDocument(uri);
  const editor = await vscode.window.showTextDocument(document, {
    preserveFocus: true,
    preview: false,
    viewColumn: vscode.ViewColumn.One,
  });

  const lineRange = document.lineAt(targetLine).range;

  editor.selection = new vscode.Selection(lineRange.start, lineRange.end);
  editor.revealRange(lineRange, vscode.TextEditorRevealType.InCenter);

  // Tear down any previous highlight before applying the new one
  clearHighlight();

  activeEditor = editor;
  editor.setDecorations(highlightDecoration, [lineRange]);

  // Auto-clear after timeout
  autoCleanTimer = setTimeout(clearHighlight, AUTO_CLEAR_MS);

  // Clear immediately if the user navigates to a different file
  editorChangeDisposable = vscode.window.onDidChangeActiveTextEditor((next) => {
    if (next !== activeEditor) {
      clearHighlight();
    }
  });
}

/**
 * Removes the active highlight, cancels the auto-clear timer,
 * and disposes the file-switch listener.
 */
export function clearHighlight(): void {
  if (autoCleanTimer !== undefined) {
    clearTimeout(autoCleanTimer);
    autoCleanTimer = undefined;
  }

  editorChangeDisposable?.dispose();
  editorChangeDisposable = undefined;

  if (activeEditor) {
    activeEditor.setDecorations(highlightDecoration, []);
    activeEditor = undefined;
  }
}
