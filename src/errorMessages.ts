import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

/**
 * Error descriptions for `handle (module, number)` lines.
 *
 * The texts are AVEVA's, so none are shipped. A macro written by this extension asks the product's own
 * `!!messageFile` object for every message and saves them on the user's machine; the extension reads that file.
 * Each message starts a line `@@ module number text`; lines without `@@` continue the previous text.
 */

/** `handle (41, 12)`, `elsehandle (2, 113) (2, 114)`: a handle line with error codes and nothing after them. */
const HANDLE_LINE = /^(\s*(?:else)?handle\s*((?:\(\s*\d+\s*,\s*\d+\s*\)\s*,?\s*)+))$/i;
const CODE = /\(\s*(\d+)\s*,\s*(\d+)\s*\)/g;
/** The longest description written into a comment; hover shows the full text. */
const MAX_COMMENT = 120;

export type Messages = Map<string, string>;

const key = (module: string | number, number: string | number) => `${Number(module)},${Number(number)}`;

/** Reads the exported list: `@@ module number text` lines, continued by lines without `@@`. */
export function parseMessages(text: string): Messages {
	const messages: Messages = new Map();
	let last: string | undefined;
	// PML writes the file with a UTF-8 byte order mark.
	for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
		const entry = /^@@ (\d+) (\d+) ?(.*)$/.exec(line);
		if (entry) {
			last = key(entry[1], entry[2]);
			messages.set(last, entry[3].trim());
		} else if (last && line.trim() && !/^[\s=*-]+$/.test(line)) {
			// A continued line; underlines such as ===== under a heading are left out.
			messages.set(last, `${messages.get(last)} ${line.trim()}`.trim());
		}
	}
	return messages;
}

/** The error codes of a handle line that has no comment yet, or undefined for any other line. */
export function handleCodes(line: string): [number, number][] | undefined {
	const match = HANDLE_LINE.exec(line);
	return match ? [...match[2].matchAll(CODE)].map(code => [Number(code[1]), Number(code[2])]) : undefined;
}

/** `handle (54, 25)` → `handle (54, 25) $* design elements not found`; undefined when nothing is known. */
export function describeLine(line: string, messages: Messages): string | undefined {
	const codes = handleCodes(line);
	if (!codes) {
		return undefined;
	}
	// Some messages have no text in AVEVA's list: nothing to write for those.
	const known = codes.filter(([module, number]) => messages.get(key(module, number)));
	if (known.length === 0) {
		return undefined;
	}
	const texts = known.map(([module, number]) => {
		const text = messages.get(key(module, number))!.replace(/\s+/g, ' ');
		return codes.length > 1 ? `${module},${number}: ${text}` : text;
	});
	let comment = texts.join('; ');
	if (comment.length > MAX_COMMENT) {
		comment = comment.substring(0, MAX_COMMENT - 1).trimEnd() + '…';
	}
	return `${line.trimEnd()} $* ${comment}`;
}

/** The macro that exports the messages to `target`. Our own code; it contains no AVEVA texts. */
export function exportMacro(target: string, macroFile: string): string {
	return [
		'-- Exports the PML message list for the VS Code PML extension (error descriptions on handle lines).',
		'-- Written by the extension. Run it once in E3D, UE or Admin, for each product version:',
		`--   $m/${macroFile.replace(/\\/g, '/')}`,
		'-- Each message becomes a line "@@ module number text" in the file below.',
		'',
		'if (undefined(!!messageFile)) then',
		'   $P !!messageFile is not loaded in this module: run the macro in E3D, UE or Admin.',
		'   return',
		'endif',
		'',
		`!target = |${target}|`,
		'!lines = ARRAY()',
		'!modules = !!messageFile.modules()',
		'do !module values !modules',
		'   !numbers = !!messageFile.messages(!module)',
		'   do !number values !numbers',
		'      !text = !!messageFile.getMessage(!module, !number)',
		"      !lines.append('@@ ' & !module.string() & ' ' & !number.string() & ' ' & !text)",
		'   enddo',
		'enddo',
		'',
		'!file = object FILE(!target)',
		"!file.writeFile('OVERWRITE', !lines)",
		'!count = !lines.size()',
		'$P Exported $!count messages to $!target',
		'',
	].join('\r\n');
}

function messagesPath(): string {
	const setting = vscode.workspace.getConfiguration('pml.errorMessages').get<string>('path', '').trim();
	return setting ? setting.replace(/^~(?=[\\/])/, os.homedir()) : path.join(os.homedir(), '.pml', 'messages.txt');
}

/** The exported list, re-read when the file changes; empty when there is none. */
class MessageStore {
	private file = '';
	private modified = -1;
	private messages: Messages = new Map();

