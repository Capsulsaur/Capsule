import { describe, expect, it, vi } from 'vitest';
import { handle, liveVersions } from './docs-router.mjs';

const ORIGIN = 'https://capsule.justinchung.net';
const V01 = 'https://docs-v0-1.capsule-22k.pages.dev';

/** Dependencies over a map of upstream URL to response factory. */
function setup(recorded, upstream = {}) {
    const store = new Map();
    const deps = {
        recorded: { versions: recorded },
        fetch: vi.fn(async (url) => {
            const answer = upstream[url];
            if (answer === 'down') throw new Error('unreachable');
            return answer ? answer() : new Response('no', { status: 404 });
        }),
        cache: {
            match: async (key) => store.get(key),
            put: async (key, value) => void store.set(key, value),
        },
        log: vi.fn(),
    };
    const next = vi.fn(async () => new Response('static'));
    const get = (path, { origin = ORIGIN, env = {}, ...init } = {}) =>
        handle({ request: new Request(origin + path, init), env, next }, deps);
    return { deps, next, get };
}

const ok =
    (headers = {}) =>
    () =>
        new Response('release', { headers });

describe('handle', () => {
    it('serves the site untouched, with no upstream request, before a release', async () => {
        const { deps, get } = setup([]);
        expect(await (await get('/guides/x/')).text()).toBe('static');
        expect(deps.fetch).not.toHaveBeenCalled();
    });

    it('sends a version URL to master before a release, keeping the query', async () => {
        const response = await setup([]).get('/v/0.1.0/guides/x/?a=1');
        expect(response.status).toBe(302);
        expect(response.headers.get('location')).toBe('/guides/x/?a=1');
    });

    it('does nothing on a release deployment, so proxied pages cannot loop', async () => {
        const { deps, next, get } = setup(['0.1'], { [`${V01}/`]: ok() });
        for (const path of ['/', '/guides/x/', '/v/0.1/', '/versions.json']) {
            const response = await get(path, { origin: V01 });
            expect(await response.text()).toBe('static');
        }
        expect(next).toHaveBeenCalledTimes(4);
        expect(deps.fetch).not.toHaveBeenCalled();
    });

    it('acts on the host a local preview names', async () => {
        const response = await setup([]).get('/v/latest/', {
            origin: 'http://localhost:8788',
            env: { DOCS_HOST: 'localhost' },
        });
        expect(response.headers.get('location')).toBe('/');
    });

    it('sends an unversioned page to the newest release that has it', async () => {
        const { get } = setup(['0.1'], {
            [`${V01}/`]: ok(),
            [`${V01}/guides/x/`]: ok(),
        });
        const there = await get('/guides/x/');
        expect(there.status).toBe(302);
        expect(there.headers.get('location')).toBe('/v/0.1/guides/x/');
        const gone = await get('/guides/new/');
        expect(gone.headers.get('location')).toBe('/v/dev/guides/new/');
    });

    it('shows master until the recorded release is deployed', async () => {
        for (const upstream of [{}, { [`${V01}/`]: 'down' }]) {
            const { get } = setup(['0.1'], upstream);
            expect((await get('/')).headers.get('location')).toBe('/v/dev/');
            expect(await (await get('/versions.json')).json()).toEqual({
                versions: [],
            });
        }
    });

    it('lists only deployed releases', async () => {
        const { get } = setup(['0.1', '0.2'], { [`${V01}/`]: ok() });
        const response = await get('/versions.json');
        expect(await response.json()).toEqual({ versions: ['0.1'] });
        expect(response.headers.get('cache-control')).toMatch(/max-age/);
    });

    it('indexes the newest release and nothing else', async () => {
        const noindex = { 'x-robots-tag': 'noindex' };
        const { get } = setup(['0.2', '0.1'], {
            [`${V01}/`]: ok(noindex),
            'https://docs-v0-2.capsule-22k.pages.dev/': ok(noindex),
        });
        const robots = async (path) =>
            (await get(path)).headers.get('x-robots-tag');
        expect(await robots('/v/0.2/')).toBeNull();
        expect(await robots('/v/0.1/')).toBe('noindex');
        expect(await robots('/v/dev/')).toBe('noindex');
    });

    it('keeps a proxied redirect on the docs domain', async () => {
        const { get } = setup(['0.1'], {
            [`${V01}/`]: ok(),
            [`${V01}/design`]: () =>
                new Response(null, {
                    status: 308,
                    headers: { location: '/design/' },
                }),
        });
        const response = await get('/v/0.1/design');
        expect(response.status).toBe(308);
        expect(response.headers.get('location')).toBe('/v/0.1/design/');
    });

    it('never forwards cookies or credentials', async () => {
        const { deps, get } = setup(['0.1'], { [`${V01}/`]: ok() });
        await get('/v/0.1/', {
            headers: { cookie: 'a=1', authorization: 'x', accept: 'text/html' },
        });
        const { headers } = deps.fetch.mock.calls.at(-1)[1];
        expect([...headers.keys()]).toEqual(['accept']);
    });

    it('answers a version that never existed with the site 404', async () => {
        const { get } = setup(['0.1'], { [`${V01}/`]: ok() });
        expect((await get('/v/0.0/')).status).toBe(404);
    });

    it('refuses a write to a routed path', async () => {
        const response = await setup([]).get('/rustdoc/', { method: 'POST' });
        expect(response.status).toBe(405);
    });

    it('logs one structured line per decision', async () => {
        const { deps, get } = setup([]);
        await get('/v/0.1/x/');
        expect(deps.log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
            {
                event: 'docs.route',
                path: '/v/0.1/x/',
                kind: 'redirect',
                target: '/x/',
            },
        ]);
    });
});

describe('liveVersions', () => {
    it('caches a success but retries a failure', async () => {
        const { deps } = setup([], { [`${V01}/`]: ok() });
        for (let i = 0; i < 2; i++) {
            expect(await liveVersions(['0.2', '0.1'], undefined, deps)).toEqual(
                ['0.1'],
            );
        }
        expect(deps.fetch.mock.calls.map(([url]) => url)).toEqual([
            'https://docs-v0-2.capsule-22k.pages.dev/',
            `${V01}/`,
            'https://docs-v0-2.capsule-22k.pages.dev/',
        ]);
    });
});
