import * as path from 'path';
import * as vscode from 'vscode';
import { formatEdits, formatOptions } from './formatter';

/** Files already checked in this session, so the question is asked at most once per file. */
const checked = new Set<string>();

/**
 * When a PML file whose indentation doesn't follow its blocks is opened, offer to format it.
 * Nothing changes unless the user picks Format. Setting: pml.format.offerOnOpen.
 */
export function registerFormatOffer(context: vscode.ExtensionContext): void {
	context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(editor => {
		if (editor) {
			void offerToFormat(editor);
		}
	}));
	if (vscode.window.activeTextEditor) {
		void offerToFormat(vscode.window.activeTextEditor);
	}
}

async function offerToFormat(editor: vscode.TextEditor): Promise<void> {
	const document = editor.document;
	const key = document.uri.toString();
	if (document.languageId !== 'pml' || document.uri.scheme !== 'file' || checked.has(key)) {
		return;
	}
	checked.add(key);

	const settings = vscode.workspace.getConfiguration('pml.format', document);
	if (!settings.get<boolean>('offerOnOpen', true)) {
		return;
	}

	// The editor's options follow the file's own indentation (editor.detectIndentation), so a file that is
	// indented consistently, with tabs or spaces, is not reported.
	const options = () => formatOptions({
		insertSpaces: editor.options.insertSpaces as boolean,
		tabSize: editor.options.tabSize as number,
	}, document);
	const lineCount = formatEdits(document, options()).length;
	if (!lineCount) {
		return;
	}

	const name = path.basename(document.fileName);
	const choice = await vscode.window.showInformationMessage(
		`${name}: the indentation of ${lineCount} line${lineCount === 1 ? '' : 's'} doesn't follow the PML blocks. Format the file?`,
		'Format', 'Not now', 'Don\'t ask again');

	if (choice === 'Format') {
		const edit = new vscode.WorkspaceEdit();
		edit.set(document.uri, formatEdits(document, options()));
		await vscode.workspace.applyEdit(edit);
	} else if (choice === 'Don\'t ask again') {
		await settings.update('offerOnOpen', false, vscode.ConfigurationTarget.Global);
	}
}
