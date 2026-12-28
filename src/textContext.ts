import * as vscode from 'vscode';

/** Where a position sits, as far as completion is concerned. */
export type TextContext = 'code' | 'comment' | 'string';

/**
 * Classifies a position in a PML document.
 *
 * Comments: a line whose first non-blank text is `--`, `$*` to the end of the line, and `($ ... $)` blocks,
 * which may span lines. Strings: `'...'` and `|...|`, which end at the end of the line.
 */
export function textContextAt(document: vscode.TextDocument, position: vscode.Position): TextContext {
	let inBlockComment = false;

	for (let lineNumber = 0; lineNumber <= position.line; lineNumber++) {
		const text = document.lineAt(lineNumber).text;
		const end = lineNumber === position.line ? position.character : text.length;
		let quote: string | undefined;
		let i = 0;

		if (!inBlockComment && text.trimStart().startsWith('--')) {
			if (lineNumber === position.line && end >= text.indexOf('--') + 2) {
				return 'comment';
			}
			continue;
		}

		while (i < end) {
			if (inBlockComment) {
				if (text.startsWith('$)', i)) {
					inBlockComment = false;
					i += 2;
				} else {
					i++;
				}
				continue;
			}

			const char = text[i];
			if (quote) {
				if (char === quote) {
					quote = undefined;
				}
				i++;
			} else if (char === '\'' || char === '|') {
				quote = char;
				i++;
			} else if (text.startsWith('$*', i)) {
				if (lineNumber === position.line && end >= i + 2) {
					return 'comment';
				}
				break;
			} else if (text.startsWith('($', i)) {
				inBlockComment = true;
				i += 2;
			} else {
				i++;
			}
		}

		if (lineNumber === position.line) {
			if (inBlockComment) {
				return 'comment';
			}
			return quote ? 'string' : 'code';
		}
	}

	return 'code';
}
