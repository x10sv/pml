import * as vscode from 'vscode';
import { parsePml, PmlNode } from './blocks';
import { documentLines } from './outline';
import { blockCommentLines } from './textContext';

const REGION_START = /^\s*--\s*#?region\b/i;
const REGION_END = /^\s*--\s*#?endregion\b/i;
const LINE_COMMENT = /^\s*--/;

/**
 * Folding ranges for PML:
 * - blocks by keyword (define/end*, setup form/frame ... exit, if/do/handle); the closing line stays visible,
 *   and each elseif/else/elsehandle branch folds on its own
 * - `($ ... $)` comments over several lines, and runs of two or more `--` comment lines
 * - `-- #region` / `-- #endregion`. VS Code ignores the language configuration's markers once a folding
 *   provider exists, so they are handled here.
 */
export function foldingRanges(lines: readonly string[]): vscode.FoldingRange[] {
	const ranges: vscode.FoldingRange[] = [];

	const visit = (nodes: PmlNode[]) => {
		for (const node of nodes) {
			// A missing end keyword: fold to the last line of the block.
			const closingLine = node.closed ? node.endLine : node.endLine + 1;
			const sectionStarts = [node.startLine, ...node.branches];
			sectionStarts.forEach((start, i) => {
				const end = (i + 1 < sectionStarts.length ? sectionStarts[i + 1] : closingLine) - 1;
				if (end > start) {
					ranges.push(new vscode.FoldingRange(start, end));
				}
			});
			visit(node.children);
		}
	};
	visit(parsePml(lines));

	for (const { start, end } of blockCommentLines(lines)) {
		ranges.push(new vscode.FoldingRange(start, end, vscode.FoldingRangeKind.Comment));
	}

	let runStart = -1;
	lines.forEach((text, line) => {
		const isComment = LINE_COMMENT.test(text) && !REGION_START.test(text) && !REGION_END.test(text);
		if (isComment && runStart < 0) {
			runStart = line;
		}
		const runEnds = !isComment || line === lines.length - 1;
		if (runEnds && runStart >= 0) {
			const end = isComment ? line : line - 1;
			if (end > runStart) {
				ranges.push(new vscode.FoldingRange(runStart, end, vscode.FoldingRangeKind.Comment));
			}
			runStart = -1;
		}
	});

	const regions: number[] = [];
	lines.forEach((text, line) => {
		if (REGION_START.test(text)) {
			regions.push(line);
		} else if (REGION_END.test(text) && regions.length) {
			ranges.push(new vscode.FoldingRange(regions.pop()!, line, vscode.FoldingRangeKind.Region));
		}
	});

	return ranges;
}

export class PmlFoldingRangeProvider implements vscode.FoldingRangeProvider {
	provideFoldingRanges(document: vscode.TextDocument): vscode.FoldingRange[] {
		return foldingRanges(documentLines(document));
	}
}
