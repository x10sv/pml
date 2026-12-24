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

async function completionLabels(document: vscode.TextDocument, position: vscode.Position): Promise<string[]> {
	const list = await vscode.commands.executeCommand<vscode.CompletionList>(
		'vscode.executeCompletionItemProvider', document.uri, position);
	return list.items.map(item => typeof item.label === 'string' ? item.label : item.label.label);
}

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

	test('offers the methods defined in the file', async () => {
		const document = await open('sampleobject.pmlobj');
		const labels = await completionLabels(document, new vscode.Position(6, 3));
		assert.ok(labels.some(label => label.startsWith('rename(')), 'missing method "rename"');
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
