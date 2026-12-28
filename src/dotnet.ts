import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

/**
 * Completion for the .NET classes a team calls from PML, from files the team fills in.
 * No AVEVA catalogue is shipped: `.vscode/pml-dotnet.json` (schema in schemas/pml-dotnet.schema.json)
 * and the files in `pml.dotnet.files` list what the team uses.
 */

export interface Parameter { name: string; type?: string }
export interface Method { name: string; parameters?: Parameter[]; returns?: string; description?: string }
export interface Property { name: string; type?: string; description?: string }
export interface DotnetClass {
	name: string;
	description?: string;
	/** Parameters of `object ClassName(...)`. */
	parameters?: Parameter[];
	methods?: Method[];
	properties?: Property[];
}
export interface Namespace { name: string; description?: string; classes: DotnetClass[] }
export interface Catalogue { namespaces: Namespace[] }

/** A class with the namespace it was listed under. */
export interface KnownClass { namespace: string; cls: DotnetClass }

export const TEAM_FILE = path.join('.vscode', 'pml-dotnet.json');

/** Where .vscode/pml-dotnet.json is looked for: the workspace folder, or the file's own folder when none is open. */
export function rootFor(document: vscode.TextDocument): string | undefined {
	const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
	return folder ?? (document.uri.scheme === 'file' ? path.dirname(document.uri.fsPath) : undefined);
}

/** The file the "Create .NET Methods File" command writes: one made-up class to show the shape. */
export const TEMPLATE: Catalogue = {
	namespaces: [{
		name: 'MyCompany.Tools',
		description: 'Replace with your own namespaces, classes and methods. Remove this example.',
		classes: [{
			name: 'ReportWriter',
			description: 'Example class: writes a report file.',
			methods: [
				{ name: 'Open', parameters: [{ name: 'path', type: 'STRING' }], returns: 'BOOLEAN', description: 'Opens the report file.' },
				{ name: 'WriteLine', parameters: [{ name: 'text', type: 'STRING' }], description: 'Adds a line.' },
				{ name: 'Close', description: 'Closes the file.' },
			],
			properties: [{ name: 'LineCount', type: 'REAL', description: 'Lines written so far.' }],
		}],
	}],
};

/** `Open(path is STRING) is BOOLEAN`, as PML would declare it. */
export function signature(name: string, parameters: Parameter[] = [], returns?: string): string {
	const list = parameters.map(p => p.type ? `${p.name} is ${p.type}` : p.name).join(', ');
	return `${name}(${list})${returns ? ` is ${returns}` : ''}`;
}

/** All classes of the catalogues, by lowercase name; the first file listing a class wins. */
export function classIndex(catalogues: Catalogue[]): Map<string, KnownClass> {
	const index = new Map<string, KnownClass>();
	for (const catalogue of catalogues) {
		for (const namespace of catalogue.namespaces ?? []) {
			for (const cls of namespace.classes ?? []) {
				const key = cls.name.toLowerCase();
				if (!index.has(key)) {
					index.set(key, { namespace: namespace.name, cls });
				}
			}
		}
	}
	return index;
}

/**
 * The class of `!name` or `!this.member` before the dot, from the file:
 * `!name = object ClassName(` or `member .member is ClassName`.
 */
export function classOf(text: string, receiver: string): string | undefined {
	const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const member = /^!this\.(\w+)$/i.exec(receiver);
	const pattern = member
		? new RegExp(`^\\s*member\\s+\\.${escaped(member[1])}\\s+is\\s+(\\w+)`, 'im')
		: new RegExp(`${escaped(receiver)}\\s*=\\s*object\\s+(\\w+)\\s*\\(`, 'i');
	return pattern.exec(text)?.[1];
}

/** Reads the catalogue files, re-reading a file when it changes. A broken file is reported once per change. */
class CatalogueStore {
	private cache = new Map<string, { modified: number; catalogue?: Catalogue }>();

	files(document: vscode.TextDocument): string[] {
		const folder = rootFor(document);
		const configured = vscode.workspace.getConfiguration('pml.dotnet', document).get<string[]>('files', []);
		const resolve = (file: string) => {
			const expanded = file.replace(/^~(?=[\\/])/, os.homedir());
			return path.isAbsolute(expanded) || !folder ? expanded : path.join(folder, expanded);
		};
		return [...(folder ? [path.join(folder, TEAM_FILE)] : []), ...configured.map(resolve)];
	}

