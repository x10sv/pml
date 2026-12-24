import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

/** What each PML file extension holds: the header's Type line and the skeleton after the header. */
const KINDS: Record<string, { type: string; skeleton: (name: string) => string[] }> = {
	'.pmlfnc': {
		type: 'Function Definition',
		skeleton: name => [`define function !!${name}($1)`, '\t$0', 'endfunction'],
	},
	'.pmlobj': {
		type: 'Object Definition',
		skeleton: name => [
			`define object ${name}`,
			'\tmember .${1:name} is ${2|STRING,REAL,BOOLEAN,ARRAY,DBREF,ANY|}',
			'endobject',
			'',
			`define method .${name}()`,
			'\t$0',
			'endmethod',
		],
	},
	'.pmlfrm': {
		type: 'Form Definition',
		// E3D syntax: layout form, which needs no VarChars.
		skeleton: name => [
			`layout form !!${name} dialog resizable`,
			'\t!this.formTitle = |${1:Title}|',
			'\t$0',
			'exit',
			'',
			`define method .${name}()`,
			'\t',
			'endmethod',
		],
	},
	'.pmlcmd': { type: 'Command Definition', skeleton: () => ['$0'] },
	'.pmlmac': { type: 'Macro', skeleton: () => ['$0'] },
	'.mac': { type: 'Macro', skeleton: () => ['$0'] },
	'.pmldat': { type: 'Data', skeleton: () => ['$0'] },
};

/** The default header, in the style of AVEVA's own PMLLIB files. The copyright line is left out without a company. */
export const DEFAULT_HEADER = [
	'------------------------------------------------------------------------',
	'-- Copyright ${year} ${company}. All rights reserved.',
	'--',
	'-- File:        ${file}',
	'--   Type:      ${type}',
	'-- Author:      ${author}',
	'-- Created:     ${date}',
	'--',
	'-- Description:',
	'--   ${description}',
	'--',
	'------------------------------------------------------------------------',
].join('\n');

/** A team's own header, relative to the workspace folder. */
export const TEAM_HEADER_FILE = path.join('.vscode', 'pml-header.txt');

export interface HeaderValues {
	company: string;
	author: string;
	file: string;
	type: string;
	date: string;
	year: string;
}

/**
 * Fills a header template. `${description}` stays in place: it becomes the first placeholder of the snippet.
 * Unknown `${...}` fields are kept as written.
 */
export function fillHeader(template: string, values: HeaderValues): string {
	const lines = template.replace(/\r\n/g, '\n').replace(/\n+$/, '').split('\n')
		// Without a company the copyright line would read "Copyright 2026 . All rights reserved."
		.filter(line => values.company || !line.includes('${company}'));
	return lines.join('\n').replace(/\$\{(\w+)\}/g, (field, name: string) =>
		name in values ? values[name as keyof HeaderValues] : field);
}

function headerValues(document: vscode.TextDocument): HeaderValues {
	const settings = vscode.workspace.getConfiguration('pml.header', document);
	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	const extension = path.extname(document.fileName).toLowerCase();
	return {
		company: settings.get<string>('company', '').trim(),
		author: settings.get<string>('author', '').trim() || os.userInfo().username,
		file: path.basename(document.fileName),
		type: KINDS[extension]?.type ?? 'PML',
		date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
		year: String(now.getFullYear()),
	};
}

function headerTemplate(document: vscode.TextDocument): string {
	const folder = vscode.workspace.getWorkspaceFolder(document.uri);
	if (folder) {
		try {
			return fs.readFileSync(path.join(folder.uri.fsPath, TEAM_HEADER_FILE), 'utf8');
		} catch {
			// No team header: use the default.
		}
	}
	return DEFAULT_HEADER;
}

