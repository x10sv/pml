import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { DEFAULT_HEADER, fillHeader, fileSnippet, TEAM_HEADER_FILE } from '../fileTemplates';

const values = { company: 'Acme', author: 'jdoe', file: 'mytool.pmlfrm', type: 'Form Definition', date: '2026-12-24', year: '2026' };

/** A new, empty file; VS Code opens it as PML by its extension. */
function emptyFile(folder: string, name: string): string {
	fs.mkdirSync(folder, { recursive: true });
	const file = path.join(folder, name);
	fs.writeFileSync(file, '');
	return file;
}

async function textOnceFilled(file: string): Promise<string> {
	const document = await vscode.workspace.openTextDocument(file);
	await vscode.window.showTextDocument(document);
	for (let i = 0; i < 50 && document.getText() === ''; i++) {
		await new Promise(resolve => setTimeout(resolve, 100));
	}
	return document.getText().replace(/\r\n/g, '\n');
}

async function closeAndDelete(file: string): Promise<void> {
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	fs.rmSync(file, { force: true });
}

suite('File header', () => {
	test('fills the fields, keeping the description for the snippet', () => {
		const header = fillHeader(DEFAULT_HEADER, values).split('\n');
		assert.ok(header.includes('-- Copyright 2026 Acme. All rights reserved.'));
		assert.ok(header.includes('-- File:        mytool.pmlfrm'));
		assert.ok(header.includes('--   Type:      Form Definition'));
		assert.ok(header.includes('-- Author:      jdoe'));
		assert.ok(header.includes('-- Created:     2026-12-24'));
		assert.ok(header.includes('--   ${description}'));
	});

	test('leaves the copyright line out without a company', () => {
		const header = fillHeader(DEFAULT_HEADER, { ...values, company: '' });
		assert.ok(!header.includes('Copyright'), header);
	});

	test('keeps unknown fields of a team header as written', () => {
		assert.strictEqual(fillHeader('-- ${author} ${project}\n', values), '-- jdoe ${project}');
	});
});

suite('New file templates', () => {
	const folder = path.join(os.tmpdir(), `pml-templates-${process.pid}`);

	suiteTeardown(() => fs.rmSync(folder, { recursive: true, force: true }));

	test('the form skeleton is an E3D layout form named after the file, without VarChars', async () => {
		const document = await vscode.workspace.openTextDocument(emptyFile(folder, 'myTool.pmlfrm'));
		const snippet = fileSnippet(document).value;
		assert.ok(snippet.includes('layout form !!myTool dialog resizable'), snippet);
		assert.ok(snippet.includes('define method .myTool()'), snippet);
		assert.ok(!/varchars/i.test(snippet), snippet);
		// The description is placeholder 1, so the form title moves to 2.
		assert.ok(snippet.includes('${1:Description}') && snippet.includes('${2:Title}'), snippet);
	});

	test('function and object skeletons', async () => {
		const fnc = fileSnippet(await vscode.workspace.openTextDocument(emptyFile(folder, 'countItems.pmlfnc'))).value;
		assert.ok(fnc.includes('define function !!countItems($2)') && fnc.includes('endfunction'), fnc);
		assert.ok(fnc.includes('Type:      Function Definition'), fnc);
		const obj = fileSnippet(await vscode.workspace.openTextDocument(emptyFile(folder, 'pipeData.pmlobj'))).value;
		assert.ok(obj.includes('define object pipeData') && obj.includes('endobject') && obj.includes('define method .pipeData()'), obj);
	});

	test('a new, empty PML file is filled when opened', async () => {
		const file = emptyFile(folder, 'autoFill.pmlfrm');
		const text = await textOnceFilled(file);
		assert.ok(text.startsWith('-----'), text);
		assert.ok(text.includes('-- File:        autoFill.pmlfrm'), text);
		assert.ok(text.includes('layout form !!autoFill dialog resizable'), text);
		await closeAndDelete(file);
	});

	test('a team header in .vscode/pml-header.txt replaces the default', async () => {
		const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		assert.ok(root, 'tests must run with test/fixtures as the workspace folder');
		const teamHeader = path.join(root, TEAM_HEADER_FILE);
		fs.mkdirSync(path.dirname(teamHeader), { recursive: true });
		fs.writeFileSync(teamHeader, '-- Team tool: ${file}\n-- Owner: ${author}\n');
		const file = emptyFile(root, 'teamTool.pmlfnc');
		try {
			const text = await textOnceFilled(file);
			assert.ok(text.startsWith(`-- Team tool: teamTool.pmlfnc\n-- Owner: ${os.userInfo().username}\n`), text);
			assert.ok(text.includes('define function !!teamTool('), text);
		} finally {
			await closeAndDelete(file);
			fs.rmSync(path.dirname(teamHeader), { recursive: true, force: true });
		}
	});
});
