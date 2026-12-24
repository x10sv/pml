import * as vscode from 'vscode';
import { NodeKind, parsePml, PmlNode } from './blocks';

const SYMBOL_KINDS: Partial<Record<NodeKind, vscode.SymbolKind>> = {
	function: vscode.SymbolKind.Function,
	method: vscode.SymbolKind.Method,
	object: vscode.SymbolKind.Class,
	form: vscode.SymbolKind.Class,
	frame: vscode.SymbolKind.Namespace,
	gadgetBlock: vscode.SymbolKind.Property,
	member: vscode.SymbolKind.Field,
	gadget: vscode.SymbolKind.Property,
};

export function documentLines(document: vscode.TextDocument): string[] {
	const lines: string[] = [];
	for (let i = 0; i < document.lineCount; i++) {
		lines.push(document.lineAt(i).text);
	}
	return lines;
}

/**
 * Methods of an object or form are defined after `endobject` / `exit`. When a file defines exactly one
 * object or form, move the top-level methods that follow it underneath it, and stretch its range to cover them.
 */
export function attachMethods(roots: PmlNode[]): PmlNode[] {
	const owners = roots.filter(node => node.kind === 'object' || node.kind === 'form');
	if (owners.length !== 1) {
		return roots;
	}
	const owner = owners[0];
	const methods = roots.filter(node => node.kind === 'method' && node.startLine > owner.startLine);
	if (!methods.length) {
		return roots;
	}
	owner.children.push(...methods);
	owner.endLine = Math.max(owner.endLine, ...methods.map(method => method.endLine));
	return roots.filter(node => !methods.includes(node));
}

/** All method definitions in the tree, in file order. */
export function allMethods(nodes: PmlNode[]): PmlNode[] {
	return nodes.flatMap(node => node.kind === 'method' ? [node, ...allMethods(node.children)] : allMethods(node.children));
}

/** Members, gadgets and frames at any depth: everything a form or object reaches as `!this.name`. */
export function allThisFields(nodes: PmlNode[]): PmlNode[] {
	const kinds: NodeKind[] = ['member', 'gadget', 'frame', 'gadgetBlock'];
	return nodes.flatMap(node => [...(kinds.includes(node.kind) ? [node] : []), ...allThisFields(node.children)]);
}

export class PmlDocumentSymbolProvider implements vscode.DocumentSymbolProvider {
	provideDocumentSymbols(document: vscode.TextDocument): vscode.DocumentSymbol[] {
		return toSymbols(attachMethods(parsePml(documentLines(document))), document);
	}
}

function toSymbols(nodes: PmlNode[], document: vscode.TextDocument): vscode.DocumentSymbol[] {
	const symbols: vscode.DocumentSymbol[] = [];
	for (const node of nodes) {
		const kind = SYMBOL_KINDS[node.kind];
		if (kind === undefined) {
			// Control blocks (if, do, handle) are not symbols, but gadgets or members inside them are.
			symbols.push(...toSymbols(node.children, document));
			continue;
		}
		const range = new vscode.Range(node.startLine, 0, node.endLine, document.lineAt(node.endLine).text.length);
		const selectionRange = new vscode.Range(node.startLine, node.nameStart, node.startLine, node.nameEnd);
		const symbol = new vscode.DocumentSymbol(node.name, node.detail, kind, range, selectionRange);
		symbol.children = toSymbols(node.children, document);
		symbols.push(symbol);
	}
	return symbols;
}
