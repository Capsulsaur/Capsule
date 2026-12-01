// The ledger is where an old rule label resolves (ADR-0041): every row that
// was kept or merged names a rule that exists.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { rulesOf } from './lib/rules.mjs';

const ROOT = resolve(import.meta.dirname, '..');
const CONTENT = resolve(ROOT, 'src/content/docs');

test('every kept or merged label names a rule', () => {
    const labels = new Map();
    const of = (page) => {
        if (!labels.has(page)) {
            const file = resolve(CONTENT, page);
            labels.set(
                page,
                new Set(
                    existsSync(file)
                        ? rulesOf(readFileSync(file, 'utf8')).map(
                              ({ label }) => label,
                          )
                        : [],
                ),
            );
        }
        return labels.get(page);
    };
    const dead = readFileSync(resolve(ROOT, 'rule-ledger.tsv'), 'utf8')
        .split('\n')
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => line.split('\t'))
        .filter(([, , disposition]) => /^(kept|merged)$/.test(disposition))
        .filter(([, , , target]) => {
            const [page, label] = target.split('#');
            return !of(page).has(label);
        });
    expect(dead).toEqual([]);
});
