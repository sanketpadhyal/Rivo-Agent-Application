import { NativeModules } from 'react-native';

export const rivoSpeech = NativeModules.RivoSpeech as {
    speak: (text: string, serial: number) => Promise<void>;
    setSpeed?: (rate: number) => void;
    stop: () => void;
} | undefined;

const SUP_DIGIT_VALUE: Record<string, string> = {
    '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
    '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
    '⁺': '+', '⁻': '-',
};

export function formatTextForSpeech(raw: string): string {
    let text = raw
        .replace(/```([a-zA-Z0-9_+-]*)\n[\s\S]*?```/g, (_m, lang) =>
            lang ? `\nHere is the ${lang} code snippet.\n` : '\nHere is the code snippet.\n',
        )
        .replace(/~~~([a-zA-Z0-9_+-]*)\n[\s\S]*?~~~/g, (_m, lang) =>
            lang ? `\nHere is the ${lang} code snippet.\n` : '\nHere is the code snippet.\n',
        )
        .replace(/:::quiz\s*([\s\S]*?):::/gi, (_m, body) =>
            `\n${String(body)
                .replace(/^Q:\s*/gim, 'Question: ')
                .replace(/^([A-D])\)\s*/gim, 'Option $1: ')
                .replace(/^Answer:\s*/gim, 'Correct answer: ')}\n`,
        )
        .replace(/^\|(?:\s*:?-{2,}:?\s*\|)+\s*$/gm, '')
        .replace(/^\|(.+)\|\s*$/gm, (_m, row) =>
            `${String(row)
                .split('|')
                .map((cell) => cell.trim())
                .filter(Boolean)
                .join(', ')}.`,
        )
        .replace(/^>\s?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/gim, (_m, kind) => `${kind}: `)
        .replace(/!?\[([^\]]+)\]\(([^)]+)\)/g, '$1')
        .replace(/https?:\/\/\S+/gi, 'link')
        .replace(/\[\/?p\]/gi, '')
        .replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|operatorname|ce|pu)\{([^{}]*)\}/g, '$1')
        .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, ' $1 over $2 ')
        .replace(/\\sqrt\{([^{}]+)\}/g, ' square root of $1 ')
        .replace(/\\left|\\right/g, '')
        .replace(/\\\[|\\\]|\\\(|\\\)/g, ' ')
        .replace(/\$\$/g, ' ')
        .replace(/\$([^$\n]+)\$/g, ' $1 ')
        .replace(/\\times/g, ' times ')
        .replace(/\\div/g, ' divided by ')
        .replace(/\\pm/g, ' plus or minus ')
        .replace(/\\approx/g, ' approximately ')
        .replace(/\\neq|\\ne\b/g, ' not equal to ')
        .replace(/\\leq|\\le\b/g, ' less than or equal to ')
        .replace(/\\geq|\\ge\b/g, ' greater than or equal to ')
        .replace(/\\rightarrow|\\to\b/g, ' gives ')
        .replace(/\\circ|\\degree/g, ' degrees ')
        .replace(/\\\\/g, '. ')
        .replace(/\bH2SO4\b|H₂SO₄/g, 'sulfuric acid')
        .replace(/\bH2O\b|H₂O/g, 'water')
        .replace(/\bCO2\b|CO₂/g, 'carbon dioxide')
        .replace(/\[H\^?\+\]|\[H⁺\]/g, 'hydrogen ion concentration')
        .replace(/\bH\^?\+\b|H⁺/g, 'H plus')
        .replace(/\bOH-\b|OH⁻/g, 'O H minus')
        .replace(/10\^\(?(-?\d+)\)?/g, (_m, exp) =>
            Number(exp) < 0 ? `10 to the minus ${Math.abs(Number(exp))}` : `10 to the ${exp}`,
        )
        .replace(/10([⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_m, sup) => {
            const plain = [...sup].map((c) => SUP_DIGIT_VALUE[c] ?? c).join('');
            return plain.startsWith('-')
                ? `10 to the minus ${plain.slice(1)}`
                : `10 to the ${plain}`;
        })
        .replace(/×/g, ' times ')
        .replace(/÷/g, ' divided by ')
        .replace(/≈/g, ' approximately ')
        .replace(/≠/g, ' not equal to ')
        .replace(/≤/g, ' less than or equal to ')
        .replace(/≥/g, ' greater than or equal to ')
        .replace(/→/g, ' gives ')
        .replace(/±/g, ' plus or minus ')
        .replace(/°/g, ' degrees')
        .replace(/½/g, 'one half')
        .replace(/⅓/g, 'one third')
        .replace(/¼/g, 'one quarter')
        .replace(/¾/g, 'three quarters')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/^[ \t]*(?:#{1,6}|>|[-*•+])\s+/gm, '')
        .replace(/[*_~`\\{}]/g, '')
        .replace(/\p{Extended_Pictographic}/gu, '');

    return text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => (/[.!?:,;]$/.test(line) ? line : `${line}.`))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
}

export function stopSystemVoice(): void {
    rivoSpeech?.stop();
}

export async function speakWithSystemVoice(
    text: string,
    serial: number,
    rate = 1,
): Promise<boolean> {
    if (!rivoSpeech?.speak) {
        throw new Error('Update the Android build to use system read-aloud.');
    }
    const clean = formatTextForSpeech(text);
    if (!clean) return false;
    rivoSpeech.setSpeed?.(rate);
    await rivoSpeech.speak(clean, serial);
    return true;
}
