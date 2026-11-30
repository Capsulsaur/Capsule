import { describe, expect, it } from 'vitest';
import {
    addRelease,
    aliasHost,
    proxiedLocation,
    proxyTarget,
    releasedVersions,
    resolveRoute,
    slashRedirect,
    stripBase,
    switchHome,
    switchTarget,
    versionFromBranch,
    withBase,
} from './docs-version.mjs';

describe('versionFromBranch', () => {
    it('builds a release branch under /v/X.Y/ and anything else at /', () => {
        expect(versionFromBranch('docs/v0.1')).toEqual({
            version: '0.1',
            base: '/v/0.1/',
        });
        expect(versionFromBranch('master')).toEqual({
            version: null,
            base: '/',
        });
        expect(versionFromBranch(undefined)).toEqual({
            version: null,
            base: '/',
        });
        expect(versionFromBranch('docs/v0.1.2')).toEqual({
            version: null,
            base: '/',
        });
    });
});

describe('versionFromBranch with a release', () => {
    it('moves master, and only master, to /v/dev/', () => {
        const base = (branch) => versionFromBranch(branch, ['0.1']).base;
        expect(base('master')).toBe('/v/dev/');
        expect(base('feat/x')).toBe('/');
        expect(base(undefined)).toBe('/');
        expect(base('docs/v0.1')).toBe('/v/0.1/');
    });
});

describe('resolveRoute', () => {
    const none = { recorded: [], live: [] };
    const one = { recorded: ['0.1'], live: ['0.1'] };
    const pending = { recorded: ['0.1'], live: [] };
    const two = { recorded: ['0.2', '0.1'], live: ['0.2', '0.1'] };
    const stale = { recorded: ['0.2', '0.1'], live: ['0.1'] };
    const to = (location) => ({ kind: 'redirect', location });
    const pass = { kind: 'pass' };
    const missing = { kind: 'missing' };
    const newest = (version, path) => ({ kind: 'newest', version, path });
    const old = (path, indexable) => ({
        kind: 'proxy',
        target: `https://docs-v0-1.capsule-22k.pages.dev${path}`,
        indexable,
    });

    it.each([
        // No release: master is at the root, and every version URL leads there.
        ['/', none, pass],
        ['/guides/x/', none, pass],
        ['/blog/', none, pass],
        ['/v/0.1/guides/x/', none, to('/guides/x/')],
        ['/v/0.1.2/ja/guides/x/', none, to('/ja/guides/x/')],
        ['/v/0.1', none, to('/')],
        ['/v/latest/guides/x/', none, to('/guides/x/')],
        ['/v/dev/guides/x/', none, to('/guides/x/')],
        ['/v', none, to('/')],
        // Released.
        ['/', one, newest('0.1', '/')],
        ['/ja/guides/x/', one, newest('0.1', '/ja/guides/x/')],
        ['/llms.txt', one, newest('0.1', '/llms.txt')],
        ['/v/0.1/guides/x/', one, old('/guides/x/', true)],
        ['/v/0.1', one, to('/v/0.1/')],
        ['/v/0.1.2/guides/x/', one, to('/v/0.1/guides/x/')],
        ['/v/0.1.2', one, to('/v/0.1/')],
        ['/v/0.1.2-rc.1/', one, to('/v/0.1/')],
        ['/v/latest/ja/', one, to('/v/0.1/ja/')],
        ['/v/dev', one, to('/v/dev/')],
        ['/v/dev/guides/x/', one, { kind: 'pass', noindex: true }],
        ['/v/0.3/guides/x/', one, to('/v/dev/guides/x/')],
        ['/v/0.2.0-rc.1/', one, to('/v/dev/')],
        ['/v/0.0/', one, missing],
        ['/v/nonsense/', one, missing],
        ['/robots.txt', one, pass],
        ['/blog/post/', one, to('/v/dev/blog/post/')],
        ['/ja/blog/', one, to('/v/dev/ja/blog/')],
        // Only the newest release is indexed.
        ['/v/0.1/', two, old('/', false)],
        ['/', two, newest('0.2', '/')],
        // Recorded but not deployed: master's docs, or the last live release.
        ['/guides/x/', pending, to('/v/dev/guides/x/')],
        ['/v/0.1/guides/x/', pending, to('/v/dev/guides/x/')],
        ['/v/latest/', pending, to('/v/dev/')],
        ['/', stale, newest('0.1', '/')],
        ['/v/0.2.0/x/', stale, to('/v/dev/x/')],
        // Never off the site.
        ['/v/dev//evil.example/', none, to('/evil.example/')],
        ['/v/0.1.0/\\\\evil.example', none, to('/evil.example')],
        ['//evil.example/', pending, to('/v/dev/evil.example/')],
        // Shared.
        ['/versions.json', one, { kind: 'versions' }],
        ['/rustdoc', none, to('/rustdoc/')],
    ])('%s with %j', (pathname, versions, expected) => {
        expect(resolveRoute(pathname, versions)).toEqual(expected);
    });

    it('proxies rustdoc whatever is released', () => {
        for (const versions of [none, one]) {
            expect(resolveRoute('/rustdoc/a/', versions)).toMatchObject({
                kind: 'proxy',
                target: 'https://capsulsaurus.github.io/Capsule/a/',
            });
        }
    });
});