/** The header as a snippet whose first placeholder is the description. */
export function headerSnippet(document: vscode.TextDocument): vscode.SnippetString {
	const snippet = new vscode.SnippetString();
	const [before, ...after] = fillHeader(headerTemplate(document), headerValues(document)).split('${description}');
	snippet.appendText(before);
	if (after.length) {
		snippet.appendPlaceholder('Description');
		snippet.appendText(after.join('${description}'));
	}
	return snippet.appendText('\n');
}

/** Header plus the skeleton for the file's extension, named after the file. */
export function fileSnippet(document: vscode.TextDocument): vscode.SnippetString {
	const name = path.basename(document.fileName, path.extname(document.fileName));
	const kind = KINDS[path.extname(document.fileName).toLowerCase()];
	const snippet = headerSnippet(document);
	// The description is placeholder 1 in the header, so the skeleton's placeholders move up by one.
	const body = (kind?.skeleton(name) ?? ['$0']).join('\n')
		.replace(/\$(\d+)|\$\{(\d+)/g, (match, plain: string, braced: string) =>
			plain !== undefined ? (plain === '0' ? '$0' : `$${Number(plain) + 1}`) : `\${${Number(braced) + 1}`);
	snippet.value += '\n' + body + '\n';
	return snippet;
}

/** A file just created, or empty and created in the last half minute: worth filling. */
function isNew(document: vscode.TextDocument, created: Set<string>): boolean {
	if (document.uri.scheme !== 'file' || document.languageId !== 'pml' || document.getText().trim() !== '') {
		return false;
	}
	if (created.has(document.uri.toString())) {
		return true;
	}
	try {
		return Date.now() - fs.statSync(document.uri.fsPath).birthtimeMs < 30_000;
	} catch {
		return false;
	}
}

export function registerFileTemplates(context: vscode.ExtensionContext): void {
	const created = new Set<string>();
	const filled = new Set<string>();

	const fillIfNew = (editor: vscode.TextEditor | undefined) => {
		if (!editor || !vscode.workspace.getConfiguration('pml.newFile', editor.document).get<boolean>('template', true)) {
			return;
		}
		const key = editor.document.uri.toString();
		if (filled.has(key) || !isNew(editor.document, created)) {
			return;
		}
		filled.add(key);
		created.delete(key);
		void editor.insertSnippet(fileSnippet(editor.document), new vscode.Position(0, 0));
	};

	context.subscriptions.push(
		vscode.workspace.onDidCreateFiles(event => {
			for (const uri of event.files) {
				created.add(uri.toString());
			}
			fillIfNew(vscode.window.activeTextEditor);
		}),
		vscode.window.onDidChangeActiveTextEditor(fillIfNew),
		vscode.commands.registerTextEditorCommand('pml.insertFileTemplate', editor => {
			if (editor.document.getText().trim() !== '') {
				void vscode.window.showInformationMessage('PML: the file template goes into an empty file. Use "PML: Insert Header" for a file with code.');
				return;
			}
			void editor.insertSnippet(fileSnippet(editor.document), new vscode.Position(0, 0));
		}),
		vscode.commands.registerTextEditorCommand('pml.insertHeader', editor => {
			void editor.insertSnippet(headerSnippet(editor.document), new vscode.Position(0, 0));
		}),
		// "header" in the suggestions, for files that have code already.
		vscode.languages.registerCompletionItemProvider('pml', {
			provideCompletionItems(document, position) {
				if (!/^\s*\w*$/.test(document.lineAt(position).text.substring(0, position.character))) {
					return undefined;
				}
				const item = new vscode.CompletionItem('header', vscode.CompletionItemKind.Snippet);
				item.detail = 'PML file header';
				item.documentation = 'Copyright, file, type, author, date and description, in the style of AVEVA\'s PMLLIB files.';
				item.insertText = headerSnippet(document);
				const line = document.lineAt(position.line);
				item.range = new vscode.Range(position.line, line.firstNonWhitespaceCharacterIndex, position.line, position.character);
				return [item];
			},
		}),
	);

	fillIfNew(vscode.window.activeTextEditor);
}