	get(): Messages {
		const file = messagesPath();
		try {
			const modified = fs.statSync(file).mtimeMs;
			if (file !== this.file || modified !== this.modified) {
				this.messages = parseMessages(fs.readFileSync(file, 'utf8'));
				this.file = file;
				this.modified = modified;
			}
		} catch {
			this.messages = new Map();
			this.file = '';
			this.modified = -1;
		}
		return this.messages;
	}
}

export function registerErrorMessages(context: vscode.ExtensionContext): void {
	const store = new MessageStore();

	const describeLines = (document: vscode.TextDocument, lineNumbers: number[]): vscode.WorkspaceEdit | undefined => {
		const messages = store.get();
		if (messages.size === 0) {
			return undefined;
		}
		const edit = new vscode.WorkspaceEdit();
		let changes = 0;
		for (const lineNumber of lineNumbers) {
			const line = document.lineAt(lineNumber);
			const described = describeLine(line.text, messages);
			if (described) {
				edit.replace(document.uri, line.range, described);
				changes++;
			}
		}
		return changes ? edit : undefined;
	};

	context.subscriptions.push(
		// Enter at the end of a handle line adds the description to it.
		vscode.workspace.onDidChangeTextDocument(event => {
			const document = event.document;
			if (document.languageId !== 'pml' || event.contentChanges.length !== 1
				|| !vscode.workspace.getConfiguration('pml.errorMessages', document).get<boolean>('comment', true)) {
				return;
			}
			const change = event.contentChanges[0];
			if (!/^\r?\n[ \t]*$/.test(change.text)) {
				return;
			}
			const edit = describeLines(document, [change.range.start.line]);
			if (edit) {
				void vscode.workspace.applyEdit(edit);
			}
		}),

		vscode.languages.registerHoverProvider('pml', {
			provideHover(document, position) {
				const text = document.lineAt(position.line).text;
				if (!/^\s*(?:else)?handle\s*\(/i.test(text)) {
					return undefined;
				}
				for (const code of text.matchAll(CODE)) {
					const start = code.index ?? 0;
					if (position.character >= start && position.character <= start + code[0].length) {
						const message = store.get().get(key(code[1], code[2]));
						const markdown = new vscode.MarkdownString();
						markdown.appendMarkdown(`**Error (${Number(code[1])}, ${Number(code[2])})**\n\n`);
						// Escaped Markdown rather than appendText, which turns spaces into &nbsp;.
						markdown.appendMarkdown((message === '' ? 'This message has no text in the message list.' : message ?? 'Not in the exported message list. Run "PML: Save Error List Export Macro" to create or refresh it.')
							.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, '\\$&'));
						return new vscode.Hover(markdown, new vscode.Range(position.line, start, position.line, start + code[0].length));
					}
				}
				return undefined;
			},
		}),

		vscode.commands.registerTextEditorCommand('pml.addErrorDescriptions', async editor => {
			if (store.get().size === 0) {
				await noMessages();
				return;
			}
			const lines = Array.from({ length: editor.document.lineCount }, (_, i) => i);
			const edit = describeLines(editor.document, lines);
			if (edit) {
				await vscode.workspace.applyEdit(edit);
			} else {
				void vscode.window.showInformationMessage('PML: no handle line without a description, with codes in the message list.');
			}
		}),

		vscode.commands.registerCommand('pml.saveErrorExportMacro', async () => {
			const target = messagesPath();
			const uri = await vscode.window.showSaveDialog({
				defaultUri: vscode.Uri.file(path.join(path.dirname(target), 'pml-export-messages.pmlmac')),
				filters: { 'PML macro': ['pmlmac', 'mac'] },
				title: 'Save the macro that exports the PML message list',
			});
			if (!uri) {
				return;
			}
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.mkdirSync(path.dirname(uri.fsPath), { recursive: true });
			fs.writeFileSync(uri.fsPath, exportMacro(target, uri.fsPath));
			const run = `$m/${uri.fsPath.replace(/\\/g, '/')}`;
			const choice = await vscode.window.showInformationMessage(
				`PML: run the macro once in E3D, UE or Admin (command window: ${run}). It writes ${target}, which the extension reads.`,
				'Copy command');
			if (choice === 'Copy command') {
				await vscode.env.clipboard.writeText(run);
			}
		}),
	);
}

async function noMessages(): Promise<void> {
	const choice = await vscode.window.showInformationMessage(
		`PML: no message list at ${messagesPath()}. Save the export macro and run it once in E3D, UE or Admin.`,
		'Save Export Macro');
	if (choice) {
		await vscode.commands.executeCommand('pml.saveErrorExportMacro');
	}
}
