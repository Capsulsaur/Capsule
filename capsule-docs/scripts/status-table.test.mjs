import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { pageSources } from './lib/pages.mjs';
import { statusTable, withStatus } from './lib/status-table.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const page = (rules) => `:::rules[T]{complete}\n\n${rules}\n\n:::\n`;

test('counts a subsystem by its built and planned rules', () => {
    const sources = new Map([
        ['design/sync', page('S1. Built.\n\nS2 (planned #1). Not.')],
    ]);
    expect(statusTable(sources)).toContain('| Transfer & Sync | 1 | 1 |');
});

test("the README's table is current: mise run readme-status", () => {
    const readme = readFileSync(resolve(ROOT, 'README.md'), 'utf8');
    expect(readme).toBe(withStatus(readme, pageSources(ROOT)));
});
