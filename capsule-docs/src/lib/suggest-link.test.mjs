import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { resolveBuildCommit } from './build-commit.mjs';
import { suggestUrl } from './suggest-link.mjs';

const FORM = resolve(
    import.meta.dirname,
    '../../../.github/ISSUE_TEMPLATE/docs_suggestion.yml',
);

test('prefills the page and the commit it was read at', () => {
    const commit = resolveBuildCommit({}, () =>
        '0123456789abcdef'.repeat(3).slice(0, 40),
    );
    const url = new URL(suggestUrl('design/sync', commit));
    expect(url.searchParams.get('template')).toBe('docs_suggestion.yml');
    expect(url.searchParams.get('page')).toBe('design/sync (at 0123456789ab)');
});

test('names only the page when the commit is unknown', () => {
    const url = new URL(suggestUrl('design/a&b', null));
    expect(url.searchParams.get('page')).toBe('design/a&b');
});

test('targets a form that has the field it fills', () => {
    expect(readFileSync(FORM, 'utf8')).toMatch(/^ +id: page$/m);
});
