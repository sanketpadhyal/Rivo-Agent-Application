import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    decodeEntities,
    formatBareInlineMath,
    formatTime12h,
    isTableLine,
    isTableSeparatorLine,
    parseBalancedGroup,
    parseQuizLines,
    parseTableCells,
    prettifyLatex,
    splitStreamingBlocks,
} from '../src/dashboard/message-format-utils.ts';

test('formatTime12h formats morning, noon, midnight, and evening times', () => {
    const t0 = new Date(2026, 0, 1, 0, 5).getTime();
    const t12 = new Date(2026, 0, 1, 12, 30).getTime();
    const t16 = new Date(2026, 0, 1, 16, 7).getTime();
    assert.equal(formatTime12h(t0), '12:05 AM');
    assert.equal(formatTime12h(t12), '12:30 PM');
    assert.equal(formatTime12h(t16), '4:07 PM');
});

test('decodeEntities decodes HTML entities cleanly', () => {
    assert.equal(decodeEntities('a &lt; b &amp;&amp; c &gt; d &quot;hi&quot; &#39;ok&#39;'), 'a < b && c > d "hi" \'ok\'');
});

test('formatBareInlineMath converts chemistry formulas and exponents without touching URLs', () => {
    assert.equal(formatBareInlineMath('H2SO4 + H2O'), 'H₂SO₄ + H₂O');
    assert.equal(formatBareInlineMath('10^(-3) and H+ and OH-'), '10⁻³ and H⁺ and OH⁻');
    assert.equal(formatBareInlineMath('https://example.com/a^2/H2SO4'), 'https://example.com/a^2/H2SO4');
});

test('prettifyLatex converts common LaTeX operators, fractions, and Greek letters', () => {
    assert.equal(prettifyLatex('\\frac{1}{2} + \\Delta \\times \\theta'), '½ + Δ × θ');
    assert.equal(prettifyLatex('\\sqrt{x^2 + 1}'), '√(x² + 1)');
});

test('parseBalancedGroup handles nested braces', () => {
    assert.deepEqual(parseBalancedGroup('{a{b}c}rest', 0), { value: 'a{b}c', nextIdx: 7 });
    assert.equal(parseBalancedGroup('abc', 0), null);
});

test('table helpers detect separators and parse cells', () => {
    assert.equal(isTableLine('| Acid | pH |'), true);
    assert.equal(isTableLine('just text'), false);
    assert.equal(isTableSeparatorLine('| --- | :---: |'), true);
    assert.equal(isTableSeparatorLine('| a | b |'), false);
    assert.deepEqual(parseTableCells('| Strong | 2.0 |'), ['Strong', '2.0']);
});

test('parseQuizLines parses a valid 4-option MCQ and rejects incomplete ones', () => {
    const valid = parseQuizLines([
        'Q1: What is 2 + 2?',
        'A) 3',
        'B) 4',
        'C) 5',
        'D) 6',
        'Answer: B',
        'Explanation: Basic addition gives 4.',
    ], 1);
    assert.ok(valid);
    assert.equal(valid.answer, 'B');
    assert.equal(valid.options.length, 4);

    const missingExplanation = parseQuizLines([
        'Q1: What is 2 + 2?',
        'A) 3',
        'B) 4',
        'C) 5',
        'D) 6',
        'Answer: B',
    ], 1);
    assert.equal(missingExplanation, null);
});

test('splitStreamingBlocks separates text, code, math, tables, and quizzes', () => {
    const md = [
        'Intro line',
        '```ts',
        '  const x = 1;',
        '```',
        '$$',
        'E = mc^2',
        '$$',
        '| Col1 | Col2 |',
        '| --- | --- |',
        '| A | B |',
        ':::quiz',
        'Q: Pick A',
        'A) One',
        'B) Two',
        'C) Three',
        'D) Four',
        'Answer: A',
        'Explanation: One is A.',
        ':::',
    ].join('\n');
    const blocks = splitStreamingBlocks(md, false, true);
    assert.deepEqual(
        blocks.map((b) => b.type),
        ['text', 'code', 'math', 'table', 'quiz'],
    );
    assert.equal(blocks[1].content, 'const x = 1;');
    assert.equal(blocks[3].rows[0][0], 'A');
});
