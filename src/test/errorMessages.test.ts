import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { describeLine, exportMacro, handleCodes, parseMessages } from '../errorMessages';

// Made-up texts: the real ones come from the user's own installation.
const exported = [
	'\uFEFF@@ 1 1 First message, after the byte order mark PML writes',
	'@@ 1 100  List of users for project #N',
	'===============================',
	'@@ 54 25 design elements not found',
	'@@ 2 113 First line of a message',
	'that continues on the next line',
	'@@ 41 12 Invalid name',
	'@@ 1 204',
	'',
].join('\r\n');

const messages = parseMessages(exported);

suite('Error descriptions', () => {
	test('reads the exported list, joining continued lines', () => {
		assert.strictEqual(messages.get('54,25'), 'design elements not found');
		assert.strictEqual(messages.get('2,113'), 'First line of a message that continues on the next line');
		assert.strictEqual(messages.size, 6);
	});

	test('reads the first message after the byte order mark, and leaves out underlines', () => {
		assert.strictEqual(messages.get('1,1'), 'First message, after the byte order mark PML writes');
		assert.strictEqual(messages.get('1,100'), 'List of users for project #N');
	});

	test('finds the codes of handle lines without a comment', () => {
		assert.deepStrictEqual(handleCodes('   handle (54, 25)'), [[54, 25]]);
		assert.deepStrictEqual(handleCodes('ELSEHANDLE (2,113) (41, 12)'), [[2, 113], [41, 12]]);
		assert.strictEqual(handleCodes('handle any'), undefined);
		assert.strictEqual(handleCodes('handle (54, 25) $* already described'), undefined);
		assert.strictEqual(handleCodes('-- handle (54, 25)'), undefined);
	});

	test('adds the description as a $* comment', () => {
		assert.strictEqual(describeLine('   handle (54, 25)', messages), '   handle (54, 25) $* design elements not found');
		assert.strictEqual(describeLine('elsehandle (54, 25) (41, 12)  ', messages),
			'elsehandle (54, 25) (41, 12) $* 54,25: design elements not found; 41,12: Invalid name');
		assert.strictEqual(describeLine('handle (9, 9)', messages), undefined, 'unknown codes stay as they are');
		assert.strictEqual(describeLine('handle (1, 204)', messages), undefined, 'a message without text adds no empty comment');
	});

	test('the export macro writes to the given file and uses only the product\'s own message object', () => {
		const macro = exportMacro('C:\\Users\\me\\.pml\\messages.txt', 'C:\\Users\\me\\.pml\\pml-export-messages.pmlmac');
		assert.ok(macro.includes('!target = |C:\\Users\\me\\.pml\\messages.txt|'), macro);
		assert.ok(macro.includes('$m/C:/Users/me/.pml/pml-export-messages.pmlmac'), macro);
		for (const call of ['!!messageFile.modules()', '!!messageFile.messages(!module)', '!!messageFile.getMessage(!module, !number)']) {
			assert.ok(macro.includes(call), call);
		}
		assert.ok(macro.includes("!file.writeFile('OVERWRITE', !lines)"), macro);
	});
});

suite('Error descriptions in the editor', () => {
	const folder = path.join(os.tmpdir(), `pml-messages-${process.pid}`);
	const list = path.join(folder, 'messages.txt');
	const settings = () => vscode.workspace.getConfiguration('pml.errorMessages');

	suiteSetup(async () => {
		fs.mkdirSync(folder, { recursive: true });
		fs.writeFileSync(list, exported);
		await settings().update('path', list, vscode.ConfigurationTarget.Global);
	});

	suiteTeardown(async () => {
		await settings().update('path', undefined, vscode.ConfigurationTarget.Global);
		fs.rmSync(folder, { recursive: true, force: true });
	});

	async function openText(text: string): Promise<vscode.TextEditor> {
		const document = await vscode.workspace.openTextDocument({ language: 'pml', content: text });
		return vscode.window.showTextDocument(document);
	}

	async function lineOnceChanged(document: vscode.TextDocument, line: number, before: string): Promise<string> {
		for (let i = 0; i < 30 && document.lineAt(line).text === before; i++) {
			await new Promise(resolve => setTimeout(resolve, 100));
		}
		return document.lineAt(line).text;
	}

	test('Enter after a handle line adds its description', async () => {
		const editor = await openText('!a = 1\nhandle (54, 25)');
		const end = editor.document.lineAt(1).range.end;
		editor.selection = new vscode.Selection(end, end);
		await vscode.commands.executeCommand('type', { text: '\n' });
		assert.strictEqual(await lineOnceChanged(editor.document, 1, 'handle (54, 25)'), 'handle (54, 25) $* design elements not found');
	});

	test('hover on the codes shows the message', async () => {
		const editor = await openText('handle (41, 12)');
		const hovers = await vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', editor.document.uri, new vscode.Position(0, 10));
		const text = hovers.flatMap(hover => hover.contents.map(content => typeof content === 'string' ? content : content.value)).join('\n');
		assert.ok(text.includes('Invalid name'), text);
		assert.ok(!text.includes('&nbsp;'), text);
	});

	test('"Add Error Descriptions" describes every handle line it knows, and leaves the rest', async () => {
		const editor = await openText([
			'handle (54, 25)',
			'endhandle',
			'handle (41, 12) $* written by hand',
			'endhandle',
			'handle (9, 9)',
			'endhandle',
			'handle (2, 113)',
			'endhandle',
		].join('\n'));
		await vscode.commands.executeCommand('pml.addErrorDescriptions');
		const lines = await lineOnceChanged(editor.document, 0, 'handle (54, 25)').then(() => editor.document.getText().split(/\r?\n/));
		assert.deepStrictEqual([lines[0], lines[2], lines[4], lines[6]], [
			'handle (54, 25) $* design elements not found',
			'handle (41, 12) $* written by hand',
			'handle (9, 9)',
			'handle (2, 113) $* First line of a message that continues on the next line',
		]);
	});
});
