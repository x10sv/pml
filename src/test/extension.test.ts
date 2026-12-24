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

/**
 * Labels of the completions this extension's code offers. Left out, because VS Code adds them itself:
 * word suggestions (kind Text, words found in open documents) whenever no extension returns items,
 * and the snippets from snippets/*.json, which VS Code offers in any context.
 */
async function completionLabels(document: vscode.TextDocument, position: vscode.Position, triggerCharacter?: string): Promise<string[]> {
	const list = await vscode.commands.executeCommand<vscode.CompletionList>(
		'vscode.executeCompletionItemProvider', document.uri, position, triggerCharacter);
	return list.items
		.filter(item => item.kind !== vscode.CompletionItemKind.Text && item.kind !== vscode.CompletionItemKind.Snippet)
		.map(item => typeof item.label === 'string' ? item.label : item.label.label);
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

	test('offers nothing inside a comment', async () => {
		const [document, position] = await openText(['!total = 0', '-- count the ', '$* !this.'], 1);
		assert.deepStrictEqual(await completionLabels(document, position), []);
		const [, afterThis] = await openText(['!total = 0', '-- count the ', '$* !this.'], 2);
		assert.deepStrictEqual(await completionLabels(document, afterThis, '.'), []);
	});

	test('offers no keywords or variables inside a string', async () => {
		const [document, position] = await openText(['!total = 0', "!message = 'enddo and !tot"], 1);
		const labels = await completionLabels(document, position);
		assert.ok(!labels.includes('enddo'), 'keyword offered inside a string');
		assert.ok(!labels.includes('!total'), 'variable offered inside a string');
	});

	test('offers the methods after "!this." inside a callback string', async () => {
		const lines = [...objectWithMethods, "button .ok |OK| callback |!this."];
		const [document, position] = await openText(lines, lines.length - 1);
		const labels = await completionLabels(document, position, '.');
		assert.ok(labels.some(label => label.startsWith('rename(')), 'missing method "rename"');
	});

	test('does not offer the methods of the file after another variable', async () => {
		const [document, position] = await openText(objectWithMethods, 2);
		const labels = await completionLabels(document, position, '.');
		assert.ok(!labels.some(label => label.startsWith('rename(')), 'method offered after "!item."');
	});
});

suite('Words of the file', () => {
	const lines = [
		'define method .exportResults()',
		'   !browser = object PMLFileBrowser(|Save|)',
		'   !browser.show(!exportPath)',
		'   PML',
		'   ',
		'   !this.',
		'endmethod',
	];

	/** The words offered: VS Code's own word suggestions only appear when no extension offers anything. */
	async function words(line: number, column?: number): Promise<vscode.CompletionItem[]> {
		const [document, end] = await openText(lines, line);
		const list = await vscode.commands.executeCommand<vscode.CompletionList>(
			'vscode.executeCompletionItemProvider', document.uri, column === undefined ? end : new vscode.Position(line, column));
		return list.items.filter(item => item.kind === vscode.CompletionItemKind.Text);
	}

	const labelOf = (item: vscode.CompletionItem) => typeof item.label === 'string' ? item.label : item.label.label;

	test('offers words already typed in the file, as written', async () => {
		const labels = (await words(4)).map(labelOf);
		for (const word of ['PMLFileBrowser', 'exportResults', 'Save']) {
			assert.ok(labels.includes(word), `missing word "${word}"`);
		}
	});

	test('does not offer keywords, variables or short words as words', async () => {
		const labels = (await words(4)).map(labelOf);
		for (const word of ['define', 'object', 'endmethod', 'show', 'browser', 'exportPath', 'this']) {
			assert.ok(!labels.includes(word), `"${word}" offered as a word`);
		}
	});

	test('does not offer the word being typed back', async () => {
		const labels = (await words(3)).map(labelOf);
		assert.ok(!labels.includes('PML'), '"PML" is the word being typed');
	});

	test('ranks words below other suggestions', async () => {
		const item = (await words(4)).find(candidate => labelOf(candidate) === 'PMLFileBrowser');
		assert.ok(item?.sortText?.startsWith('~'), 'words should sort after keywords and variables');
	});

	test('offers no words after "!" or "!this."', async () => {
		assert.deepStrictEqual((await words(5)).map(labelOf), []);
		assert.deepStrictEqual((await words(2, 4)).map(labelOf), []);
	});

	test('a variable is one word with its "!" or "!!"', async () => {
		const document = await vscode.workspace.openTextDocument({ language: 'pml', content: '!!myGlobal = !local.size()' });
		const word = (column: number) => document.getText(document.getWordRangeAtPosition(new vscode.Position(0, column)));
		assert.strictEqual(word(4), '!!myGlobal');
		assert.strictEqual(word(16), '!local');
		assert.strictEqual(word(21), 'size');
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
