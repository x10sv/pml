import * as assert from 'assert';
import { parsePml, PmlNode } from '../blocks';

/** Compact text form of a tree: "kind name lines" per node, children indented. */
function shape(nodes: PmlNode[], indent = ''): string[] {
	return nodes.flatMap(node => [
		`${indent}${node.kind}${node.name ? ' ' + node.name : ''} ${node.startLine}-${node.endLine}${node.closed ? '' : ' unclosed'}`,
		...shape(node.children, indent + '  '),
	]);
}

suite('Block parser', () => {
	test('function with parameters', () => {
		const nodes = parsePml([
			'define function !!sampleCount(!items is ARRAY) is REAL',
			'   !total = 0',
			'endfunction',
		]);
		assert.deepStrictEqual(shape(nodes), ['function !!sampleCount 0-2']);
		assert.strictEqual(nodes[0].detail, '(!items is ARRAY)');
		assert.deepStrictEqual([nodes[0].nameStart, nodes[0].nameEnd], [16, 29]);
	});

	test('object with a member, methods after endobject', () => {
		assert.deepStrictEqual(shape(parsePml([
			'define object SAMPLE',
			'   member .name is STRING',
			'endobject',
			'define method .sample()',
			'endmethod',
		])), [
			'object SAMPLE 0-2',
			'  member .name 1-1',
			'method .sample 3-4',
		]);
	});

	test('form with nested frames closed by exit', () => {
		assert.deepStrictEqual(shape(parsePml([
			'setup form !!demo dialog',
			'   frame .outer',
			'      frame .inner',
			'         button .ok |OK|',
			'      exit',
			'      toggle .flag',
			'   exit',
			'   text .name',
			'exit',
		])), [
			'form !!demo 0-8',
			'  frame .outer 1-6',
			'    frame .inner 2-4',
			'      gadget .ok 3-3',
			'    gadget .flag 5-5',
			'  gadget .name 7-7',
		]);
	});

	test('E3D layout form, in any case, is a form closed by exit', () => {
		for (const opener of ['layout form !!demo dialog dock left', 'LAYOUT FORM !!demo', 'Layout Form !!demo']) {
			assert.deepStrictEqual(shape(parsePml([opener, '   button .ok |OK|', 'exit'])), ['form !!demo 0-2', '  gadget .ok 1-1'], opener);
		}
	});

	test('control blocks inside a method', () => {
		assert.deepStrictEqual(shape(parsePml([
			'define method .run()',
			'   do !i from 1 to 3',
			'      if (!i.eq(2)) then',
			'         skip',
			'      elseif (!i.eq(3)) then',
			'         break',
			'      else',
			'      endif',
			'   enddo',
			'   handle (41, 12)',
			'   elsehandle any',
			'   endhandle',
			'endmethod',
		])), [
			'method .run 0-12',
			'  do 1-8',
			'    if 2-7',
			'  handle 9-11',
		]);
	});

	test('records where else, elseif and elsehandle branches start', () => {
		const [method] = parsePml([
			'define method .run()',
			'   if (!a) then',
			'   elseif (!b) then',
			'   else',
			'   endif',
			'   handle any',
			'   elsehandle (41, 12)',
			'   endhandle',
			'endmethod',
		]);
		const [ifBlock, handleBlock] = method.children;
		assert.deepStrictEqual(ifBlock.branches, [2, 3]);
		assert.deepStrictEqual(handleBlock.branches, [6]);
		assert.deepStrictEqual(method.branches, []);
	});

	test('keywords in any case', () => {
		assert.deepStrictEqual(shape(parsePml([
			'DEFINE METHOD .Run()',
			'   IF (!A) THEN',
			'   ENDIF',
			'ENDMETHOD',
		])), ['method .Run 0-3', '  if 1-2']);
	});

	test('ignores keywords in comments and strings', () => {
		assert.deepStrictEqual(shape(parsePml([
			'define method .real()',
			'   -- define method .fake()',
			"   !a = 'endmethod'",
			'   !b = |enddo|  $* endmethod',
			'   ($ endmethod',
			'      define method .alsoFake()',
			'   $)',
			'endmethod',
		])), ['method .real 0-7']);
	});

	test('a block opened and closed on one line stays closed', () => {
		assert.deepStrictEqual(shape(parsePml([
			'define method .quick()',
			'   if (!a) then return endif',
			'endmethod',
		])), ['method .quick 0-2']);
	});

	test('missing end keywords leave blocks unclosed, ending at the last line', () => {
		assert.deepStrictEqual(shape(parsePml([
			'define method .open()',
			'   do !i values !list',
			'   !a = 1',
		])), ['method .open 0-2 unclosed', '  do 1-2 unclosed']);
	});

	test('a closer skips over blocks left open inside it', () => {
		assert.deepStrictEqual(shape(parsePml([
			'define method .broken()',
			'   if (!a) then',
			'   !b = 1',
			'endmethod',
			'define method .next()',
			'endmethod',
		])), [
			'method .broken 0-3',
			'  if 1-2 unclosed',
			'method .next 4-5',
		]);
	});

	test('a closer without an opener is ignored', () => {
		assert.deepStrictEqual(shape(parsePml(['endif', 'exit', 'define method .a()', 'endmethod'])), ['method .a 2-3']);
	});
});
