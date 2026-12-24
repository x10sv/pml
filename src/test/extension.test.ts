import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';

const EXTENSION_ID = 'angelincalu.pml';

function fixture(name: string): vscode.Uri {
	const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
	assert.ok(root, 'tests must run with test/fixtures as the workspace folder');
	return vscode.Uri.file(path.join(root, name));
}

async function open(name: string): Promise<vscode.TextDocument> {
	const document = await vscode.workspace.openTextDocument(fixture(name));
	await vscode.window.showTextDocument(document);
	return document;
}

async function completionLabels(document: vscode.TextDocument, position: vscode.Position, triggerCharacter?: string): Promise<string[]> {
	const list = await vscode.commands.executeCommand<vscode.CompletionList>(
		'vscode.executeCompletionItemProvider', document.uri, position, triggerCharacter);
	return list.items.map(item => typeof item.label === 'string' ? item.label : item.label.label);
}

/** Opens an unsaved PML document; returns it with the position at the end of the given line. */
async function openText(lines: string[], line: number): Promise<[vscode.TextDocument, vscode.Position]> {
	const document = await vscode.workspace.openTextDocument({ language: 'pml', content: lines.join('\n') });
	await vscode.window.showTextDocument(document);
	return [document, new vscode.Position(line, lines[line].length)];
}

const objectWithMethods = [
	'define method .sampleObject()',
	'   !this.',
	'   !item.',
	'endmethod',
	'define method .rename(!newName is STRING)',
	'endmethod',
];

async function symbolNames(document: vscode.TextDocument): Promise<string[]> {
	const symbols = await vscode.commands.executeCommand<(vscode.SymbolInformation | vscode.DocumentSymbol)[]>(
		'vscode.executeDocumentSymbolProvider', document.uri);
	return (symbols ?? []).map(symbol => symbol.name);
}

suite('Activation', () => {
	test('activates when a PML file is opened', async () => {
		await open('sampleCount.pmlfnc');
		const extension = vscode.extensions.getExtension(EXTENSION_ID);
		assert.ok(extension, `extension ${EXTENSION_ID} not found`);
		await extension.activate();
		assert.strictEqual(extension.isActive, true);
	});

	for (const name of ['sampleCount.pmlfnc', 'sampleobject.pmlobj', 'sampleform.pmlfrm']) {
		test(`${path.extname(name)} files use the pml language`, async () => {
			const document = await open(name);
			assert.strictEqual(document.languageId, 'pml');
		});
	}
});

