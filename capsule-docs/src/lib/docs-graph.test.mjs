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

/** Crates that are bindings, harnesses or tooling: no design page describes them. */
const UNMAPPED = [
    'capsule-core-ffi',
    'capsule-e2e',
    'capsule-server/migration',
    'capsule-test-postgres',
    'capsule-wasm',
    'xtask',
];

/**
 * Slugs of every authored page under design/ and development/, by Starlight's
 * own rule: its Markdown extensions, and no path segment starting with `_`.
 */
function authoredSlugs() {
    return ['design', 'development'].flatMap((section) =>
        readdirSync(resolve(CONTENT, section), { recursive: true })
            .map((path) => String(path).replaceAll('\\', '/'))
            .filter((path) =>
                /\.(md|mdx|markdown|mdown|mkdn|mkd|mdwn)$/.test(path),
            )
            .filter((path) => !/(^|\/)_/.test(path))
            .map((path) =>
                `${section}/${path}`
                    .replace(/\.\w+$/, '')
                    .replace(/\/index$/, ''),
            ),
    );
}

/** The crates a manifest links normally or at build time, on any target. */
function dependencies(manifest) {
    const toml = Bun.TOML.parse(manifest);
    return [toml, ...Object.values(toml.target ?? {})].flatMap((table) =>
        ['dependencies', 'build-dependencies'].flatMap((kind) =>
            Object.entries(table[kind] ?? {}).map(
                ([name, spec]) => spec.package ?? name,
            ),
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

    test('names pages whose file path is their slug', () => {
        for (const slug of authoredSlugs())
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

    test('maps or exempts every workspace crate', () => {
        const { workspace } = Bun.TOML.parse(
            readFileSync(resolve(ROOT, 'Cargo.toml'), 'utf8'),
        );
        const known = [...COMPONENTS.flatMap(({ dirs }) => dirs), ...UNMAPPED];
        expect(workspace.members.filter((m) => !known.includes(m))).toEqual([]);
    });

    test('orders components so every crate dependency points down', () => {
        const owner = new Map(
            COMPONENTS.flatMap((c) => c.dirs.map((dir) => [dir, c])),
        );
        for (const [dir, component] of owner) {
            const names = dependencies(
                readFileSync(resolve(ROOT, dir, 'Cargo.toml'), 'utf8'),
            );
            for (const name of names) {
                expect(UNMAPPED, `${dir} depends on ${name}`).not.toContain(
                    name,
                );
                const rank = owner.get(name)?.rank ?? 0;
                expect(rank, `${dir} depends on ${name}`).toBeLessThanOrEqual(
                    component.rank,
                );
            }
        }
    });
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
