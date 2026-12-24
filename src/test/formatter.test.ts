import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { FormatOptions, formatLines } from '../formatter';

const spaces3: FormatOptions = { insertSpaces: true, tabSize: 3, keywordCase: 'preserve' };

function format(lines: string[], options: Partial<FormatOptions> = {}): string[] {
	return formatLines(lines, { ...spaces3, ...options });
}

suite('Formatter', () => {
	test('re-indents a function by its blocks', () => {
		assert.deepStrictEqual(format([
			'define function !!count(!items is ARRAY) is REAL',
			'!total = 0',
			'        do !item values !items',
			'if (!item.Unset()) then',
			'  skip',
			'          endif',
			'!total = !total + 1',
			'enddo',
			'    return !total',
			'   endfunction',
		]), [
			'define function !!count(!items is ARRAY) is REAL',
			'   !total = 0',
			'   do !item values !items',
			'      if (!item.Unset()) then',
			'         skip',
			'      endif',
			'      !total = !total + 1',
			'   enddo',
			'   return !total',
			'endfunction',
		]);
	});

	test('uses tabs when the editor does', () => {
		assert.deepStrictEqual(format(['define method .a()', 'do !i values !l', '!b = 1', 'enddo', 'endmethod'], { insertSpaces: false }), [
			'define method .a()', '\tdo !i values !l', '\t\t!b = 1', '\tenddo', 'endmethod',
		]);
	});

	test('puts elseif, else and elsehandle at the level of their block', () => {
		assert.deepStrictEqual(format([
			'if (!a) then', '!x = 1', 'elseif (!b) then', '!x = 2', 'else', '!x = 3', 'endif',
			'handle any', '!y = 1', 'elsehandle (41, 12)', '!y = 2', 'endhandle',
		]), [
			'if (!a) then', '   !x = 1', 'elseif (!b) then', '   !x = 2', 'else', '   !x = 3', 'endif',
			'handle any', '   !y = 1', 'elsehandle (41, 12)', '   !y = 2', 'endhandle',
		]);
	});

	test('indents an E3D layout form like a setup form', () => {
		assert.deepStrictEqual(format([
			'layout form !!demo dialog dock left',
			'frame .inputs |Inputs|',
			'text .name |Name| width 20 is STRING',
			'exit',
			'exit',
		]), [
			'layout form !!demo dialog dock left',
			'   frame .inputs |Inputs|',
			'      text .name |Name| width 20 is STRING',
			'   exit',
			'exit',
		]);
	});

	test('indents form contents and nested frames up to their exit', () => {
		assert.deepStrictEqual(format([
			'setup form !!demo dialog',
			'title |Demo|',
			'frame .inputs |Inputs|',
			'text .name |Name| width 20 is STRING',
			'exit',
			'button .ok |OK| callback |!this.ok()|',
			'exit',
			'',
			'define method .ok()',
			'!this.hide()',
			'endmethod',
		]), [
			'setup form !!demo dialog',
			'   title |Demo|',
			'   frame .inputs |Inputs|',
			'      text .name |Name| width 20 is STRING',
			'   exit',
			'   button .ok |OK| callback |!this.ok()|',
			'exit',
			'',
			'define method .ok()',
			'   !this.hide()',
			'endmethod',
		]);
	});

	test('re-indents -- comments, keeps block comment contents and $P lines, empties blank lines', () => {
		assert.deepStrictEqual(format([
			'define method .a()',
			'-- a comment',
			'($ block comment',
			'      keep   this    spacing',
			'$)',
			'$P Progress message',
			'      ',
			'!b = 1',
			'endmethod',
		]), [
			'define method .a()',
			'   -- a comment',
			'   ($ block comment',
			'      keep   this    spacing',
			'$)',
			'$P Progress message',
			'',
			'   !b = 1',
			'endmethod',
		]);
	});

	test('only changes leading whitespace: code, strings and trailing text stay as written', () => {
		const line = "!msg   =   'if   then   endif'   $* trailing   comment";
		assert.deepStrictEqual(format(['define method .a()', line, 'endmethod']), ['define method .a()', '   ' + line, 'endmethod']);
	});

	test('keyword case: upper and lower, never inside strings, comments, variables or methods', () => {
		const lines = [
			'define method .doIt(!if is REAL)',
			"   if (!if.eq(1) and !this.do.val) then $* if in a comment",
			"      !msg = 'if then endif'",
			'   endif',
			'endmethod',
		];
		assert.deepStrictEqual(format(lines, { keywordCase: 'upper' }), [
			'DEFINE METHOD .doIt(!if IS REAL)',
			"   IF (!if.eq(1) AND !this.do.val) THEN $* if in a comment",
			"      !msg = 'if then endif'",
			'   ENDIF',
			'ENDMETHOD',
		]);
		assert.deepStrictEqual(format(format(lines, { keywordCase: 'upper' }), { keywordCase: 'lower' }), lines);
	});

	test('an unclosed block indents to the end of the file', () => {
		assert.deepStrictEqual(format(['define method .open()', '!a = 1', 'do !i values !l', '!b = 1']), [
			'define method .open()', '   !a = 1', '   do !i values !l', '      !b = 1',
		]);
	});

	test('formatting twice gives the same result, and the fixtures are already formatted', () => {
		const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		assert.ok(root);
		for (const name of fs.readdirSync(root).filter(file => /\.pml\w+$/.test(file))) {
			const lines: string[] = fs.readFileSync(path.join(root, name), 'utf8').split(/\r?\n/);
			const once = format(lines);
			assert.deepStrictEqual(once, lines, `${name} is not formatted`);
			assert.deepStrictEqual(format(once), once, `${name}: formatting is not stable`);
		}
	});
});

suite('Formatting in VS Code', () => {
	const messy = ['define method .a()', '!b = 1', 'do !i values !l', '!c = 1', 'enddo', 'endmethod'];
	const options: vscode.FormattingOptions = { insertSpaces: true, tabSize: 3 };

	async function applyEdits(document: vscode.TextDocument, edits: vscode.TextEdit[]): Promise<string[]> {
		const edit = new vscode.WorkspaceEdit();
		edit.set(document.uri, edits);
		await vscode.workspace.applyEdit(edit);
		return document.getText().split('\n');
	}

	test('Format Document', async () => {
		const document = await vscode.workspace.openTextDocument({ language: 'pml', content: messy.join('\n') });
		const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>('vscode.executeFormatDocumentProvider', document.uri, options);
		assert.deepStrictEqual(await applyEdits(document, edits), [
			'define method .a()', '   !b = 1', '   do !i values !l', '      !c = 1', '   enddo', 'endmethod',
		]);
	});

	test('Format Selection changes only the selected lines', async () => {
		const document = await vscode.workspace.openTextDocument({ language: 'pml', content: messy.join('\n') });
		const range = new vscode.Range(2, 0, 3, 6);
		const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>('vscode.executeFormatRangeProvider', document.uri, range, options);
		assert.deepStrictEqual(await applyEdits(document, edits), [
			'define method .a()', '!b = 1', '   do !i values !l', '      !c = 1', 'enddo', 'endmethod',
		]);
	});

	test('format on paste is on by default for PML files', () => {
		assert.strictEqual(vscode.workspace.getConfiguration('editor', { languageId: 'pml' }).get('formatOnPaste'), true);
	});
});
