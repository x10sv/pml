import * as assert from 'assert';
import * as vscode from 'vscode';
import { TextContext, textContextAt } from '../textContext';

const CURSOR = '‸';

/** Opens the text (with one ‸ marking the cursor) as a PML document and returns the context at the cursor. */
async function contextOf(textWithCursor: string): Promise<TextContext> {
	const offset = textWithCursor.indexOf(CURSOR);
	assert.ok(offset >= 0, 'test text needs a cursor marker');
	const document = await vscode.workspace.openTextDocument({ language: 'pml', content: textWithCursor.replace(CURSOR, '') });
	return textContextAt(document, document.positionAt(offset));
}

suite('Text context', () => {
	const cases: [string, TextContext][] = [
		['!total = ‸', 'code'],
		['-- a comment ‸', 'comment'],
		['   -- indented comment ‸', 'comment'],
		['‸-- before the comment marker', 'code'],
		['!total = 0 $* inline comment ‸', 'comment'],
		['!total = 0 $‸* between the two characters', 'code'],
		['($ block ‸ comment $)', 'comment'],
		['($ block\nstill in the block ‸\n$)', 'comment'],
		['($ block\n$) after the block ‸', 'code'],
		['($ one $) !a = 1 ($ two $) ‸', 'code'],
		["!name = 'in a string ‸'", 'string'],
		["!name = 'closed string' ‸", 'code'],
		['callback |!this.‸apply()|', 'string'],
		['!a = |closed| + |open ‸', 'string'],
		["!a = 'it' $* comment with an apostrophe's ‸", 'comment'],
		["!a = '-- not a comment ‸'", 'string'],
		["!a = '$* not a comment ‸'", 'string'],
		["'open string\n‸next line", 'code'],
		['-- comment with ($ inside\n‸!a = 1', 'code'],
	];

	for (const [text, expected] of cases) {
		test(`${JSON.stringify(text)} → ${expected}`, async () => {
			assert.strictEqual(await contextOf(text), expected);
		});
	}
});
