import * as assert from 'assert';
import * as vscode from 'vscode';
import { foldingRanges } from '../folding';

/** Ranges as "start-end" (0-based lines), with " comment" or " region" for those kinds, sorted. */
function folds(lines: string[]): string[] {
	const kinds = new Map([[vscode.FoldingRangeKind.Comment, ' comment'], [vscode.FoldingRangeKind.Region, ' region']]);
	return foldingRanges(lines)
		.sort((a, b) => a.start - b.start || a.end - b.end)
		.map(range => `${range.start}-${range.end}${range.kind ? kinds.get(range.kind) : ''}`);
}

suite('Folding', () => {
	test('blocks fold by keyword, keeping the closing line visible', () => {
		assert.deepStrictEqual(folds([
			'define method .run()',      // 0
			'   do !i from 1 to 3',      // 1
			'      !a = !i',             // 2
			'      !b = !i',             // 3
			'   enddo',                  // 4
			'endmethod',                 // 5
		]), ['0-4', '1-3']);
	});

	test('each if branch folds on its own', () => {
		assert.deepStrictEqual(folds([
			'if (!a) then',              // 0
			'   !x = 1',                 // 1
			'   !y = 1',                 // 2
			'elseif (!b) then',          // 3
			'   !x = 2',                 // 4
			'   !y = 2',                 // 5
			'else',                      // 6
			'   !x = 3',                 // 7
			'   !y = 3',                 // 8
			'endif',                     // 9
		]), ['0-2', '3-5', '6-8']);
	});

	test('handle and elsehandle fold separately', () => {
		assert.deepStrictEqual(folds([
			'handle (41, 12)',           // 0
			'   !a = 1',                 // 1
			'elsehandle any',            // 2
			'   !a = 2',                 // 3
			'endhandle',                 // 4
		]), ['0-1', '2-3']);
	});

	test('forms and frames fold up to their exit', () => {
		assert.deepStrictEqual(folds([
			'setup form !!demo dialog',  // 0
			'   frame .inputs',          // 1
			'      button .ok |OK|',     // 2
			'   exit',                   // 3
			'exit',                      // 4
		]), ['0-3', '1-2']);
	});

	test('a block with nothing between opener and closer does not fold', () => {
		assert.deepStrictEqual(folds(['define method .empty()', 'endmethod']), []);
	});

	test('an unclosed block folds to its last line', () => {
		assert.deepStrictEqual(folds(['define method .open()', '   !a = 1', '   !b = 2']), ['0-2']);
	});

	test('block comments and runs of -- comments fold as comments', () => {
		assert.deepStrictEqual(folds([
			'-- Header line 1',          // 0
			'-- Header line 2',          // 1
			'-- Header line 3',          // 2
			'!a = 1',                    // 3
			'-- single comment',         // 4
			'($ block',                  // 5
			'   still comment',          // 6
			'$)',                        // 7
		]), ['0-2 comment', '5-7 comment']);
	});

	test('-- #region markers fold as regions, and may nest', () => {
		assert.deepStrictEqual(folds([
			'-- #region Outer',          // 0
			'!a = 1',                    // 1
			'-- #region Inner',          // 2
			'!b = 1',                    // 3
			'-- #endregion',             // 4
			'-- #endregion',             // 5
		]), ['0-5 region', '2-4 region']);
	});

	test('keywords in comments and strings do not fold', () => {
		assert.deepStrictEqual(folds([
			'!a = 1',
			"!b = 'if (!c) then'",
			'!d = 1 $* do !i values !list',
			'!e = 1',
		]), []);
	});
});
