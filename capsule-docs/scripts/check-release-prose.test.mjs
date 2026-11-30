import { describe, expect, it } from 'vitest';
import { markedLines, releaseProse } from './check-release-prose.mjs';

const pages = [
    { path: 'a.md', source: 'x\n\n<!-- pre-release-only -->\n\nNo release.' },
    { path: 'b.mdx', source: '{/* pre-release-only */}' },
    { path: 'c.md', source: 'the word pre-release-only in prose' },
];

describe('releaseProse', () => {
    it('finds the marker in Markdown and MDX, not in prose', () => {
        expect(pages.map(({ source }) => markedLines(source))).toEqual([
            [3],
            [1],
            [],
        ]);
    });

    it('allows marked prose until a release is recorded', () => {
        expect(releaseProse(pages, { versions: [] })).toEqual({
            marked: 2,
            findings: [],
        });
        expect(releaseProse(pages, { versions: ['0.1'] }).findings).toEqual([
            { path: 'a.md', line: 3 },
            { path: 'b.mdx', line: 1 },
        ]);
    });
});
