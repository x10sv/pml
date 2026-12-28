import * as vscode from 'vscode';

/** Where a position or character sits: in code, a comment or a string. */
export type TextContext = 'code' | 'comment' | 'string';

interface ScannedLine {
	/** Context of each character. Quote characters count as string, comment markers as comment. */
	chars: TextContext[];
	/** Context of a cursor at each offset 0..length, i.e. after the characters before it. */
	cursor: TextContext[];
	/** Whether a `($` block comment is still open at the end of the line. */
	inBlockComment: boolean;
}

/**
 * Scans one line of PML.
 *
 * Comments: a line whose first non-blank text is `--`, `$*` to the end of the line, and `($ ... $)` blocks,
 * which may span lines. Strings: `'...'` and `|...|`, which end at the end of the line.
 */
function scanLine(text: string, inBlockComment: boolean): ScannedLine {
	const chars: TextContext[] = new Array(text.length).fill('code');
	const cursor: TextContext[] = new Array(text.length + 1).fill('code');
	cursor[0] = inBlockComment ? 'comment' : 'code';

	if (!inBlockComment && text.trimStart().startsWith('--')) {
		const start = text.indexOf('--');
		for (let i = start; i < text.length; i++) {
			chars[i] = 'comment';
		}
		for (let i = start + 2; i <= text.length; i++) {
			cursor[i] = 'comment';
		}
		return { chars, cursor, inBlockComment: false };
	}

	let quote: string | undefined;
	let i = 0;
	while (i < text.length) {
		if (inBlockComment) {
			chars[i] = 'comment';
			if (text.startsWith('$)', i)) {
				chars[i + 1] = 'comment';
				cursor[i + 1] = 'comment';
				cursor[i + 2] = 'code';
				inBlockComment = false;
				i += 2;
			} else {
				cursor[i + 1] = 'comment';
				i++;
			}
			continue;
		}

		const char = text[i];
		if (quote) {
			chars[i] = 'string';
			if (char === quote) {
				quote = undefined;
			}
			cursor[i + 1] = quote ? 'string' : 'code';
			i++;
		} else if (char === '\'' || char === '|') {
			chars[i] = 'string';
			quote = char;
			cursor[i + 1] = 'string';
			i++;
		} else if (text.startsWith('$*', i)) {
			for (let j = i; j < text.length; j++) {
				chars[j] = 'comment';
			}
			for (let j = i + 2; j <= text.length; j++) {
				cursor[j] = 'comment';
			}
			break;
		} else if (text.startsWith('($', i)) {
			chars[i] = 'comment';
			chars[i + 1] = 'comment';
			cursor[i + 2] = 'comment';
			inBlockComment = true;
			i += 2;
		} else {
			i++;
		}
	}

	return { chars, cursor, inBlockComment };
}

/** Classifies a cursor position in a PML document. */
export function textContextAt(document: vscode.TextDocument, position: vscode.Position): TextContext {
	let inBlockComment = false;
	for (let line = 0; line < position.line; line++) {
		inBlockComment = scanLine(document.lineAt(line).text, inBlockComment).inBlockComment;
	}
	return scanLine(document.lineAt(position.line).text, inBlockComment).cursor[position.character];
}

/** First and last line of every `($ ... $)` comment that spans more than one line (unclosed: to the last line). */
export function blockCommentLines(lines: readonly string[]): { start: number; end: number }[] {
	const blocks: { start: number; end: number }[] = [];
	let inBlockComment = false;
	let start = -1;
	lines.forEach((text, line) => {
		const wasIn = inBlockComment;
		inBlockComment = scanLine(text, inBlockComment).inBlockComment;
		if (!wasIn && inBlockComment) {
			start = line;
		} else if (wasIn && !inBlockComment) {
			blocks.push({ start, end: line });
		}
	});
	if (inBlockComment && start < lines.length - 1) {
		blocks.push({ start, end: lines.length - 1 });
	}
	return blocks;
}

/**
 * Returns the lines with every comment and string character replaced by a space, so keywords inside them
 * are never mistaken for code. Positions stay the same as in the original lines.
 */
export function codeOnly(lines: readonly string[]): string[] {
	let inBlockComment = false;
	return lines.map(text => {
		const scanned = scanLine(text, inBlockComment);
		inBlockComment = scanned.inBlockComment;
		return Array.from(text, (char, i) => scanned.chars[i] === 'code' ? char : ' ').join('');
	});
}
