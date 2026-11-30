import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
    authoredPages,
    dependencies,
    MAP,
    treeFindings,
} from '../../scripts/lib/docs-tree.mjs';
import {
    affectedBy,
    componentOf,
    designSidebar,
    mapFindings,
    ownerTable,
    pagesForFile,
    requiredBy,
} from './docs-graph.mjs';
import { PAGES, REDIRECTS, WHY } from './docs-map.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const CONTENT = resolve(ROOT, 'capsule-docs/src/content/docs');

describe('the docs map', () => {
    test('matches the pages, modules and crates in the tree', () => {
        expect(treeFindings(ROOT)).toEqual([]);
    });

    test('names pages whose file path is their slug', () => {
        for (const { slug } of authoredPages(ROOT))
            expect(slug).toMatch(/^[a-z0-9/-]+$/);
        for (const section of ['design', 'development'])
            for (const path of readdirSync(resolve(CONTENT, section), {
                recursive: true,
            }).map(String))
                if (path.endsWith('.md'))
                    expect(
                        readFileSync(resolve(CONTENT, section, path), 'utf8'),
                        path,
                    ).not.toMatch(/^---\n(?:(?!---).*\n)*slug:/);
    });

    test('puts every design page in the sidebar exactly once', () => {
        const walk = (items) =>
            items.flatMap((item) => item.slug ?? walk(item.items));
        expect(walk(designSidebar(MAP)).sort()).toEqual(
            authoredPages(ROOT)
                .map(({ slug }) => slug)
                .filter((slug) => /^design(\/|$)/.test(slug))
                .sort(),
        );
    });

    test('points every page with a story at a post that exists', () => {
        const slugs = authoredPages(ROOT).map(({ slug }) => slug);
        for (const [slug, post] of Object.entries(WHY)) {
            expect(slugs).toContain(slug);
            expect(existsSync(resolve(CONTENT, `${post}.md`)), post).toBe(true);
        }
    });

    test('redirects only retired routes, to pages that exist', () => {
        const live = authoredPages(ROOT).map(({ slug }) => `/${slug}/`);
        for (const [from, to] of Object.entries(REDIRECTS)) {
            expect(live, from).not.toContain(from);
            if (/^\/(design|development)\//.test(to))
                expect(live, to).toContain(to.replace(/#.*/, ''));
        }
    });
});

// UPDATE_MAP=1 rewrites the table from the map.
test('the owner table on the principles page is the map', () => {
    const path = resolve(CONTENT, 'design/principles.md');
    const page = readFileSync(path, 'utf8');
    const BLOCK = /(<!-- map:start -->\n)[\s\S]*?(<!-- map:end -->)/;
    const cells = (text) =>
        text.replace(/ *\| */g, '|').replace(/-{3,}/g, '---');
    const proposed = new Set(
        authoredPages(ROOT)
            .filter(({ maturity }) => maturity)
            .map(({ slug }) => slug),
    );
    const table = ownerTable(PAGES, proposed);
    if (process.env.UPDATE_MAP) {
        const fill = (_, a, b) => `${a}\n${table}\n\n${b}`;
        writeFileSync(path, page.replace(BLOCK, fill));
        return;
    }
    expect(cells(BLOCK.exec(page)?.[0] ?? '')).toContain(cells(table));
});

test('dependencies reads every form a manifest may use', () => {
    expect(
        dependencies(`
[dependencies] # comment
a = "1"
"b" = { version = "1" }
renamed = { package = "c", version = "1" }
[dependencies.d]
version = "1"
[build-dependencies]
e = "1"
[target.'cfg(unix)'.dependencies]
f = "1"
[dev-dependencies]
g = "1"
`).sort(),
    ).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
});

const component = (id, rank) => ({
    id,
    rank,
    label: id,
    dirs: [],
    kind: 'repo',
});
const row = (slug, subsystem, needs = [], owns = []) => ({
    slug,
    subsystem,
    needs,
    owns,
});
const SMALL = {
    components: [component('low', 0), component('high', 1)],
    subsystems: [
        { id: 'low/a', label: 'A', modules: ['x/one'] },
        { id: 'high/b', label: 'B', modules: [] },
    ],
    pages: [
        row('design/a', 'low/a'),
        row('design/b', 'high/b', ['design/a']),
        row('design/c', 'high/b', ['design/b']),
    ],
};
const TREE = {
    slugs: ['design/a', 'design/b', 'design/c'],
    modules: ['x/one'],
};
const broken = (change, tree = TREE) =>
    mapFindings({ ...SMALL, ...change }, tree).join('\n');

describe('mapFindings', () => {
    test('accepts a sound map', () => {
        expect(mapFindings(SMALL, TREE)).toEqual([]);
    });

    test.each([
        [
            'a cycle',
            {
                pages: [
                    row('design/a', 'low/a', ['design/b']),
                    row('design/b', 'low/a', ['design/a']),
                    row('design/c', 'low/a'),
                ],
            },
            /cycle: design\/a → design\/b → design\/a/,
        ],
        [
            'a missing row',
            { pages: SMALL.pages.slice(0, 2) },
            /design\/c has no row/,
        ],
        [
            'a stale row',
            { pages: [...SMALL.pages, row('design/gone', 'low/a')] },
            /design\/gone .* is not a page/,
        ],
        [
            'an unknown need',
            {
                pages: [
                    ...SMALL.pages.slice(0, 2),
                    row('design/c', 'high/b', ['design/z']),
                ],
            },
            /needs design\/z, which has no row/,
        ],
        [
            'an unknown subsystem',
            { pages: [...SMALL.pages.slice(0, 2), row('design/c', 'high/z')] },
            /unknown subsystem high\/z/,
        ],
        [
            'an upward need',
            {
                pages: [
                    row('design/a', 'low/a', ['design/b']),
                    row('design/b', 'high/b'),
                    row('design/c', 'high/b'),
                ],
            },
            /higher component/,
        ],
        [
            'two owners',
            { pages: SMALL.pages.map((p) => ({ ...p, owns: ['Keys'] })) },
            /"Keys" is owned by both/,
        ],
    ])('reports %s', (_name, change, message) => {
        expect(broken(change)).toMatch(message);
    });

    test('reports unclaimed and vanished modules', () => {
        const findings = broken({}, { ...TREE, modules: ['x/two'] });
        expect(findings).toMatch(/x\/two belongs to no subsystem/);
        expect(findings).toMatch(/x\/one is claimed but does not exist/);
    });
});

test('requiredBy and affectedBy invert needs', () => {
    expect(requiredBy(SMALL.pages).get('design/a')).toEqual(['design/b']);
    expect([...affectedBy(SMALL.pages, ['design/a'])]).toEqual([
        'design/a',
        'design/b',
        'design/c',
    ]);
});

test('pagesForFile finds the pages of a changed module', () => {
    expect(pagesForFile(SMALL, 'x/src/one/deep.rs')).toEqual(['design/a']);
    expect(pagesForFile(SMALL, 'x/src/one.rs')).toEqual(['design/a']);
    expect(pagesForFile(SMALL, 'README.md')).toEqual([]);
});

test('designSidebar nests subsystems only where a component has several', () => {
    const group = (label, ...slugs) => ({
        label,
        collapsed: true,
        items: slugs.map((slug) => ({ slug })),
    });
    expect(designSidebar(SMALL)).toEqual([
        group('low', 'design/a'),
        group('high', 'design/b', 'design/c'),
    ]);
    expect(
        designSidebar({
            ...SMALL,
            subsystems: [
                ...SMALL.subsystems,
                { id: 'high/c', label: 'C', modules: [] },
            ],
            pages: [
                row('design/high', 'high/b'),
                ...SMALL.pages.slice(0, 2),
                row('design/c', 'high/c'),
            ],
        })[1],
    ).toEqual({
        label: 'high',
        collapsed: true,
        items: [
            { slug: 'design/high' },
            group('B', 'design/b'),
            group('C', 'design/c'),
        ],
    });
});

test('ownerTable leaves out proposed pages and pages that own nothing', () => {
    const pages = [
        row('design/a', 'low/a', [], ['One', 'Two']),
        row('design/b', 'low/a'),
        row('design/c', 'low/a', [], ['Three']),
    ];
    expect(ownerTable(pages, new Set(['design/c'])).split('\n')).toEqual([
        '| Domain | Owner doc |',
        '| --- | --- |',
        '| One, Two | [](/design/a/) |',
    ]);
});

test('componentOf reads the id prefix', () => {
    expect(componentOf('core/crypto')).toBe('core');
});
