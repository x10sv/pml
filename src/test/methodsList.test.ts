import * as assert from 'assert';
import * as vscode from 'vscode';
import { methodEntries, updateMethodsList } from '../methodsList';

const header = [
	'------------------------------------------------------------------------',
	'-- File:        demo.pmlfrm',
	'------------------------------------------------------------------------',
];

const methods = [
	'',
	'layout form !!demo dialog',
	'exit',
	'',
	'------------------------------------------------------------------------',
	'--',
	'-- Method:      search',
	'--',
	'-- Description:',
	'--   Search a module for the passed message',
	'--',
	'-- Method Type: Function/Procedure',
	'------------------------------------------------------------------------',
	'',
	'define method .search(!module is REAL, !searchString is string) is ARRAY',
	'endmethod',
	'',
	'--| Description : Constructor',
	'define method .demo()',
	'endmethod',
	'',
	'-- Close the form',
	'DEFINE METHOD .Cancel(!x)',
	'ENDMETHOD',
];

suite('Methods list', () => {
	test('lists each method with argument types, return type and description, sorted', () => {
		assert.deepStrictEqual(methodEntries(methods), [
			{ call: 'Cancel(ANY)', returns: '-', description: 'Close the form' },
			{ call: 'demo()', returns: '-', description: 'Constructor' },
			{ call: 'search(REAL,STRING)', returns: 'ARRAY', description: 'Search a module for the passed message' },
		]);
	});

	test('adds an AVEVA-style section after the file header', () => {
		const lines = updateMethodsList([...header, ...methods]);
		assert.ok(lines);
		assert.deepStrictEqual(lines.slice(0, 11), [
			...header,
			'--',
			'-- Methods defined:',
			'--',
			'--  Method call                      Return              Description',
			'--  ===========                      ======              ===========',
			'--  Cancel(ANY)                      -                   Close the form',
			'--  demo()                           -                   Constructor',
			'--  search(REAL,STRING)              ARRAY               Search a module for the passed message',
		]);
		assert.deepStrictEqual(lines.slice(11, 14), ['--', '------------------------------------------------------------------------', '']);
	});

	test('updates the table in place, keeping descriptions typed into it', () => {
		const first = updateMethodsList([...header, ...methods]);
		assert.ok(first);
		const edited = first.map(line => line.startsWith('--  demo()') ? line.replace('Constructor', 'Builds the form') : line);
		const withNewMethod = [...edited, '', 'define method .apply()', 'endmethod'];
		const second = updateMethodsList(withNewMethod);
		assert.ok(second);
		const rows = second.filter(line => /^-- {2}\w+\(/.test(line)).map(line => line.substring(4));
		assert.deepStrictEqual(rows.map(row => row.replace(/\s{2,}/g, ' | ')), [
			'apply() | -',
			'Cancel(ANY) | - | Close the form',
			'demo() | - | Builds the form',
			'search(REAL,STRING) | ARRAY | Search a module for the passed message',
		]);
		assert.strictEqual(second.filter(line => line === '-- Methods defined:').length, 1);
		assert.strictEqual(second.length, first.length + 3 + 1, 'only the new row and the new method are added');
	});

	test('running it twice changes nothing', () => {
		const once = updateMethodsList([...header, ...methods]);
		assert.ok(once);
		assert.deepStrictEqual(updateMethodsList(once), once);
	});

	test('a file without a header gets the section at the top', () => {
		const lines = updateMethodsList(['define method .run()', 'endmethod']);
		assert.ok(lines);
		assert.deepStrictEqual(lines.slice(0, 3), ['------------------------------------------------------------------------', '--', '-- Methods defined:']);
		assert.deepStrictEqual(lines.slice(-3), ['', 'define method .run()', 'endmethod']);
	});

	test('a file without methods is left alone', () => {
		assert.strictEqual(updateMethodsList(['define function !!f()', 'endfunction']), undefined);
	});

	test('the command updates the open file', async () => {
		const document = await vscode.workspace.openTextDocument({ language: 'pml', content: [...header, ...methods].join('\n') });
		await vscode.window.showTextDocument(document);
		await vscode.commands.executeCommand('pml.updateMethodsList');
		assert.ok(document.getText().includes('--  search(REAL,STRING)              ARRAY'), document.getText());
	});
});
