import * as vscode from 'vscode';
import { SidebarProvider } from './sidebar/SidebarProvider';
import { clearHighlight } from './editor/highlighter';

export function activate(context: vscode.ExtensionContext) {
  const sidebarProvider = new SidebarProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('jump.sidebarView', sidebarProvider)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jump.openSidebar', () => {
      vscode.commands.executeCommand('workbench.view.extension.jump-sidebar');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jump.runSearch', async (query?: string) => {
      if (query) {
        sidebarProvider.handleSearch(query);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('jump.clearHighlight', () => {
      clearHighlight();
    })
  );
}

export function deactivate() {
  clearHighlight();
}
