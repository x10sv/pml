import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { parsePml, PmlNode } from '../blocks';

const SNIPPETS = path.join(__dirname, '..', '..', 'snippets');

interface Snippet {
	prefix: string | string[];
	body: string[];
	description: string;
}

function load(file: string): [string, Snippet][] {
	return Object.entries(JSON.parse(fs.readFileSync(path.join(SNIPPETS, file), 'utf8')) as Record<string, Snippet>);
}

/** The text a snippet inserts when every placeholder keeps its default (or first choice). */
function expand(body: string[]): string[] {
	let text = body.join('\n')
		.replace(/\$\{TM_SELECTED_TEXT\}/g, '')
		.replace(/\$TM_FILENAME_BASE/g, 'sample');
	// Innermost first, so nested defaults such as ${3:$1} resolve.
	for (let previous = ''; previous !== text;) {
		previous = text;
		text = text
			.replace(/\$\{\d+\|([^,|}]*)[^}]*\|\}/g, '$1')
			.replace(/\$\{\d+:([^${}]*)\}/g, '$1')
			.replace(/\$\d+/g, '');
	}
	return text.split('\n');
}

function allNodes(nodes: PmlNode[]): PmlNode[] {
	return nodes.flatMap(node => [node, ...allNodes(node.children)]);
}

suite('Snippets', () => {
	for (const file of ['blocks.json', 'gadgets.json']) {
		for (const [name, snippet] of load(file)) {
			test(`${file} "${name}" expands to closed PML blocks`, () => {
				const lines = expand(snippet.body);
				assert.ok(!lines.join('\n').includes('$'), `unexpanded placeholder in: ${lines.join(' / ')}`);
				const unclosed = allNodes(parsePml(lines)).filter(node => !node.closed);
				assert.deepStrictEqual(unclosed.map(node => node.kind), [], lines.join('\n'));
			});

			test(`${file} "${name}" uses |...| strings`, () => {
				assert.ok(!snippet.body.join('\n').includes("'"), 'use |...| instead of quotes');
			});
		}
	}

	test('blocks open with a prefix that is the PML keyword', () => {
		const prefixes = new Set(load('blocks.json').flatMap(([, snippet]) => [snippet.prefix].flat()));
		for (const keyword of ['if', 'do', 'handle', 'elseif', 'elsehandle', 'method', 'function', 'member']) {
			assert.ok(prefixes.has(keyword), `no snippet with prefix "${keyword}"`);
		}
	});

	test('every snippet has one prefix of its own, so it is listed once', () => {
		const prefixes = ['blocks.json', 'gadgets.json'].flatMap(load).map(([, snippet]) => snippet.prefix);
		assert.ok(prefixes.every(prefix => typeof prefix === 'string'), 'a prefix array lists the snippet once per prefix');
		const duplicates = prefixes.filter((prefix, index) => prefixes.indexOf(prefix) !== index);
		assert.deepStrictEqual(duplicates, []);
	});

	test('if, ifelse and ifelseif insert their branches', () => {
		const bodies = new Map(load('blocks.json').map(([, snippet]) => [snippet.prefix as string, expand(snippet.body).map(line => line.trim().split(/\s/)[0])]));
		assert.deepStrictEqual(bodies.get('if'), ['if', '', 'endif']);
		assert.deepStrictEqual(bodies.get('ifelse'), ['if', '', 'else', '', 'endif']);
		assert.deepStrictEqual(bodies.get('ifelseif'), ['if', '', 'elseif', '', 'else', '', 'endif']);
	});

	test('VS Code offers the block and gadget snippets', async () => {
		const document = await vscode.workspace.openTextDocument({ language: 'pml', content: '' });
		await vscode.window.showTextDocument(document);
		const list = await vscode.commands.executeCommand<vscode.CompletionList>(
			'vscode.executeCompletionItemProvider', document.uri, new vscode.Position(0, 0));
		const labels = list.items
			.filter(item => item.kind === vscode.CompletionItemKind.Snippet)
			.map(item => typeof item.label === 'string' ? item.label : item.label.label);
		for (const prefix of ['do', 'if', 'ifelse', 'ifelseif', 'handle', 'button', 'toggle', 'frame', 'list']) {
			assert.strictEqual(labels.filter(label => label === prefix).length, 1, `snippet "${prefix}" should be offered once`);
		}
	});
});
