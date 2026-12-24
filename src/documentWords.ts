import * as vscode from 'vscode';
import keywords from './keywords.json';

const KEYWORDS = new Set(keywords.map(keyword => keyword.toLowerCase()));

/** Words of at least three characters, not part of a variable (`!name`, `!!name`) or a `$` substitution. */
const WORD = /(?<![!$\w])[A-Za-z_]\w{2,}/g;

/** The most words offered, so a very large file doesn't flood the list. */
const MAX_WORDS = 5000;

/**
 * Words already typed in the file, like Notepad++ offers them.
 *
 * VS Code adds its own word suggestions only when no extension returns any, and the keyword
 * provider always does, so without this the file's own words never appear.
 */
export class DocumentWords implements vscode.CompletionItemProvider {
	provideCompletionItems(document: vscode.TextDocument, position: vscode.Position): vscode.CompletionItem[] | undefined {
		const line = document.lineAt(position).text;
		const before = line.substring(0, position.character);
		// After ! the variables are offered, after a dot the methods and gadgets: not plain words.
		if (/[!.]\w*$/.test(before)) {
			return undefined;
		}
		// The word under the cursor is the one being typed: don't offer it back unless it also appears elsewhere.
		const typed = (/\w*$/.exec(before)?.[0] ?? '') + (/^\w*/.exec(line.substring(position.character))?.[0] ?? '');

		const counts = new Map<string, number>();
		for (const match of document.getText().matchAll(WORD)) {
			const word = match[0];
			if (!KEYWORDS.has(word.toLowerCase())) {
				counts.set(word, (counts.get(word) ?? 0) + 1);
			}
		}
		if (typed && counts.get(typed) === 1) {
			counts.delete(typed);
		}

		return [...counts.keys()].slice(0, MAX_WORDS).map(word => {
			const item = new vscode.CompletionItem(word, vscode.CompletionItemKind.Text);
			// Below keywords, variables and methods when they match equally well.
			item.sortText = '~' + word;
			return item;
		});
	}
}
