// Serves the docs domain: carries out the route `resolveRoute` decides for
// each request. Every Pages Function under functions/ is this one handler.
//
// It acts only on the docs domain. A release's branch deployment is built from
// a tree that holds these Functions too, and production proxies to it with the
// `/v/X.Y` prefix removed: routing there would redirect the proxied page back
// into the proxy, forever.
//
// No import attribute on the JSON: Cloudflare Pages bundles the Functions with
// its own wrangler 3, whose parser rejects `with { type: 'json' }`.
import recordedJson from '../../public/versions.json';
import { splitLocale, TRANSLATIONS_PUBLISHED } from './locales.mjs';
import {
    aliasHost,
    branchForVersion,
    DEV_BASE,
    DOCS_HOST,
    proxiedLocation,
    releasedVersions,
    resolveRoute,
} from './docs-version.mjs';

// Only what a static origin needs for content negotiation and caching: the
// docs domain's cookies and credentials never leave it.
const FORWARDED = [
    'accept',
    'accept-encoding',
    'accept-language',
    'if-modified-since',
    'if-none-match',
    'range',
];

/** How long a "this is deployed" answer, the list and a redirect are kept. */
const MAX_AGE = 'public, max-age=300';

/**
 * What the handler needs from outside, injected by tests.
 *
 * @typedef {object} Deps
 * @property {typeof fetch} fetch
 * @property {Pick<Cache, 'match' | 'put'> | null} cache
 * @property {unknown} recorded The parsed versions.json.
 * @property {(line: string) => void} log
 */

/**
 * @typedef {{ request: Request, env: Record<string, string | undefined>, next: () => Promise<Response> }} Context
 */

/**
 * Whether an origin answers for `url`. A redirect counts: static hosts answer
 * a page without its slash with one. An unreachable origin does not.
 *
 * @param {string} url
 * @param {Deps} deps
 */
async function answers(url, deps) {
    try {
        const response = await deps.fetch(url, {
            method: 'HEAD',
            redirect: 'manual',
        });
        return response.status >= 200 && response.status < 400;
    } catch {
        return false;
    }
}

/**
 * The recorded versions whose deployment answers. Only a success is cached,
 * so a release shows as soon as it is deployed and a failed probe is retried.
 *
 * @param {string[]} recorded
 * @param {string | undefined} project
 * @param {Deps} deps
 * @returns {Promise<string[]>}
 */
export async function liveVersions(recorded, project, deps) {
    const live = await Promise.all(
        recorded.map(async (version) => {
            const url = `https://${aliasHost(branchForVersion(version), project)}/`;
            const key = `${url}?capsule-live`;
            if (await deps.cache?.match(key)) return true;
            if (!(await answers(url, deps))) return false;
            await deps.cache?.put(
                key,
                new Response('', { headers: { 'cache-control': MAX_AGE } }),
            );
            return true;
        }),
    );
    return recorded.filter((_, i) => live[i]);
}

/**
 * `response` with some headers set, or removed when `null`.
 *
 * @param {Response} response
 * @param {Record<string, string | null>} changes
 * @param {number} [status]
 */
function withHeaders(response, changes, status = response.status) {
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(changes)) {
        if (value === null) headers.delete(name);
        else headers.set(name, value);
    }
    return new Response(response.body, { status, headers });
}

/** @param {string} location */
function redirect(location) {
    return new Response(null, {
        status: 302,
        headers: { location, 'cache-control': MAX_AGE },
    });
}

/**
 * @param {Request} request
 * @param {string} target
 * @param {boolean} indexable
 * @param {string | undefined} project
 * @param {Deps} deps
 */
async function proxy(request, target, indexable, project, deps) {
    const url = new URL(request.url);
    const headers = new Headers();
    for (const name of FORWARDED) {
        const value = request.headers.get(name);
        if (value !== null) headers.set(name, value);
    }
    const upstream = await deps.fetch(`${target}${url.search}`, {
        method: request.method,
        headers,
        redirect: 'manual',
    });
    const location = upstream.headers.get('location');
    const rewritten =
        location === null
            ? null
            : proxiedLocation(
                  new URL(location, target).toString(),
                  url.pathname,
                  project,
              );
    return withHeaders(upstream, {
        // Cloudflare marks every branch deployment `noindex`.
        'x-robots-tag': indexable ? null : 'noindex',
        ...(rewritten === null ? {} : { location: rewritten }),
    });
}

/**
 * @param {Context} context
 * @param {Deps} deps
 * @returns {Promise<Response>}
 */
export async function handle({ request, env, next }, deps) {
    const url = new URL(request.url);
    if (url.hostname !== (env.DOCS_HOST || DOCS_HOST)) return next();

    const { locale, path } = splitLocale(url.pathname);
    if (locale !== undefined && !TRANSLATIONS_PUBLISHED)
        return redirect(`${path}${url.search}`);

    const project = env.PAGES_PROJECT || undefined;
    const recorded = releasedVersions(deps.recorded);
    const live = await liveVersions(recorded, project, deps);
    const route = resolveRoute(url.pathname, { recorded, live, project });
    /** @param {string} [target] */
    const log = (target) =>
        deps.log(
            JSON.stringify({
                event: 'docs.route',
                path: url.pathname,
                kind: route.kind,
                target,
            }),
        );

    if (
        route.kind !== 'pass' &&
        request.method !== 'GET' &&
        request.method !== 'HEAD'
    ) {
        return new Response(null, {
            status: 405,
            headers: { allow: 'GET, HEAD' },
        });
    }

    switch (route.kind) {
        case 'pass': {
            const response = await next();
            return route.noindex
                ? withHeaders(response, { 'x-robots-tag': 'noindex' })
                : response;
        }
        case 'versions':
            return Response.json(
                { versions: live },
                { headers: { 'cache-control': MAX_AGE } },
            );
        case 'redirect':
            log(route.location);
            return redirect(`${route.location}${url.search}`);
        case 'proxy':
            log(route.target);
            return proxy(request, route.target, route.indexable, project, deps);
        case 'newest': {
            const host = aliasHost(branchForVersion(route.version), project);
            const found = await answers(`https://${host}${route.path}`, deps);
            const base = found ? `/v/${route.version}/` : DEV_BASE;
            const location = `${base}${route.path.slice(1)}`;
            log(location);
            return redirect(`${location}${url.search}`);
        }
        case 'missing':
            log();
            // No file is at this path, so the site answers with its own 404
            // page, whose links lead back to the docs.
            return withHeaders(await next(), {}, 404);
    }
}

/**
 * The Pages Function.
 *
 * @param {Context} context
 */
export function onRequest(context) {
    return handle(context, {
        fetch: (input, init) => fetch(input, init),
        cache: globalThis.caches?.default ?? null,
        recorded: recordedJson,
        // biome-ignore lint/suspicious/noConsole: the Functions log is its stdout.
        log: (line) => console.log(line),
    });
}
