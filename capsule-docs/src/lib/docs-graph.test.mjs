import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
    affectedBy,
    componentOf,
    mapFindings,
    pagesForFile,
    requiredBy,
    sidebarGroups,
} from './docs-graph.mjs';
import { COMPONENTS, PAGES, SUBSYSTEMS } from './docs-map.mjs';

const ROOT = resolve(import.meta.dirname, '../../..');
const CONTENT = resolve(ROOT, 'capsule-docs/src/content/docs');

/** Slugs of every authored page under design/ and development/. */
function authoredSlugs() {
    return ['design', 'development'].flatMap((section) =>
        readdirSync(resolve(CONTENT, section), { recursive: true })
            .map(String)
            .filter((path) => /\.mdx?$/.test(path))
            .map((path) =>
                `${section}/${path.replaceAll('\\', '/')}`
                    .replace(/\.mdx?$/, '')
                    .replace(/\/index$/, ''),
            ),
    );
}

/** `<dir>/<module>` for each root-level module of each mapped directory. */
function rootModules() {
    return COMPONENTS.flatMap(({ dirs }) => dirs).flatMap((dir) => {
        const names = readdirSync(resolve(ROOT, dir, 'src'))
            .map((name) => name.replace(/\.rs$/, ''))
            .filter((name) => !['lib', 'main', 'bin'].includes(name));
        return [...new Set(names)].map((name) => `${dir}/${name}`);
    });
}

describe('the docs map', () => {
    test('matches the pages and modules in the tree', () => {
        expect(
            mapFindings(
                {
                    components: COMPONENTS,
                    subsystems: SUBSYSTEMS,
                    pages: PAGES,
                },
                { slugs: authoredSlugs(), modules: rootModules() },
            ),
        ).toEqual([]);
    });

    test('orders components so every crate dependency points down', () => {
        const owner = new Map(
            COMPONENTS.flatMap((c) => c.dirs.map((dir) => [dir, c])),
        );
        for (const [dir, component] of owner) {
            const manifest = readFileSync(
                resolve(ROOT, dir, 'Cargo.toml'),
                'utf8',
            );
            const normal =
                /^\[dependencies\]\n([\s\S]*?)(?=^\[|$(?![\s\S]))/m.exec(
                    manifest,
                );
            for (const [, name] of (normal?.[1] ?? '').matchAll(
                /^([a-z][\w-]*)\s*[=.]/gm,
            )) {
                const target = owner.get(name);
                if (target)
                    expect(
                        target.rank,
                        `${dir} depends on ${name}`,
                    ).toBeLessThanOrEqual(component.rank);
            }
        }
    });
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

test('sidebarGroups groups pages by subsystem and drops empty groups', () => {
    expect(sidebarGroups(SMALL, 'design')).toEqual([
        { label: 'A', items: [{ slug: 'design/a' }] },
        { label: 'B', items: [{ slug: 'design/b' }, { slug: 'design/c' }] },
    ]);
    expect(sidebarGroups(SMALL, 'development')).toEqual([]);
});

test('componentOf reads the id prefix', () => {
    expect(componentOf('core/crypto')).toBe('core');
});
