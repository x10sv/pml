import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { classIndex, classOf, signature, TEAM_FILE, TEMPLATE } from '../dotnet';

interface Schema { properties?: Record<string, Schema>; items?: Schema; $ref?: string; required?: string[]; definitions?: Record<string, Schema> }

/** Checks keys and required fields against our schema: enough to keep the template and the schema in step. */
function conforms(value: unknown, schema: Schema, root: Schema, at = '$'): string[] {
	if (schema.$ref) {
		return conforms(value, root.definitions![schema.$ref.split('/').pop()!], root, at);
	}
	if (Array.isArray(value)) {
		return value.flatMap((item, i) => schema.items ? conforms(item, schema.items, root, `${at}[${i}]`) : []);
	}
	if (value && typeof value === 'object' && schema.properties) {
		const record = value as Record<string, unknown>;
		const unknown = Object.keys(record).filter(key => !(key in schema.properties!)).map(key => `${at}.${key} is not in the schema`);
		const missing = (schema.required ?? []).filter(key => !(key in record)).map(key => `${at}.${key} is required`);
		return [...unknown, ...missing, ...Object.entries(record).flatMap(([key, item]) =>
			schema.properties![key] ? conforms(item, schema.properties![key], root, `${at}.${key}`) : [])];
	}
	return [];
}

const catalogue = {
	namespaces: [{
		name: 'Team.Grid',
		classes: [{
			name: 'GridHelper',
			description: 'Fills grids.',
			methods: [
				{ name: 'Fill', parameters: [{ name: 'rows', type: 'ARRAY' }], returns: 'BOOLEAN' },
				{ name: 'Clear' },
			],
			properties: [{ name: 'RowCount', type: 'REAL' }],
		}],
	}],
};

suite('PML .NET methods file', () => {
	test('the template follows the schema', () => {
		const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'schemas', 'pml-dotnet.schema.json'), 'utf8')) as Schema;
		assert.deepStrictEqual(conforms(TEMPLATE, schema, schema), []);
		assert.deepStrictEqual(conforms({ namespaces: [{ name: 'X', classes: [{ name: 'Y', method: [] }] }] }, schema, schema),
			['$.namespaces[0].classes[0].method is not in the schema'], 'the check itself catches mistakes');
	});

	test('signatures read like PML declarations', () => {
		assert.strictEqual(signature('Fill', [{ name: 'rows', type: 'ARRAY' }], 'BOOLEAN'), 'Fill(rows is ARRAY) is BOOLEAN');
		assert.strictEqual(signature('Clear'), 'Clear()');
	});

	test('finds the class of a variable or a member, in any case', () => {
		const text = "!grid = OBJECT gridhelper()\nmember .helper is GridHelper\n";
		assert.strictEqual(classOf(text, '!grid'), 'gridhelper');
		assert.strictEqual(classOf(text, '!this.helper'), 'GridHelper');
		assert.strictEqual(classOf(text, '!other'), undefined);
		assert.ok(classIndex([catalogue]).has('gridhelper'));
	});
});

suite('PML .NET completion', () => {
	const root = () => vscode.workspace.workspaceFolders![0].uri.fsPath;
	const teamFile = () => path.join(root(), TEAM_FILE);
	let fileCount = 0;

	suiteSetup(() => {
		fs.mkdirSync(path.dirname(teamFile()), { recursive: true });
		fs.writeFileSync(teamFile(), JSON.stringify(catalogue));
	});

	suiteTeardown(() => fs.rmSync(path.dirname(teamFile()), { recursive: true, force: true }));

	/** Completion in a saved PML file of the workspace, so the team file is found. */
	async function labels(lines: string[], line: number, trigger?: string): Promise<Map<string, vscode.CompletionItem>> {
		// A new name each time: VS Code may still hold the text of a file it had open under the same name.
		const file = path.join(root(), `dotnetTest${++fileCount}.pmlfnc`);
		fs.writeFileSync(file, lines.join('\n'));
		try {
			const document = await vscode.workspace.openTextDocument(file);
			await vscode.window.showTextDocument(document);
			const list = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider',
				document.uri, new vscode.Position(line, lines[line].length), trigger);
			await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
			return new Map(list.items
				.filter(item => item.kind !== vscode.CompletionItemKind.Text && item.kind !== vscode.CompletionItemKind.Snippet)
				.map(item => [typeof item.label === 'string' ? item.label : item.label.label, item]));
		} finally {
			fs.rmSync(file, { force: true });
		}
	}

	test('offers the namespaces in using namespace', async () => {
		const items = await labels(["using namespace '"], 0, "'");
		assert.strictEqual(items.get('Team.Grid')?.kind, vscode.CompletionItemKind.Module);
	});

	test('offers the classes after object', async () => {
		const items = await labels(["using namespace 'Team.Grid'", '!grid = object '], 1, ' ');
		const item = items.get('GridHelper');
		assert.strictEqual(item?.kind, vscode.CompletionItemKind.Class);
		assert.strictEqual(item?.detail, 'Team.Grid');
	});

	test('offers methods and properties after a variable of that class', async () => {
		const items = await labels(['!grid = object GridHelper()', '!grid.'], 1, '.');
		assert.strictEqual(items.get('Fill')?.detail, 'Fill(rows is ARRAY) is BOOLEAN');
		assert.strictEqual(items.get('Clear')?.kind, vscode.CompletionItemKind.Method);
		assert.strictEqual(items.get('RowCount')?.kind, vscode.CompletionItemKind.Property);
	});

	test('offers them after !this.member for a member of that class', async () => {
		const items = await labels(['member .helper is GRIDHELPER', '!this.helper.'], 1, '.');
		assert.ok(items.has('Fill') && items.has('RowCount'), [...items.keys()].join(', '));
	});

	test('offers nothing after a variable of an unknown class', async () => {
		const items = await labels(['!x = object FILE(|a|)', '!x.'], 1, '.');
		assert.ok(!items.has('Fill'));
	});

	test('the command creates the template, and its example class is suggested right away', async () => {
		fs.rmSync(path.dirname(teamFile()), { recursive: true, force: true });
		const file = path.join(root(), 'commandTest.pmlfnc');
		fs.writeFileSync(file, "using namespace 'MyCompany.Tools'\n!rw = object \n!rw = object ReportWriter()\n!rw.");
		try {
			const document = await vscode.workspace.openTextDocument(file);
			await vscode.window.showTextDocument(document);
			await vscode.commands.executeCommand('pml.createDotnetFile');
			assert.ok(fs.existsSync(teamFile()), 'the command did not create .vscode/pml-dotnet.json');
			await vscode.window.showTextDocument(document);
			const at = async (line: number, trigger: string) => {
				const list = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider',
					document.uri, new vscode.Position(line, document.lineAt(line).text.length), trigger);
				return list.items.map(item => typeof item.label === 'string' ? item.label : item.label.label);
			};
			assert.ok((await at(1, ' ')).includes('ReportWriter'), 'ReportWriter not offered after object');
			const members = await at(3, '.');
			for (const name of ['Open', 'WriteLine', 'Close', 'LineCount']) {
				assert.ok(members.includes(name), `${name} not offered after !rw.: ${members.join(', ')}`);
			}
		} finally {
			await vscode.commands.executeCommand('workbench.action.closeAllEditors');
			fs.rmSync(file, { force: true });
			fs.writeFileSync(teamFile(), JSON.stringify(catalogue));
		}
	});
});
