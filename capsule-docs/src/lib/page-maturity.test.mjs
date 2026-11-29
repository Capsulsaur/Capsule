import { expect, test } from 'vitest';
import { entryStatus } from './entry-audit.mjs';
import { MATURITIES, maturityNotice, parseMaturity } from './page-maturity.mjs';
import { navBadge, titleBadge } from './status-badge.mjs';

const page = (line) =>
    `---\ntitle: A\n${line}\naudit: none\n---\nmaturity: x\n`;

test('parseMaturity reads only the frontmatter and rejects unknown values', () => {
    expect(parseMaturity(page('maturity: draft'))).toBe('draft');
    expect(parseMaturity(`\uFEFF${page('maturity: draft')}`)).toBe('draft');
    expect(parseMaturity(page('maturity: draft').replace('---', '--- '))).toBe(
        'draft',
    );
    for (const odd of [
        'maturity : draft',
        '"maturity": draft',
        'maturity: !!str draft',
        'maturity: draft2',
        'maturity: "draft"',
    ])
        expect(() => parseMaturity(page(odd))).toThrow(/write maturity as/);
    expect(parseMaturity(page('tags: []'))).toBeUndefined();
    expect(() => parseMaturity(page('maturity: final'))).toThrow(/final/);
});

test.each(MATURITIES)('%s has a notice and both badges', (maturity) => {
    expect(maturityNotice(maturity)).toBeTruthy();
    expect(titleBadge(maturity)).toEqual(navBadge(maturity));
});

test('a stable page has no notice', () => {
    expect(maturityNotice(undefined)).toBeUndefined();
});

test('maturity outranks the audit status', () => {
    const entry = { id: 'a', filePath: 'a.md', data: { audit: 'none' } };
    const read = () => page('tags: []');
    expect(entryStatus(entry, read)).toBe('unaudited');
    expect(
        entryStatus(
            { ...entry, data: { ...entry.data, maturity: 'draft' } },
            read,
        ),
    ).toBe('draft');
});
