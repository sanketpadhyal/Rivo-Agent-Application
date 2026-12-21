export function normalizeVersion(raw: string): string {
    return raw.trim().replace(/^v/i, '').split('-')[0].split('+')[0];
}

export function isNewerVersion(current: string, candidate: string): boolean {
    const a = normalizeVersion(current)
        .split('.')
        .map((n) => parseInt(n, 10));
    const b = normalizeVersion(candidate)
        .split('.')
        .map((n) => parseInt(n, 10));
    if (a.some(Number.isNaN) || b.some(Number.isNaN)) return false;
    const len = Math.max(a.length, b.length, 3);
    for (let i = 0; i < len; i += 1) {
        const av = a[i] ?? 0;
        const bv = b[i] ?? 0;
        if (bv > av) return true;
        if (bv < av) return false;
    }
    return false;
}
