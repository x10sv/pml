import * as vscode from 'vscode';
import { parsePml, PmlNode } from './blocks';
import { documentLines } from './outline';
import { blockCommentLines, codeOnly } from './textContext';

export type KeywordCase = 'preserve' | 'lower' | 'upper';

export interface FormatOptions {
	insertSpaces: boolean;
	tabSize: number;
	keywordCase: KeywordCase;
}

/** Keywords whose case the keywordCase setting changes. Built-in types and method names are left alone. */
const KEYWORDS = [
	'define', 'function', 'method', 'object', 'endfunction', 'endmethod', 'endobject', 'member', 'is',
	'setup', 'layout', 'form', 'frame', 'exit',
	'if', 'then', 'elseif', 'else', 'endif',
	'do', 'enddo', 'values', 'indices', 'from', 'to', 'by', 'skip', 'break', 'return',
	'handle', 'elsehandle', 'endhandle', 'any',
	'and', 'or', 'not', 'eq', 'ne', 'gt', 'lt', 'ge', 'le',
	'using', 'namespace', 'var', 'golabel', 'label',
];
// A keyword is a whole word not preceded by ! (variable), . (method, member, gadget) or $ (macro syntax).
const KEYWORD_PATTERN = new RegExp(`(?<![!.$\\w])(${KEYWORDS.join('|')})(?!\\w)`, 'gi');

/** Indentation level of each line: the number of blocks it sits inside. */
function indentLevels(lines: readonly string[]): number[] {
	const levels = new Array(lines.length).fill(0);
	const visit = (nodes: PmlNode[]) => {
		for (const node of nodes) {
			// Inside: after the opener, before the closer (or to the end when there is no closer).
			const last = node.closed ? node.endLine - 1 : node.endLine;
			for (let line = node.startLine + 1; line <= last; line++) {
				if (!node.branches.includes(line)) {
					levels[line]++;
				}
			}
			visit(node.children);
		}
	};
	visit(parsePml(lines));
	return levels;
}

/**
 * Formats PML: re-indents every line by its block depth and, if asked, changes the case of keywords.
 * Only leading whitespace and keyword case change. Lines inside a `($ ... $)` comment (after its first line)
 * and `$P` lines are kept exactly; blank lines become empty.
 */
export function formatLines(lines: readonly string[], options: FormatOptions): string[] {
	const levels = indentLevels(lines);
	const code = codeOnly(lines);
	const unit = options.insertSpaces ? ' '.repeat(options.tabSize) : '\t';
	const keep = new Set<number>();
	for (const { start, end } of blockCommentLines(lines)) {
		for (let line = start + 1; line <= end; line++) {
			keep.add(line);
		}
	}

	return lines.map((text, line) => {
		const content = text.trimStart();
		if (keep.has(line) || /^\$p/i.test(content)) {
			return text;
		}
		if (!content) {
			return '';
		}
		let body = content;
		if (options.keywordCase !== 'preserve') {
			const offset = text.length - content.length;
			const codeBody = code[line].substring(offset);
			body = applyKeywordCase(content, codeBody, options.keywordCase);
		}
		return unit.repeat(levels[line]) + body;
	});
}

/** Changes keyword case in `text`, only where `code` (same text with comments and strings blanked) has the keyword. */
function applyKeywordCase(text: string, code: string, keywordCase: KeywordCase): string {
	let result = '';
	let last = 0;
	for (const match of code.matchAll(KEYWORD_PATTERN)) {
		const start = match.index ?? 0;
		const word = text.substring(start, start + match[0].length);
		result += text.substring(last, start) + (keywordCase === 'upper' ? word.toUpperCase() : word.toLowerCase());
		last = start + match[0].length;
	}
	return result + text.substring(last);
}

export function formatOptions(options: vscode.FormattingOptions, document: vscode.TextDocument): FormatOptions {
	const keywordCase = vscode.workspace.getConfiguration('pml.format', document).get<KeywordCase>('keywordCase', 'preserve');
	return { insertSpaces: options.insertSpaces, tabSize: options.tabSize, keywordCase };
}

/** Edits that turn the given lines (all lines when no range is given) into their formatted form. */
export function formatEdits(document: vscode.TextDocument, options: FormatOptions, range?: vscode.Range): vscode.TextEdit[] {
	const lines = documentLines(document);
	const formatted = formatLines(lines, options);
	const first = range?.start.line ?? 0;
	const last = range ? (range.end.character === 0 && range.end.line > range.start.line ? range.end.line - 1 : range.end.line) : lines.length - 1;
	const edits: vscode.TextEdit[] = [];
	for (let line = first; line <= last; line++) {
		if (formatted[line] !== lines[line]) {
			edits.push(vscode.TextEdit.replace(document.lineAt(line).range, formatted[line]));
		}
	}
	return edits;
}

export class PmlFormattingProvider implements vscode.DocumentFormattingEditProvider, vscode.DocumentRangeFormattingEditProvider {
	provideDocumentFormattingEdits(document: vscode.TextDocument, options: vscode.FormattingOptions): vscode.TextEdit[] {
		return formatEdits(document, formatOptions(options, document));
	}

	provideDocumentRangeFormattingEdits(document: vscode.TextDocument, range: vscode.Range, options: vscode.FormattingOptions): vscode.TextEdit[] {
		return formatEdits(document, formatOptions(options, document), range);
	}
}
