import * as assert from 'assert';
import * as vscode from 'vscode';

/**
 * Opens the lines as a PML document indented with 3 spaces, puts the cursor at the end of the given line,
 * types the text one character at a time (as a user would), and returns the resulting lines.
 */
async function typeAt(lines: string[], line: number, text: string): Promise<string[]> {
	const document = await vscode.workspace.openTextDocument({ language: 'pml', content: lines.join('\n') });
	const editor = await vscode.window.showTextDocument(document);
	editor.options = { insertSpaces: true, tabSize: 3, indentSize: 3 };
	const end = new vscode.Position(line, lines[line].length);
	editor.selection = new vscode.Selection(end, end);
	for (const char of text) {
		await vscode.commands.executeCommand('type', { text: char });
	}
	const result = document.getText().split('\n');
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	return result;
}

suite('Indentation', () => {
	const opensBlock = [
		'define function !!count(!items is ARRAY) is REAL',
		'define method .run()',
		'define object SAMPLE',
		'setup form !!demo dialog',
		'layout form !!demo dialog dock left',
		'LAYOUT FORM !!DEMO',
		'frame .inputs |Inputs|',
		'if (!a) then',
		'elseif (!b) then',
		'else',
		'do !i values !items',
		'handle any',
		'elsehandle (41, 12)',
		'DEFINE METHOD .Upper()',
		'IF (!A) THEN',
	];
	for (const opener of opensBlock) {
		test(`Enter after "${opener}" indents`, async () => {
			const lines = await typeAt([opener], 0, '\n');
			assert.strictEqual(lines[1], '   ');
		});
	}

	test('Enter inside a nested block indents one more level', async () => {
		const lines = await typeAt(['define method .run()', '   do !i values !items'], 1, '\n');
		assert.strictEqual(lines[2], '      ');
	});

	const staysLevel = [
		'!total = !total + 1',
		'if (!a) then return endif',
		'-- define method .inComment()',
		'endmethod',
		'button .apply |Apply| callback |!this.apply()|',
	];
	for (const line of staysLevel) {
		test(`Enter after "${line}" keeps the indentation`, async () => {
			const lines = await typeAt([line], 0, '\n');
			assert.strictEqual(lines[1], '');
		});
	}

	const closers = ['endif', 'enddo', 'endhandle', 'endmethod', 'exit', 'ENDIF'];
	for (const closer of closers) {
		test(`typing "${closer}" outdents the line`, async () => {
			const lines = await typeAt(['do !i values !items', '   !a = !i', '   '], 2, closer);
			assert.strictEqual(lines[2], closer);
		});
	}

	test('typing "else" outdents to the level of its if', async () => {
		const lines = await typeAt(['define method .run()', '   if (!a) then', '      !b = 1', '      '], 3, 'else');
		assert.strictEqual(lines[3], '   else');
	});
});
