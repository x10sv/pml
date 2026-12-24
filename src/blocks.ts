import { codeOnly } from './textContext';

/**
 * What a node is:
 * - definitions: `function`, `method`, `object`, `form`
 * - containers closed by `exit`: `frame`, and `view`/`rgroup`/`toolbar` (kind `gadgetBlock`)
 * - control blocks: `if`, `do`, `handle`
 * - leaves: `member`, `gadget`
 */
export type NodeKind =
	| 'function' | 'method' | 'object' | 'form'
	| 'frame' | 'gadgetBlock'
	| 'if' | 'do' | 'handle'
	| 'member' | 'gadget';

export interface PmlNode {
	kind: NodeKind;
	/** Name as written: `!!fn`, `.method`, `OBJECTNAME`, `!!form`, `.gadget`, `.member`. Empty for control blocks. */
	name: string;
	/** Extra text: parameters `(!a is REAL)`, member type `STRING`, gadget keyword `button`. */
	detail: string;
	startLine: number;
	/** Last line of the block (the `end...`/`exit` line); same as startLine for leaves. */
	endLine: number;
	/** Columns of the name on startLine. */
	nameStart: number;
	nameEnd: number;
	/** False when the closing keyword is missing; endLine is then the last line of the file. */
	closed: boolean;
	/** Lines where another branch starts: elseif/else in an if, elsehandle in a handle. */
	branches: number[];
	children: PmlNode[];
}

/** Openers, closers and leaves. Matched case-insensitively against a line with comments and strings removed. */
const OPENERS: { kind: NodeKind; pattern: RegExp; detail?: (m: RegExpMatchArray) => string }[] = [
	{ kind: 'function', pattern: /^define\s+function\s+(!!\w+)\s*(\([^)]*\))?/i, detail: m => m[2] ?? '' },
	{ kind: 'method', pattern: /^define\s+method\s+(\.\w+)\s*(\([^)]*\))?/i, detail: m => m[2] ?? '' },
	{ kind: 'object', pattern: /^define\s+object\s+(\w+)/i },
	// layout form is the E3D syntax; setup form comes from PDMS and still works.
	{ kind: 'form', pattern: /^(?:setup|layout)\s+form\s+(!!\w+)/i },
	{ kind: 'frame', pattern: /^frame\s+(\.\w+)/i },
	{ kind: 'gadgetBlock', pattern: /^(?:view|rgroup|toolbar)\s+(\.\w+)/i, detail: m => m[0].split(/\s/)[0].toLowerCase() },
	{ kind: 'if', pattern: /^if\b/i },
	{ kind: 'do', pattern: /^do\b/i },
	{ kind: 'handle', pattern: /^handle\b/i },
];

const CLOSERS: { pattern: RegExp; closes: NodeKind[] }[] = [
	{ pattern: /^endfunction\b/i, closes: ['function'] },
	{ pattern: /^endmethod\b/i, closes: ['method'] },
	{ pattern: /^endobject\b/i, closes: ['object'] },
	{ pattern: /^exit\b/i, closes: ['frame', 'gadgetBlock', 'form'] },
	{ pattern: /^endif\b/i, closes: ['if'] },
	{ pattern: /^enddo\b/i, closes: ['do'] },
	{ pattern: /^endhandle\b/i, closes: ['handle'] },
];

const BRANCHES: { pattern: RegExp; of: NodeKind }[] = [
	{ pattern: /^elseif\b/i, of: 'if' },
	{ pattern: /^else\b/i, of: 'if' },
	{ pattern: /^elsehandle\b/i, of: 'handle' },
];

const MEMBER = /^member\s+(\.\w+)\s+is\s+(\w+)/i;
const GADGET = /^(button|toggle|rtoggle|text|textpane|option|combo|combobox|list|paragraph|para|slider|container|numericinput|alpha|selector|line)\s+(\.\w+)/i;

/** Parses PML text into a tree of definitions, `exit` containers, control blocks, members and gadgets. */
export function parsePml(lines: readonly string[]): PmlNode[] {
	const code = codeOnly(lines);
	const roots: PmlNode[] = [];
	const stack: PmlNode[] = [];
	const add = (node: PmlNode) => (stack.length ? stack[stack.length - 1].children : roots).push(node);
	const lastLine = Math.max(lines.length - 1, 0);

	for (let lineNumber = 0; lineNumber < lines.length; lineNumber++) {
		const text = code[lineNumber];
		const indent = text.length - text.trimStart().length;
		const statement = text.trim();
		if (!statement) {
			continue;
		}

		const closer = CLOSERS.find(c => c.pattern.test(statement));
		if (closer) {
			// Close the innermost matching block; blocks opened inside it and left open are unclosed.
			const index = findLastIndex(stack, node => closer.closes.includes(node.kind));
			if (index >= 0) {
				while (stack.length > index + 1) {
					const unclosed = stack.pop()!;
					unclosed.endLine = Math.max(lineNumber - 1, unclosed.startLine);
					unclosed.closed = false;
				}
				const node = stack.pop()!;
				node.endLine = lineNumber;
				node.closed = true;
			}
			continue;
		}

		const branch = BRANCHES.find(b => b.pattern.test(statement));
		if (branch) {
			const top = stack[stack.length - 1];
			if (top?.kind === branch.of) {
				top.branches.push(lineNumber);
			}
			continue;
		}

		const opener = OPENERS.find(o => o.pattern.test(statement));
		if (opener && isControl(opener.kind) && new RegExp(`\\bend${opener.kind}\\b`, 'i').test(statement)) {
			// Opened and closed on one line, such as: if (!a) then return endif
			continue;
		}
		if (opener) {
			const match = statement.match(opener.pattern)!;
			const node = makeNode(opener.kind, lines[lineNumber], indent, match, opener.detail?.(match) ?? '', lineNumber);
			node.endLine = lastLine;
			node.closed = false;
			add(node);
			stack.push(node);
			continue;
		}

		const member = statement.match(MEMBER);
		if (member) {
			add(makeNode('member', lines[lineNumber], indent, member, member[2], lineNumber));
			continue;
		}

		const gadget = statement.match(GADGET);
		if (gadget) {
			const node = makeNode('gadget', lines[lineNumber], indent, gadget, gadget[1].toLowerCase(), lineNumber, 2);
			add(node);
		}
	}

	return roots;
}

function makeNode(kind: NodeKind, original: string, indent: number, match: RegExpMatchArray, detail: string,
	line: number, nameGroup = 1): PmlNode {
	const name = match[nameGroup] ?? '';
	// The name's position: search after the keyword, in the original line (same columns as the code-only line).
	const nameStart = name ? original.indexOf(name, indent + match[0].indexOf(name)) : indent;
	return {
		kind,
		name,
		detail: detail.trim(),
		startLine: line,
		endLine: line,
		nameStart,
		nameEnd: nameStart + name.length,
		closed: true,
		branches: [],
		children: [],
	};
}

function isControl(kind: NodeKind): boolean {
	return kind === 'if' || kind === 'do' || kind === 'handle';
}

function findLastIndex<T>(items: T[], predicate: (item: T) => boolean): number {
	for (let i = items.length - 1; i >= 0; i--) {
		if (predicate(items[i])) {
			return i;
		}
	}
	return -1;
}
