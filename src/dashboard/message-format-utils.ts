export function formatTime12h(timestamp: number): string {
    const d = new Date(timestamp);
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${ampm}`;
}

export function decodeEntities(s: string): string {
    return s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ');
}

export const ESCAPED_DOLLAR_TOKEN = '\uE000';

export function restoreEscapedDollars(s: string): string {
    return s.replace(/\uE000/g, '$');
}

export const BARE_SUP_CHARS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const BARE_SUB_MAP: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    'a': 'ₐ', 'e': 'ₑ', 'o': 'ₒ', 'x': 'ₓ', 'n': 'ₙ',
};

export function formatBareInlineMath(text: string): string {
    if (!text || /^https?:\/\//i.test(text.trim())) return text;
    return text
        .replace(/(\d+|\)|[A-Za-z\]])\^\((-?[0-9+n]+)\)/g, (_m, base, grp) => {
            const sup = [...grp]
                .map((c) => (c === '+' ? '⁺' : c === '-' ? '⁻' : c === 'n' ? 'ⁿ' : BARE_SUP_CHARS[Number(c)] || c))
                .join('');
            return `${base}${sup}`;
        })
        .replace(/([A-Za-z0-9\]\)])\^([0-9]*[+\-\u2212]|[-\u2212][0-9]+|[0-9]{1,2})(?![A-Za-z0-9_])/g, (_m, base, grp) => {
            const sup = [...grp]
                .map((c) => (c === '+' ? '⁺' : c === '-' || c === '\u2212' ? '⁻' : BARE_SUP_CHARS[Number(c)] || c))
                .join('');
            return `${base}${sup}`;
        })
        .replace(/\bH2SO4\b/g, 'H₂SO₄')
        .replace(/\bH2O\b/g, 'H₂O')
        .replace(/\bCO2\b/g, 'CO₂')
        .replace(/\bH3O\+/g, 'H₃O⁺')
        .replace(
            /\b(HSO|SO|NO|NH|PO|HCO|H2PO|HPO)([2-4])([+\-])?(?![A-Za-z0-9])/g,
            (_m, head, num, charge) => {
                const headSub = head.replace('2', '₂');
                const numSub = BARE_SUB_MAP[num] || num;
                const chg = charge === '+' ? '⁺' : charge === '-' ? '⁻' : '';
                return `${headSub}${numSub}${chg}`;
            },
        )
        .replace(/(?<![A-Za-z0-9])H\+(?![A-Za-z0-9])/g, 'H⁺')
        .replace(/(?<![A-Za-z0-9\-])OH-(?![A-Za-z0-9\-])/g, 'OH⁻')
        .replace(/([A-Za-z\]\)])_([0-9]{1,2}|[aeoxn])(?![A-Za-z0-9_])/g, (_m, base, grp) => {
            const sub = [...grp].map((c) => BARE_SUB_MAP[c] || c).join('');
            return `${base}${sub}`;
        })
        .replace(/(\d)\s*[xX]\s*(10[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, '$1 × $2');
}

export type QuizOption = {
    label: string;
    text: string;
};

export type FormattedBlock =
    | { type: 'text'; content: string }
    | { type: 'code'; content: string; lang: string }
    | { type: 'math'; content: string }
    | { type: 'table'; headers: string[]; rows: string[][] }
    | {
        type: 'quiz';
        question: string;
        options: QuizOption[];
        answer?: string;
        explanation?: string;
        index: number;
    }
    | { type: 'quiz_building'; index: number };

export function cleanQuizOuterBold(text: string): string {
    const trimmed = text.trim();
    const boldCount = (trimmed.match(/\*\*/g) || []).length;
    if (boldCount % 2 === 1 && trimmed.endsWith('**')) {
        return trimmed.slice(0, -2).trim();
    }
    if (boldCount % 2 === 1 && trimmed.startsWith('**')) {
        return trimmed.slice(2).trim();
    }
    return trimmed;
}

export function parseQuizLines(rawLines: string[], quizIndex: number): Extract<FormattedBlock, { type: 'quiz' }> | null {
    let question = '';
    const options: QuizOption[] = [];
    const seenLabels = new Set<string>();
    let answer: string | undefined;
    let explanation = '';

    for (const raw of rawLines) {
        const line = raw.trim();
        if (!line) continue;
        const qMatch = line.match(/^(?:\*{0,2}(?:Q\d*|Question\s*\d*|\d+)\s*[:.)]\*{0,2}\s*)(.+)$/i);
        if (qMatch && !question && options.length === 0) {
            question = cleanQuizOuterBold(qMatch[1]);
            continue;
        }
        const ansMatch = line.match(/^(?:\*{0,2}(?:Correct(?:\s+Answer)?|Answer)\s*[:\-]\*{0,2}\s*)\*{0,2}\(?([A-D])\)?(?:\*{0,2}[\).:\-]|$|\s)/i);
        if (ansMatch) {
            if (answer || options.length !== 4) return null;
            answer = ansMatch[1].toUpperCase();
            continue;
        }
        const expMatch = line.match(/^(?:\*{0,2}Explanation\s*[:\-]\*{0,2}\s*)(.+)$/i);
        if (expMatch) {
            if (!answer || explanation) return null;
            explanation = cleanQuizOuterBold(expMatch[1]);
            continue;
        }
        const optMatch = line.match(/^(?:[-*•]\s*)?\*{0,2}\(?([A-D])\)?[\).:\-]\*{0,2}\s+(.+)$/i);
        if (optMatch && !answer && options.length < 4) {
            const label = optMatch[1].toUpperCase();
            const optText = cleanQuizOuterBold(optMatch[2]);
            if (
                !seenLabels.has(label) &&
                optText.length > 0 &&
                !/^(?:correct|incorrect)\b/i.test(optText)
            ) {
                seenLabels.add(label);
                options.push({
                    label,
                    text: optText,
                });
            }
            continue;
        }
        if (!question && options.length === 0) {
            question = cleanQuizOuterBold(line.replace(/^\d+[.)]\s*/, ''));
        } else if (explanation && !/^A\)|^B\)|^C\)|^D\)/i.test(line)) {
            explanation = `${explanation} ${line}`.trim();
        }
    }

    const uniqueOptions = new Set(options.map((option) => option.text.toLowerCase().replace(/\s+/g, ' ')));
    const hasLeakedQuizText = /:::|\bnext question\s*:|\bbrief (?:one|1)[ -]sentence reason\b/i.test(explanation);
    if (!question || options.length !== 4 || uniqueOptions.size !== 4 ||
        !answer || !seenLabels.has(answer) || !explanation || hasLeakedQuizText) {
        return null;
    }

    return {
        type: 'quiz',
        question,
        options,
        answer,
        explanation: explanation || undefined,
        index: quizIndex,
    };
}

export function parseTableCells(line: string): string[] {
    const cells = line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    while (cells.length > 1 && cells[cells.length - 1] === '') {
        cells.pop();
    }
    return cells;
}

export function isTableSeparatorLine(line: string): boolean {
    const cells = parseTableCells(line);
    return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function isTableLine(line: string): boolean {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) return false;
    const pipeCount = (trimmed.match(/\|/g) || []).length;
    return pipeCount >= 2;
}

export function splitStreamingBlocks(
    text: string,
    isStreaming = false,
    isQuizTurn = false,
): FormattedBlock[] {
    const blocks: FormattedBlock[] = [];
    const lines = text.split('\n');
    let inCode = false;
    let codeLang = '';
    let inMath = false;
    let mathOpenedByBracket = false;
    let mathBlankSeen = false;
    let inQuiz = false;
    let quizCount = 0;
    let buffer: string[] = [];

    const flushText = () => {
        if (buffer.length > 0) {
            const joined = buffer.join('\n');
            if (!joined.trim()) {
                buffer = [];
                return;
            }
            if (isStreaming && isQuizTurn) {
                const rawLead = joined.trim();
                if (
                    rawLead.length < 180 &&
                    (/:::|^Q\d*[:.)]|^Question\b|\bquiz\b|\bMCQ/i.test(rawLead) || quizCount === 0)
                ) {
                    buffer = [];
                    return;
                }
            }
            blocks.push({ type: 'text', content: joined });
            buffer = [];
        }
    };

    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const trimmedLine = line.trim();
        if (!inCode && !inMath && /^:::quiz\s*$/i.test(trimmedLine)) {
            if (inQuiz) {
                const question = parseQuizLines(buffer, quizCount + 1);
                if (question) {
                    blocks.push(question);
                    quizCount += 1;
                }
                buffer = [];
            } else {
                flushText();
            }
            inQuiz = true;
            i += 1;
            continue;
        }
        if (inQuiz && /^:::\s*$/.test(trimmedLine)) {
            const parsedQuiz = parseQuizLines(buffer, quizCount + 1);
            if (parsedQuiz) {
                quizCount += 1;
                blocks.push(parsedQuiz);
            } else if (!isStreaming && buffer.length > 0) {
                blocks.push({ type: 'text', content: 'A question was skipped because its answer or explanation could not be read.' });
            }
            buffer = [];
            inQuiz = false;
            i += 1;
            continue;
        }
        if (inQuiz) {
            buffer.push(line);
            i += 1;
            continue;
        }
        if (!inCode && !inMath && /^:::\s*$/.test(trimmedLine)) {
            i += 1;
            continue;
        }
        if (
            !inCode &&
            !inMath &&
            /^(?:\*{0,2}(?:Q\d*|Question\s*\d*|\d+)\s*[:.)]\*{0,2}\s+)\S/i.test(trimmedLine)
        ) {
            const lookahead = lines.slice(i + 1, i + 10);
            const optCount = lookahead.filter((l) =>
                /^\s*(?:[-*]\s*)?\*{0,2}\(?[A-D]\)?[\).:\-]\*{0,2}\s+/.test(l),
            ).length;
            if (optCount >= 2) {
                flushText();
                const quizChunk: string[] = [line];
                i += 1;
                while (i < lines.length) {
                    const nextTrim = lines[i].trim();
                    if (/^:::/.test(nextTrim)) {
                        if (/^:::\s*$/.test(nextTrim)) i += 1;
                        break;
                    }
                    if (
                        quizChunk.length >= 3 &&
                        /^(?:\*{0,2}(?:Q\d*|Question\s*\d*|\d+)\s*[:.)]\*{0,2}\s+)\S/i.test(nextTrim)
                    ) {
                        break;
                    }
                    quizChunk.push(lines[i]);
                    i += 1;
                }
                const parsedQuiz = parseQuizLines(quizChunk, quizCount + 1);
                const readyToShow =
                    parsedQuiz &&
                    (!isStreaming || i < lines.length || parsedQuiz.options.length >= 4 || Boolean(parsedQuiz.answer));
                if (readyToShow && parsedQuiz) {
                    quizCount += 1;
                    blocks.push(parsedQuiz);
                    continue;
                }
                if (isStreaming) {
                    blocks.push({ type: 'quiz_building', index: quizCount + 1 });
                    continue;
                }
                if (parsedQuiz) {
                    quizCount += 1;
                    blocks.push(parsedQuiz);
                    continue;
                }
                if (isQuizTurn) {
                    blocks.push({ type: 'text', content: 'A question was skipped because its answer or explanation could not be read.' });
                } else {
                    buffer.push(...quizChunk);
                }
                continue;
            } else if (isStreaming && isQuizTurn) {
                flushText();
                blocks.push({ type: 'quiz_building', index: quizCount + 1 });
                break;
            }
        }
        const fenceMatch = line.match(/^\s*(?:```|~~~)([a-zA-Z0-9_+-]*)\s*$/);
        if (fenceMatch && !inMath) {
            if (!inCode) {
                flushText();
                inCode = true;
                codeLang = fenceMatch[1] || 'code';
            } else {
                const nonEmpty = buffer.filter((l) => l.trim().length > 0);
                const minIndent = nonEmpty.reduce(
                    (min, l) => Math.min(min, l.match(/^\s*/)?.[0].length ?? 0),
                    nonEmpty.length > 0 ? Infinity : 0,
                );
                const dedented = minIndent > 0 && Number.isFinite(minIndent)
                    ? buffer.map((l) => l.slice(minIndent))
                    : buffer;
                blocks.push({ type: 'code', content: dedented.join('\n'), lang: codeLang });
                buffer = [];
                inCode = false;
                codeLang = '';
            }
            i += 1;
            continue;
        }

        if (!inCode && !inMath) {
            const singleBracketMath = line.match(/^\s*\\\[(.+?)\\\]([,.;:)]?)\s*(.*)$/);
            if (singleBracketMath) {
                flushText();
                blocks.push({ type: 'math', content: singleBracketMath[1].trim() });
                const trailing = `${singleBracketMath[2] ?? ''}${singleBracketMath[3] ? ` ${singleBracketMath[3].trim()}` : ''}`.trim();
                if (trailing) {
                    buffer.push(trailing);
                }
                i += 1;
                continue;
            }
            if (!line.includes('\\]')) {
                const openBracketWithContent = line.match(/^\s*\\\[(.*)$/);
                if (openBracketWithContent) {
                    flushText();
                    inMath = true;
                    mathOpenedByBracket = true;
                    mathBlankSeen = false;
                    if (openBracketWithContent[1].trim()) {
                        buffer.push(openBracketWithContent[1]);
                    }
                    i += 1;
                    continue;
                }
            }
        }
        if (inMath) {
            const closeBracketWithContent = line.match(/^(.*)\\\]\s*(?:\[\/?p\])?\s*(.*)$/);
            if (closeBracketWithContent) {
                if (closeBracketWithContent[1].trim()) {
                    buffer.push(closeBracketWithContent[1]);
                }
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
                if (closeBracketWithContent[2]?.trim()) {
                    buffer.push(closeBracketWithContent[2].trim());
                }
                i += 1;
                continue;
            }
            if (/^\[\/?p\]\s*$/i.test(trimmedLine)) {
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
                i += 1;
                continue;
            }
            if (trimmedLine === '') {
                mathBlankSeen = true;
            } else if (
                mathOpenedByBracket &&
                (/^(?:#{1,6}\s|:::\s*quiz\b|```|~~~|[-*•]\s+\S|\d+\.\s+\S|\*\*(?:Step\s+\d+|Final Answer|In summary|Note|Tip|Warning)\b)/i.test(trimmedLine) ||
                    (mathBlankSeen &&
                        /^[A-Z][a-z]{2,}\b(?:\s+[a-z]{2,}){1,}/.test(trimmedLine) &&
                        !/\\(?:frac|text|sqrt|log|ln|sum|prod|int)\b/.test(trimmedLine)))
            ) {
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
                continue;
            }
        }
        if (!inCode && line.trim() === '$$') {
            if (!inMath) {
                flushText();
                inMath = true;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
            } else {
                const mathContent = buffer.join('\n').trim();
                if (mathContent) {
                    blocks.push({ type: 'math', content: mathContent });
                }
                buffer = [];
                inMath = false;
                mathOpenedByBracket = false;
                mathBlankSeen = false;
            }
            i += 1;
            continue;
        }

        if (!inCode && !inMath && isTableLine(line)) {
            const tableLines: string[] = [];
            while (i < lines.length) {
                if (isTableLine(lines[i])) {
                    tableLines.push(lines[i]);
                    i += 1;
                    continue;
                }
                if (
                    lines[i].trim() === '' &&
                    i + 1 < lines.length &&
                    isTableLine(lines[i + 1])
                ) {
                    i += 1;
                    continue;
                }
                break;
            }
            if (tableLines.length >= 2) {
                flushText();
                const headers = parseTableCells(tableLines[0]);
                const bodyStart = isTableSeparatorLine(tableLines[1]) ? 2 : 1;
                const rows = tableLines
                    .slice(bodyStart)
                    .filter((l) => !isTableSeparatorLine(l))
                    .map((l) => parseTableCells(l));
                blocks.push({ type: 'table', headers, rows });
                continue;
            }
            buffer.push(...tableLines);
            continue;
        }

        buffer.push(line);
        i += 1;
    }

    if (buffer.length > 0 || inCode || inMath || inQuiz) {
        if (inCode) {
            blocks.push({ type: 'code', content: buffer.join('\n'), lang: codeLang });
        } else if (inMath) {
            blocks.push({ type: 'math', content: buffer.join('\n').trim() });
        } else if (inQuiz) {
            if (isStreaming) {
                blocks.push({ type: 'quiz_building', index: quizCount + 1 });
            } else {
                const question = parseQuizLines(buffer, quizCount + 1);
                if (question) {
                    blocks.push(question);
                } else {
                    blocks.push({ type: 'text', content: 'A question was skipped because its answer or explanation could not be read.' });
                }
            }
        } else if (isStreaming && isQuizTurn) {
            blocks.push({ type: 'quiz_building', index: quizCount + 1 });
        } else {
            blocks.push({ type: 'text', content: buffer.join('\n') });
        }
    }

    return blocks;
}