suite('Completion', () => {
	test('offers PML keywords', async () => {
		const document = await open('sampleCount.pmlfnc');
		const labels = await completionLabels(document, new vscode.Position(3, 3));
		for (const keyword of ['define', 'endif', 'enddo']) {
			assert.ok(labels.includes(keyword), `missing keyword "${keyword}"`);
		}
	});

	test('offers the variables of the document being edited', async () => {
		const document = await open('sampleCount.pmlfnc');
		const labels = await completionLabels(document, new vscode.Position(3, 3));
		for (const variable of ['!total', '!items']) {
			assert.ok(labels.includes(variable), `missing variable "${variable}"`);
		}
	});

	test('does not offer variables from another document', async () => {
		await open('sampleCount.pmlfnc');
		const document = await open('sampleform.pmlfrm');
		const labels = await completionLabels(document, new vscode.Position(8, 0));
		assert.ok(!labels.includes('!total'), '"!total" belongs to sampleCount.pmlfnc');
	});

	test('offers variables added after the document was opened', async () => {
		const [document, position] = await openText(['!first = 1', ''], 1);
		const editor = vscode.window.activeTextEditor;
		assert.ok(editor);
		await editor.edit(edit => edit.insert(position, '!second = 2\n'));
		const labels = await completionLabels(document, new vscode.Position(2, 0));
		assert.ok(labels.includes('!second'), 'missing variable "!second"');
	});

	test('offers variables as first written, once per name in any case', async () => {
		const lines = [
			'define method .first()',
			'   !newName = 1',
			'endmethod',
			'define method .second()',
			'   !NEWNAME = 2',
			'   !THIS.first()',
			'   ',
			'endmethod',
		];
		const [document, position] = await openText(lines, 6);
		const labels = await completionLabels(document, position);
		const variables = labels.filter(label => label.toLowerCase() === '!newname');
		assert.deepStrictEqual(variables, ['!newName']);
		assert.ok(!labels.some(label => label.toLowerCase() === '!this'), '"!THIS" is not a variable');
	});

	const variableLines = [
		'define function !!caseTest()',
		'   !newName = 1',
		'   !n',
		'endfunction',
	];

	async function variableItems(lines: string[], line: number, triggerCharacter?: string): Promise<vscode.CompletionItem[]> {
		const [document, position] = await openText(lines, line);
		const list = await vscode.commands.executeCommand<vscode.CompletionList>(
			'vscode.executeCompletionItemProvider', document.uri, position, triggerCharacter);
		// VS Code adds words from the file and snippets on its own; only the extension's items matter here.
		return list.items.filter(item => item.kind !== vscode.CompletionItemKind.Text && item.kind !== vscode.CompletionItemKind.Snippet);
	}

	const labelOf = (item: vscode.CompletionItem) => typeof item.label === 'string' ? item.label : item.label.label;

	test('after "!" offers only variables, not keywords or methods', async () => {
		const items = await variableItems(variableLines, 2);
		assert.ok(items.some(item => labelOf(item) === '!newName'), 'missing variable "!newName"');
		const others = items.filter(item => item.kind !== vscode.CompletionItemKind.Variable).map(labelOf);
		assert.deepStrictEqual(others, []);
	});

	test('"!" alone triggers the variables', async () => {
		const lines = variableLines.map(line => line === '   !n' ? '   !' : line);
		const items = await variableItems(lines, 2, '!');
		assert.ok(items.some(item => labelOf(item) === '!newName'), 'missing variable "!newName"');
	});

	test('a picked variable replaces the "!" already typed', async () => {
		const items = await variableItems(variableLines, 2);
		const item = items.find(candidate => labelOf(candidate) === '!newName');
		assert.ok(item?.range, '"!newName" has no replace range');
		const range = item.range instanceof vscode.Range ? item.range : item.range.replacing;
		assert.deepStrictEqual([range.start.character, range.end.character], [3, 5]);
	});

	test('offers global variables with "!!"', async () => {
		const lines = variableLines.map(line => line === '   !n' ? '   !!c' : line);
		const labels = (await variableItems(lines, 2)).map(labelOf);
		assert.ok(labels.includes('!!caseTest'), 'missing global "!!caseTest"');
		assert.ok(!labels.includes('!caseTest'), '"!!caseTest" is global, not local');
	});

	test('offers the methods of the file after "!this."', async () => {
		const [document, position] = await openText(objectWithMethods, 1);
		const labels = await completionLabels(document, position, '.');
		assert.ok(labels.some(label => label.startsWith('rename(')), 'missing method "rename"');
	});

	test('offers the methods after "!THIS." in uppercase', async () => {
		const lines = objectWithMethods.map(line => line.replace('!this.', '!THIS.'));
		const [document, position] = await openText(lines, 1);
		const labels = await completionLabels(document, position, '.');
		assert.ok(labels.some(label => label.startsWith('rename(')), 'missing method "rename"');
	});

	test('does not offer the methods of the file after another variable', async () => {
		const [document, position] = await openText(objectWithMethods, 2);
		const labels = await completionLabels(document, position, '.');
		assert.ok(!labels.some(label => label.startsWith('rename(')), 'method offered after "!item."');
	});
});

suite('Outline', () => {
	test('lists functions', async () => {
		const names = await symbolNames(await open('sampleCount.pmlfnc'));
		assert.ok(names.some(name => name.startsWith('!!sampleCount')), `got ${JSON.stringify(names)}`);
	});

	test('lists functions written in uppercase', async () => {
		const names = await symbolNames(await open('upperCount.pmlfnc'));
		assert.ok(names.some(name => name.startsWith('!!upperCount')), `got ${JSON.stringify(names)}`);
	});

	test('lists methods', async () => {
		const names = await symbolNames(await open('sampleform.pmlfrm'));
		for (const method of ['sampleForm', 'apply']) {
			assert.ok(names.some(name => name.startsWith(method)), `missing "${method}" in ${JSON.stringify(names)}`);
		}
	});
});