describe('switchHome', () => {
    it('keeps the locale being read', () => {
        expect(switchHome('/v/0.1/ja/x/', '/v/0.1/', '/v/0.2/')).toBe(
            '/v/0.2/ja/',
        );
        expect(switchHome('/x/', '/', '/v/0.2/')).toBe('/v/0.2/');
    });
});

describe('aliasHost', () => {
    it('names a branch deployment as Cloudflare does', () => {
        expect(aliasHost('docs/v0.1')).toBe('docs-v0-1.capsule-22k.pages.dev');
        expect(aliasHost('docs/v12.30', 'p')).toBe('docs-v12-30.p.pages.dev');
    });
});

describe('withBase', () => {
    const base = '/v/0.1/';

    it('prefixes a site-absolute link', () => {
        expect(withBase('/design/sync/', base)).toBe('/v/0.1/design/sync/');
        expect(withBase('/openapi.json', base)).toBe('/v/0.1/openapi.json');
    });

    it('leaves external, relative, in-page, shared and already-based links', () => {
        for (const href of [
            'https://example.com/',
            '//cdn.example/x',
            '#top',
            'sync/',
            '/rustdoc/capsule_sdk/',
            '/versions.json',
            '/v/0.2/design/',
            '/v/0.1/design/',
            '/blog/',
            '/ja/blog/post/',
        ]) {
            expect(withBase(href, base)).toBe(href);
        }
    });

    it('is the identity on the latest build', () => {
        expect(withBase('/design/', '/')).toBe('/design/');
    });
});

describe('switching versions', () => {
    it('keeps the page across versions', () => {
        expect(stripBase('/v/0.1/design/sync/', '/v/0.1/')).toBe(
            '/design/sync/',
        );
        expect(switchTarget('/v/0.1/design/sync/', '/v/0.1/', '/')).toBe(
            '/design/sync/',
        );
        expect(switchTarget('/design/sync/', '/', '/v/0.2/')).toBe(
            '/v/0.2/design/sync/',
        );
        expect(switchTarget('/v/0.1/', '/v/0.1/', '/v/0.2/')).toBe('/v/0.2/');
    });
});

describe('proxyTarget', () => {
    it('sends an old version to its branch deployment', () => {
        expect(proxyTarget('/v/0.1/design/sync/')).toBe(
            'https://docs-v0-1.capsule-22k.pages.dev/design/sync/',
        );
        expect(proxyTarget('/v/0.1')).toBe(
            'https://docs-v0-1.capsule-22k.pages.dev/',
        );
    });

    it('sends rustdoc to GitHub Pages', () => {
        expect(proxyTarget('/rustdoc/capsule_sdk/index.html')).toBe(
            'https://capsulsaurus.github.io/Capsule/capsule_sdk/index.html',
        );
        expect(proxyTarget('/rustdoc')).toBe(
            'https://capsulsaurus.github.io/Capsule/',
        );
    });

    it('leaves every other path to the site', () => {
        expect(proxyTarget('/design/')).toBeNull();
        expect(proxyTarget('/v/latest/')).toBeNull();
        expect(proxyTarget('/rustdocs/')).toBeNull();
    });
});

describe('slashRedirect', () => {
    it('adds the slash a proxied root needs, and only there', () => {
        expect(slashRedirect('/rustdoc')).toBe('/rustdoc/');
        expect(slashRedirect('/v/0.1')).toBe('/v/0.1/');
        expect(slashRedirect('/rustdoc/')).toBeNull();
        expect(slashRedirect('/design')).toBeNull();
    });
});

describe('proxiedLocation', () => {
    it('keeps an upstream redirect on the docs domain', () => {
        expect(
            proxiedLocation(
                'https://capsulsaurus.github.io/Capsule/capsule_sdk/',
                '/rustdoc/capsule_sdk',
            ),
        ).toBe('/rustdoc/capsule_sdk/');
        expect(
            proxiedLocation(
                'https://docs-v0-1.capsule-22k.pages.dev/design/',
                '/v/0.1/design',
            ),
        ).toBe('/v/0.1/design/');
        expect(
            proxiedLocation('https://elsewhere.example/', '/v/0.1/x'),
        ).toBeNull();
    });
});

describe('versions.json', () => {
    it('lists valid versions newest first', () => {
        expect(
            releasedVersions({ versions: ['0.2', '0.10', 'x', 3, '1.0'] }),
        ).toEqual(['1.0', '0.10', '0.2']);
        expect(releasedVersions(null)).toEqual([]);
    });

    it('adds a release once, by its minor version', () => {
        expect(addRelease({ versions: [] }, '0.1.0')).toEqual({
            versions: ['0.1'],
        });
        expect(addRelease({ versions: ['0.1'] }, '0.1.3')).toEqual({
            versions: ['0.1'],
        });
        expect(addRelease({ versions: ['0.1'] }, '0.2.0')).toEqual({
            versions: ['0.2', '0.1'],
        });
        expect(addRelease({ versions: ['0.1'] }, '0.2.0-rc.1')).toEqual({
            versions: ['0.1'],
        });
        expect(() => addRelease({ versions: [] }, '0.2.0garbage')).toThrow(
            /not a release/,
        );
        expect(() => addRelease({ versions: [] }, 'next')).toThrow(
            /not a release/,
        );
    });
});
