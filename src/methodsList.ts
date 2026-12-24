import * as vscode from 'vscode';

/**
 * The "Methods defined" table that AVEVA's PMLLIB forms and objects carry in their header:
 *
 *   -- Methods defined:
 *   --
 *   --  Method call                      Return              Description
 *   --  ===========                      ======              ===========
 *   --  addModule(REAL)                  -                   Add a module to the messages list
 */

export interface MethodEntry {
	/** `name(TYPE,TYPE)`, as AVEVA writes it. */
	call: string;
	/** Return type, or `-`. */
	returns: string;
	description: string;
}

const RULE = '------------------------------------------------------------------------';
const TITLE = '-- Methods defined:';
const DEFINE = /^\s*define\s+method\s+\.(\w+)\s*\(([^)]*)\)\s*(?:is\s+(\w+))?/i;
/** A table row: `--  call   return   description`, columns at least two spaces apart. */
const ROW = /^--\s{2}(\S+)\s{2,}(\S+)(?:\s{2,}(.*))?$/;

/** `(!a is REAL, !b is STRING, !c)` → `(REAL,STRING,ANY)`. */
function argumentTypes(parameters: string): string {
	const types = parameters.split(',').map(parameter => parameter.trim()).filter(Boolean)
		.map(parameter => /\bis\s+(\w+)/i.exec(parameter)?.[1].toUpperCase() ?? 'ANY');
	return `(${types.join(',')})`;
}

/** Text of a comment line without `--`, `--|` and surrounding spaces; empty for rules like `------`. */
function commentText(line: string): string {
	const text = line.replace(/^\s*--\|?/, '').trim();
	return /^[-=|*\s]*$/.test(text) ? '' : text;
}

/** The description in the comment block right above a `define method` line. */
function descriptionAbove(lines: readonly string[], defineLine: number): string {
	let line = defineLine - 1;
	while (line >= 0 && lines[line].trim() === '') {
		line--;
	}
	const block: string[] = [];
	for (; line >= 0 && /^\s*--/.test(lines[line]); line--) {
		block.unshift(commentText(lines[line]));
	}
	const meaningful = block.filter(Boolean);
	const index = block.findIndex(text => /^description\s*:/i.test(text));
	if (index >= 0) {
		// "Description: text" on one line, or AVEVA's "Description:" with the text on the lines below.
		const sameLine = block[index].replace(/^description\s*:\s*/i, '');
		if (sameLine) {
			return sameLine;
		}
		const below: string[] = [];
		for (let i = index + 1; i < block.length && block[i] && !/^[\w ]+:/.test(block[i]); i++) {
			below.push(block[i]);
		}
		return below.join(' ');
	}
	// A short comment such as "-- Counts the set items" (but not an AVEVA "Method: name" block).
	return meaningful.length > 0 && meaningful.length <= 2 && !/^[\w ]+:/.test(meaningful[0]) ? meaningful[0] : '';
}

/** The methods of the file, sorted by call, with descriptions from the comment above each one. */
export function methodEntries(lines: readonly string[]): MethodEntry[] {
	const entries: MethodEntry[] = [];
	lines.forEach((line, index) => {
		const match = DEFINE.exec(line);
		if (match) {
			entries.push({
				call: match[1] + argumentTypes(match[2]),
				returns: match[3]?.toUpperCase() ?? '-',
				description: descriptionAbove(lines, index),
			});
		}
	});
	return entries.sort((a, b) => a.call.toLowerCase().localeCompare(b.call.toLowerCase()));
}

function tableLines(entries: MethodEntry[]): string[] {
	const callWidth = Math.max(33, ...entries.map(entry => entry.call.length + 2));
	const returnWidth = Math.max(20, ...entries.map(entry => entry.returns.length + 2));
	const row = (call: string, returns: string, description: string) =>
		`--  ${call.padEnd(callWidth)}${returns.padEnd(returnWidth)}${description}`.trimEnd();
	return [
		row('Method call', 'Return', 'Description'),
		row('===========', '======', '==========='),
		...entries.map(entry => row(entry.call, entry.returns, entry.description)),
	];
}

/** Where the existing table is: the header row up to the last method row. */
function findTable(lines: readonly string[]): { start: number; end: number } | undefined {
	const title = lines.findIndex(line => /^--\s*methods defined\s*:/i.test(line.trim()));
	if (title < 0) {
		return undefined;
	}
	const header = lines.findIndex((line, index) => index > title && /^--\s+method call\b/i.test(line));
	if (header < 0 || header > title + 3) {
		return undefined;
	}
	let end = header;
	while (end + 1 < lines.length && (ROW.test(lines[end + 1]) || /^--\s+=+/.test(lines[end + 1]))) {
		end++;
	}
	return { start: header, end };
}

/** Where a new section goes: after the header comment at the top of the file, or at the top. */
function insertionLine(lines: readonly string[]): number {
	let line = 0;
	while (line < lines.length && /^\s*--/.test(lines[line])) {
		line++;
	}
	return line;
}

/**
 * The file's lines with an up-to-date methods table, or undefined when the file has no methods.
 * Descriptions already in the table win over the comment above the method, so nothing typed by hand is lost.
 */
export function updateMethodsList(lines: readonly string[]): string[] | undefined {
	const entries = methodEntries(lines);
	if (entries.length === 0) {
		return undefined;
	}
	const table = findTable(lines);
	if (table) {
		const known = new Map<string, string>();
		for (const line of lines.slice(table.start + 2, table.end + 1)) {
			const match = ROW.exec(line);
			if (match?.[3]) {
				known.set(match[1].toLowerCase(), match[3].trim());
			}
		}
		for (const entry of entries) {
			entry.description = known.get(entry.call.toLowerCase()) ?? entry.description;
		}
		return [...lines.slice(0, table.start), ...tableLines(entries), ...lines.slice(table.end + 1)];
	}

	const at = insertionLine(lines);
	const hasHeader = at > 0;
	const section = [
		// After a header that ends with a rule, the section continues it; otherwise it brings its own.
		...(hasHeader && commentText(lines[at - 1]) === '' && /-{10,}/.test(lines[at - 1]) ? [] : [RULE]),
		'--',
		TITLE,
		'--',
		...tableLines(entries),
		'--',
		RULE,
		...(at < lines.length && lines[at].trim() !== '' ? [''] : []),
	];
	return [...lines.slice(0, at), ...section, ...lines.slice(at)];
}

export function registerMethodsList(context: vscode.ExtensionContext): void {
	context.subscriptions.push(vscode.commands.registerTextEditorCommand('pml.updateMethodsList', (editor, edit) => {
		const document = editor.document;
		const lines = Array.from({ length: document.lineCount }, (_, i) => document.lineAt(i).text);
		const updated = updateMethodsList(lines);
		if (!updated) {
			void vscode.window.showInformationMessage('PML: this file has no "define method" to list.');
			return;
		}
		const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
		const whole = new vscode.Range(0, 0, document.lineCount - 1, document.lineAt(document.lineCount - 1).text.length);
		edit.replace(whole, updated.join(eol));
	}));
}
