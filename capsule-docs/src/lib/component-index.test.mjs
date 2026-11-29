import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { componentBlock, indexSlug } from './component-index.mjs';
import { COMPONENTS, PAGES, SUBSYSTEMS } from './docs-map.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const CONTENT = resolve(ROOT, 'capsule-docs/src/content/docs');
const MAP = { components: COMPONENTS, subsystems: SUBSYSTEMS, pages: PAGES };
const BLOCK = /(<!-- map:start -->\n)[\s\S]*?(<!-- map:end -->)/;
// Table padding is the formatter's business, not the generator's.
const cells = (text) => text.replace(/ *\| */g, '|').replace(/-{3,}/g, '---');
const INDEXED = ['core', 'protocol', 'library', 'server', 'sdk', 'apps'];

// UPDATE_MAP=1 rewrites each component page's block from the map.
test.each(INDEXED)('the %s index shows exactly its part of the map', (id) => {
    const path = resolve(CONTENT, `${indexSlug(id)}/index.md`);
    const page = readFileSync(path, 'utf8');
    const block = componentBlock(MAP, id);
    if (process.env.UPDATE_MAP) {
        const fill = (_, a, b) => `${a}\n${block}\n\n${b}`;
        writeFileSync(path, page.replace(BLOCK, fill));
        return;
    }
    expect(cells(BLOCK.exec(page)?.[0] ?? '')).toContain(cells(block));
});

/** The crates a manifest links normally or at build time, on any target. */
function dependencies(dir) {
    const manifest = readFileSync(resolve(ROOT, dir, 'Cargo.toml'), 'utf8');
    const toml = Bun.TOML.parse(manifest);
    return [toml, ...Object.values(toml.target ?? {})].flatMap((table) =>
        ['dependencies', 'build-dependencies'].flatMap((kind) =>
            Object.entries(table[kind] ?? {}).map(
                ([name, spec]) => spec.package ?? name,
            ),
        ),
    );
}

describe('the component diagram', () => {
    const page = readFileSync(
        resolve(CONTENT, 'development/components.md'),
        'utf8',
    );
    const source = /```mermaid[^\n]*\n([\s\S]*?)```/.exec(page)[1];
    const label = new Map(
        [...source.matchAll(/^ {2}(\w+)\[([\w-]+)\]/gm)].map((m) => [
            m[1],
            m[2],
        ]),
    );
    const crates = [...label.values()].filter((name) =>
        existsSync(resolve(ROOT, name, 'Cargo.toml')),
    );
    const drawn = [...source.matchAll(/^ {2}(\w+) --> (\w+)$/gm)]
        .map((m) => [label.get(m[1]), label.get(m[2])])
        .filter((edge) => edge.every((name) => crates.includes(name)));
    const reachable = (from) => {
        const seen = new Set([from]);
        for (const at of seen)
            for (const [a, b] of drawn) if (a === at) seen.add(b);
        return [...seen];
    };

    test('draws the crates it is meant to', () => {
        expect(crates.length).toBeGreaterThanOrEqual(9);
        expect(drawn.length).toBeGreaterThanOrEqual(9);
    });

    test('draws no dependency between crates that is not real', () => {
        for (const [from, to] of drawn)
            expect(dependencies(from), `${from} --> ${to}`).toContain(to);
    });

    test('implies every real dependency between its crates', () => {
        for (const from of crates)
            for (const to of dependencies(from))
                if (crates.includes(to))
                    expect(reachable(from), `${from} --> ${to}`).toContain(to);
    });

    test('links every mapped component to its index', () => {
        const clicks = new Map(
            [...source.matchAll(/^ {2}click (\w+) "\/([^"]+)\/"$/gm)].map(
                (m) => [label.get(m[1]), m[2]],
            ),
        );
        for (const { id, dirs } of COMPONENTS)
            for (const dir of dirs)
                expect(clicks.get(dir), dir).toBe(indexSlug(id));
        const slugs = PAGES.map(({ slug }) => slug);
        for (const slug of clicks.values()) expect(slugs).toContain(slug);
    });
});