	get(document: vscode.TextDocument): Catalogue[] {
		const catalogues: Catalogue[] = [];
		for (const file of this.files(document)) {
			let modified: number;
			try {
				modified = fs.statSync(file).mtimeMs;
			} catch {
				continue;
			}
			let entry = this.cache.get(file);
			if (!entry || entry.modified !== modified) {
				entry = { modified };
				try {
					entry.catalogue = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as Catalogue;
				} catch (error) {
					void vscode.window.showWarningMessage(`PML: could not read ${file}: ${(error as Error).message}`);
				}
				this.cache.set(file, entry);
			}
			if (entry.catalogue) {
				catalogues.push(entry.catalogue);
			}
		}
		return catalogues;
	}
}

function markdown(...parts: (string | undefined)[]): vscode.MarkdownString | undefined {
	const text = parts.filter(Boolean).join('\n\n');
	return text ? new vscode.MarkdownString(text) : undefined;
}

export function registerDotnet(context: vscode.ExtensionContext): void {
	const store = new CatalogueStore();

	context.subscriptions.push(vscode.languages.registerCompletionItemProvider('pml', {
		provideCompletionItems(document, position) {
			const before = document.lineAt(position).text.substring(0, position.character);
			const catalogues = store.get(document);
			if (catalogues.length === 0) {
				return undefined;
			}

			// using namespace 'My.Name|
			if (/^\s*using\s+namespace\s+['|][\w.]*$/i.test(before)) {
				const typed = /[\w.]*$/.exec(before)![0];
				const range = new vscode.Range(position.translate(0, -typed.length), position);
				const names = new Set(catalogues.flatMap(c => (c.namespaces ?? []).map(n => n.name)));
				return [...names].map(name => {
					const item = new vscode.CompletionItem(name, vscode.CompletionItemKind.Module);
					item.range = range;
					item.documentation = markdown(catalogues.flatMap(c => c.namespaces ?? []).find(n => n.name === name)?.description);
					return item;
				});
			}

			const classes = classIndex(catalogues);

			// object ClassName(
			if (/\bobject\s+\w*$/i.test(before)) {
				const text = document.getText().toLowerCase();
				return [...classes.values()].map(({ namespace, cls }) => {
					const item = new vscode.CompletionItem(cls.name, vscode.CompletionItemKind.Class);
					const imported = text.includes(`using namespace '${namespace.toLowerCase()}'`) || text.includes(`using namespace |${namespace.toLowerCase()}|`);
					item.detail = imported ? namespace : `${namespace} (needs using namespace '${namespace}')`;
					item.documentation = markdown(cls.description, `\`object ${signature(cls.name, cls.parameters)}\``);
					item.insertText = new vscode.SnippetString(cls.parameters?.length ? `${cls.name}($1)` : `${cls.name}()`);
					// Classes of namespaces the file already uses come first.
					item.sortText = `${imported ? 0 : 1}${cls.name.toLowerCase()}`;
					return item;
				});
			}

			// !name. or !this.member.
			const receiver = /(!{1,2}\w+(?:\.\w+)?)\.\w*$/.exec(before)?.[1];
			const className = receiver && classOf(document.getText(), receiver);
			const known = className ? classes.get(className.toLowerCase()) : undefined;
			if (!known) {
				return undefined;
			}
			const methods = (known.cls.methods ?? []).map(method => {
				const item = new vscode.CompletionItem(method.name, vscode.CompletionItemKind.Method);
				item.detail = signature(method.name, method.parameters, method.returns);
				item.documentation = markdown(method.description, `${known.namespace}.${known.cls.name}`);
				item.insertText = new vscode.SnippetString(method.parameters?.length ? `${method.name}($1)` : `${method.name}()`);
				return item;
			});
			const properties = (known.cls.properties ?? []).map(property => {
				const item = new vscode.CompletionItem(property.name, vscode.CompletionItemKind.Property);
				item.detail = property.type ?? '';
				item.documentation = markdown(property.description, `${known.namespace}.${known.cls.name}`);
				return item;
			});
			return [...methods, ...properties];
		},
	}, '.', "'", '|', ' '));

	context.subscriptions.push(vscode.commands.registerCommand('pml.createDotnetFile', async () => {
		const editor = vscode.window.activeTextEditor;
		const root = (editor && rootFor(editor.document)) ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
		if (!root) {
			void vscode.window.showInformationMessage('PML: open a PML file or a folder first; the .NET methods file goes into its .vscode folder.');
			return;
		}
		const file = path.join(root, TEAM_FILE);
		if (!fs.existsSync(file)) {
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, JSON.stringify(TEMPLATE, null, 2) + '\n');
		}
		await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
	}));
}