export const SUPERSCRIPT_MAP: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
    '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    '+': '⁺', '-': '⁻', '\u2212': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
    'n': 'ⁿ', 'i': 'ⁱ', '°': '°', 'o': '°',
};
export const SUBSCRIPT_MAP: Record<string, string> = {
    '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
    '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
    '+': '₊', '-': '₋', '\u2212': '₋', '=': '₌', '(': '₍', ')': '₎',
    'a': 'ₐ', 'e': 'ₑ', 'o': 'ₒ', 'x': 'ₓ', 'n': 'ₙ',
};

export function convertScriptGroup(raw: string, map: Record<string, string>, fallbackPrefix: '^' | '_'): string {
    const compact = raw.replace(/\s+/g, '');
    if (!compact) return '';
    if (fallbackPrefix === '^' && (compact === 'circ' || compact === '°' || compact === 'o')) {
        return '°';
    }
    if (compact.length <= 4 && [...compact].every((ch) => Boolean(map[ch]))) {
        return [...compact].map((ch) => map[ch]).join('');
    }
    return compact.length === 1 ? `${fallbackPrefix}${compact}` : `${fallbackPrefix}${compact}`;
}

export function prettifyLatex(input: string): string {
    let out = input
        .replace(/\[\/?p\]/gi, '')
        .replace(/\\\\\s*/g, '\n')
        .replace(/\\_/g, '_')
        .replace(/\\-/g, '-')
        .replace(/\\left|\\right/g, '');
    for (let pass = 0; pass < 3; pass += 1) {
        out = out.replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|operatorname|ce|pu)\{([^{}]*)\}/g, '$1');
    }
    out = out
        .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
        .replace(/\\circ\b|\\degree\b/g, '°')
        .replace(/\\times/g, '×')
        .replace(/\\cdot/g, '·')
        .replace(/\\bullet/g, '•')
        .replace(/\\div/g, '÷')
        .replace(/\\pm/g, '±')
        .replace(/\\mp/g, '∓')
        .replace(/\\leq|\\le\b/g, '≤')
        .replace(/\\geq|\\ge\b/g, '≥')
        .replace(/\\neq|\\ne\b/g, '≠')
        .replace(/\\approx/g, '≈')
        .replace(/\\sim\b/g, '∼')
        .replace(/\\equiv/g, '≡')
        .replace(/\\propto/g, '∝')
        .replace(/\\infty/g, '∞')
        .replace(/\\sum/g, '∑')
        .replace(/\\prod/g, '∏')
        .replace(/\\int/g, '∫')
        .replace(/\\partial/g, '∂')
        .replace(/\\nabla/g, '∇')
        .replace(/\\forall/g, '∀')
        .replace(/\\exists/g, '∃')
        .replace(/\\therefore/g, '∴')
        .replace(/\\because/g, '∵')
        .replace(/\\notin/g, '∉')
        .replace(/\\in\b/g, '∈')
        .replace(/\\subseteq/g, '⊆')
        .replace(/\\subset/g, '⊂')
        .replace(/\\cup/g, '∪')
        .replace(/\\cap/g, '∩')
        .replace(/\\emptyset/g, '∅')
        .replace(/\\dots|\\cdots|\\ldots/g, '…')
        .replace(/\\rightleftharpoons/g, '⇌')
        .replace(/\\leftrightarrow/g, '↔')
        .replace(/\\leftarrow/g, '←')
        .replace(/\\Rightarrow/g, '⇒')
        .replace(/\\Leftrightarrow/g, '⇔')
        .replace(/\\rightarrow|\\to\b/g, '→')
        .replace(/\\arrow|\barrow\b/gi, '→')
        .replace(/\\pi\b/g, 'π')
        .replace(/\\alpha\b/g, 'α')
        .replace(/\\beta\b/g, 'β')
        .replace(/\\gamma\b/g, 'γ')
        .replace(/\\theta\b/g, 'θ')
        .replace(/\\lambda\b/g, 'λ')
        .replace(/\\mu\b/g, 'μ')
        .replace(/\\sigma\b/g, 'σ')
        .replace(/\\omega\b/g, 'ω')
        .replace(/\\phi\b/g, 'φ')
        .replace(/\\Delta\b/g, 'Δ')
        .replace(/\\Sigma\b/g, 'Σ')
        .replace(/\\Omega\b/g, 'Ω')
        .replace(/\\tau\b|\btau\b/g, 'τ')
        .replace(/\\log\b/g, 'log')
        .replace(/\\ln\b/g, 'ln')
        .replace(/\\exp\b/g, 'exp')
        .replace(/\\sin\b/g, 'sin')
        .replace(/\\cos\b/g, 'cos')
        .replace(/\\tan\b/g, 'tan')
        .replace(/\^\{([^{}]*)\}/g, (_m, grp) => convertScriptGroup(grp, SUPERSCRIPT_MAP, '^'))
        .replace(/_\{([^{}]*)\}/g, (_m, grp) => convertScriptGroup(grp, SUBSCRIPT_MAP, '_'))
        .replace(/\^([0-9+\-\u2212ni°])/g, (_m, c) => SUPERSCRIPT_MAP[c] || `^${c}`)
        .replace(/_([0-9+\-\u2212aeoxn])/g, (_m, c) => SUBSCRIPT_MAP[c] || `_${c}`)
        .replace(/\\?\bfrac\{1\}\{2\}/g, '½')
        .replace(/\\?\bfrac\{1\}\{3\}/g, '⅓')
        .replace(/\\?\bfrac\{1\}\{4\}/g, '¼')
        .replace(/\\?\bfrac\{3\}\{4\}/g, '¾')
        .replace(/\\?\bfrac\{([^{}]+)\}\{([^{}]+)\}/g, '($1)/($2)')
        .replace(/(^|[^_^\\])\{([A-Za-z0-9]{1,8})\}/g, '$1$2')
        .replace(/~/g, ' ')
        .replace(/\\(?:quad|qquad|,|;|:|!)/g, ' ')
        .replace(/\\/g, '');

    return out
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter((line, idx, arr) => line.length > 0 || (idx > 0 && idx < arr.length - 1))
        .join('\n')
        .trim();
}

export function parseBalancedGroup(str: string, startIdx: number): { value: string; nextIdx: number } | null {
    if (str[startIdx] !== '{') return null;
    let depth = 0;
    for (let i = startIdx; i < str.length; i += 1) {
        if (str[i] === '{') depth += 1;
        else if (str[i] === '}') {
            depth -= 1;
            if (depth === 0) {
                return { value: str.slice(startIdx + 1, i), nextIdx: i + 1 };
            }
        }
    }
    return null;
}
