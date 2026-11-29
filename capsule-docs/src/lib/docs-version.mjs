// Which docs version a build is, how its URLs are laid out, and where each
// request to the docs domain goes. Shared by astro.config.mjs (the build's
// base path), the components that write site-absolute links, the version
// switcher and banner, and the Pages Functions (src/lib/docs-router.mjs). Runs
// under plain Node too (scripts/add-release.mjs), so it imports no package.
//
// The layout (design/developer-docs.md, Hosting and Versions):
//   /            the newest release; master itself until there is one
//   /v/X.Y/      release X.Y, its own deployment built from branch docs/vX.Y
//   /v/X.Y.Z/    redirects to /v/X.Y/
//   /v/latest/   redirects to the newest release
//   /v/dev/      master ("Unreleased"), once there is a release
//   /rustdoc/    the workspace rustdoc, served from GitHub Pages
//   /versions.json  the released versions that are deployed, read at runtime
import { LOCALE_KEYS, splitLocale } from './locales.mjs';

/**
 * The `pages.dev` subdomain of the Cloudflare Pages project the docs deploy
 * to (project `capsule`; Cloudflare suffixed the subdomain because the plain
 * name was taken). A branch deployment is `<branch>.<this>.pages.dev`.
 */
export const PAGES_PROJECT = 'capsule-22k';

/** Where GitHub Pages serves the workspace rustdoc. */
export const RUSTDOC_ORIGIN = 'https://capsulsaurus.github.io/Capsule/';

/** Root paths every version shares, served by production, never prefixed. */
const SHARED_ROOTS = ['/rustdoc/', '/v/', '/versions.json'];

/** Where master is served once a release exists. */
export const DEV_BASE = '/v/dev/';

/** The docs domain: the only host the version routing acts on. */
export const DOCS_HOST = 'capsule.justinchung.net';

/**
 * The docs version a branch builds: `docs/vX.Y` is release X.Y, served under
 * `/v/X.Y/`; `master` is the unreleased docs, under `/v/dev/` once a release
 * is recorded. Anything else (a preview, CI, a local build), and master before
 * the first release, builds at `/`.
 *
 * @param {string | undefined} branch
 * @param {readonly string[]} [recorded] The versions in public/versions.json.
 * @returns {{ version: string | null, base: string }}
 */
export function versionFromBranch(branch, recorded = []) {
    const match = /^docs\/v(\d+\.\d+)$/.exec(branch ?? '');
    if (match) return { version: match[1], base: `/v/${match[1]}/` };
    return {
        version: null,
        base: branch === 'master' && recorded.length > 0 ? DEV_BASE : '/',
    };
}

/**
 * The branch a release version is built from.
 *
 * @param {string} version `X.Y`
 * @returns {string}
 */
export function branchForVersion(version) {
    return `docs/v${version}`;
}

/**
 * The `pages.dev` host of a branch deployment, as Cloudflare names its
 * alias: lowercased, every run of other characters a hyphen.
 *
 * @param {string} branch
 * @param {string} [project]
 * @returns {string}
 */
export function aliasHost(branch, project = PAGES_PROJECT) {
    const alias = branch
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
    return `${alias}.${project}.pages.dev`;
}

/**
 * A site-absolute link as this build must write it: under the build's base,
 * unless it is external, protocol-relative, in-page, relative, already under
 * the base, or one of the roots every version shares.
 *
 * @param {string} href
 * @param {string} base `/` or `/v/X.Y/`
 * @returns {string}
 */
export function withBase(href, base) {
    if (base === '/' || !href.startsWith('/') || href.startsWith('//')) {
        return href;
    }
    if (href.startsWith(base)) return href;
    if (SHARED_ROOTS.some((root) => href === root || href.startsWith(root))) {
        return href;
    }
    if (isBlogPath(href)) return href;
    return `${base.slice(0, -1)}${href}`;
}

/**
 * Whether a site path is in the blog, which is not versioned: every version
 * links master's copy.
 *
 * @param {string} path
 * @returns {boolean}
 */
export function isBlogPath(path) {
    return /^\/blog(?=$|[/?#])/.test(splitLocale(path).path);
}

/**
 * The build's base, as `/` or `/x/y/`, from Astro's `import.meta.env.BASE_URL`.
 *
 * @param {string} baseUrl
 * @returns {string}
 */
export function normalizeBase(baseUrl) {
    return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

/**
 * `pathname` without the build's base, as the site's own routes spell it.
 *
 * @param {string} pathname
 * @param {string} base
 * @returns {string}
 */
export function stripBase(pathname, base) {
    return base !== '/' && pathname.startsWith(base)
        ? `/${pathname.slice(base.length)}`
        : pathname;
}

/**
 * The same page in another version: the path under `fromBase`, moved under
 * `toBase`. The switcher falls back to `switchHome` when the page does not
 * exist there.
 *
 * @param {string} pathname
 * @param {string} fromBase
 * @param {string} toBase
 * @returns {string}
 */
export function switchTarget(pathname, fromBase, toBase) {
    return withBase(stripBase(pathname, fromBase), toBase);
}

/**
 * The home of the version at `toBase`, in the locale being read.
 *
 * @param {string} pathname
 * @param {string} fromBase
 * @param {string} toBase
 * @returns {string}
 */
export function switchHome(pathname, fromBase, toBase) {
    const { locale } = splitLocale(stripBase(pathname, fromBase));
    return locale !== undefined && LOCALE_KEYS.includes(locale)
        ? `${toBase}${locale}/`
        : toBase;
}

/**
 * What the docs domain does with a request.
 *
 * - `pass`: the site's own static files. `noindex` on master's docs once a
 *   release exists, so search engines list the released ones.
 * - `redirect`: temporary, always, since the target moves with each release.
 * - `proxy`: to another deployment. `indexable` only on the newest release.
 * - `newest`: to this page in release `version`, or in master's docs when
 *   that release does not have it.
 * - `versions`: the list of deployed releases.
 * - `missing`: the site's own 404.
 *
 * @typedef {{ kind: 'pass', noindex?: boolean }
 *   | { kind: 'redirect', location: string }
 *   | { kind: 'proxy', target: string, indexable: boolean }
 *   | { kind: 'newest', version: string, path: string }
 *   | { kind: 'versions' }
 *   | { kind: 'missing' }} Route
 */

/** Files the root serves itself whatever is released. */
const ROOT_FILES = new Set(['/robots.txt', '/favicon.svg', '/404.html']);

/**
 * Where a request to the docs domain goes.
 *
 * `recorded` is versions.json as built, which decides where master's own files
 * are (`versionFromBranch`); `live` is the part of it that is deployed. A
 * release is recorded before it is deployed, and until it is, its URLs show
 * master's docs.
 *
 * @param {string} pathname
 * @param {{ recorded: readonly string[], live: readonly string[], project?: string }} versions Newest first.
 * @returns {Route}
 */
export function resolveRoute(pathname, { recorded, live, project }) {
    const released = recorded.length > 0;
    /** @param {string} rest @returns {Route} */
    const toMaster = (rest) => ({
        kind: 'redirect',
        location: released ? `${DEV_BASE}${rest.slice(1)}` : rest,
    });

    if (pathname === '/versions.json') return { kind: 'versions' };
    const slashed = slashRedirect(pathname);
    if (/^\/rustdoc(\/|$)/.test(pathname)) {
        return slashed
            ? { kind: 'redirect', location: slashed }
            : {
                  kind: 'proxy',
                  target: /** @type {string} */ (proxyTarget(pathname)),
                  indexable: true,
              };
    }

    const under = /^\/v(?:\/([^/]*)(\/.*)?)?$/.exec(pathname);
    if (under) {
        const name = under[1] ?? '';
        // One leading slash exactly: `//host` would redirect off the site.
        const rest = `/${(under[2] ?? '/').replace(/^[/\\]+/, '')}`;
        if (name === 'dev') {
            if (!released) return toMaster(rest);
            return under[2] === undefined
                ? { kind: 'redirect', location: DEV_BASE }
                : { kind: 'pass', noindex: true };
        }
        if (name === 'latest') {
            return live.length > 0
                ? { kind: 'redirect', location: `/v/${live[0]}${rest}` }
                : toMaster(rest);
        }
        const match = /^(\d+\.\d+)(\.\d+(?:[-+][\w.+-]+)?)?$/.exec(name);
        if (!match) return released ? { kind: 'missing' } : toMaster(rest);
        const [, minor, patch] = match;
        if (live.includes(minor)) {
            if (patch !== undefined) {
                return { kind: 'redirect', location: `/v/${minor}${rest}` };
            }
            if (slashed) return { kind: 'redirect', location: slashed };
            return {
                kind: 'proxy',
                target: /** @type {string} */ (proxyTarget(pathname, project)),
                indexable: minor === live[0],
            };
        }
        // Not deployed yet, or newer than any release: what is in master.
        const known = recorded.includes(minor);
        const newer = !released || compareVersions(minor, recorded[0]) > 0;
        return known || newer ? toMaster(rest) : { kind: 'missing' };
    }

    if (!released || ROOT_FILES.has(pathname)) return { kind: 'pass' };
    const path = `/${pathname.replace(/^[/\\]+/, '')}`;
    if (isBlogPath(path) || live.length === 0) return toMaster(path);
    return { kind: 'newest', version: live[0], path };
}

/**
 * Orders `X.Y` versions, oldest first.
 *
 * @param {string} a
 * @param {string} b
 */
export function compareVersions(a, b) {
    const [am, an] = a.split('.').map(Number);
    const [bm, bn] = b.split('.').map(Number);
    return am - bm || an - bn;
}

/**
 * Where a request to production is proxied: an old version to its branch
 * deployment, rustdoc to GitHub Pages. `null` for anything else.
 *
 * @param {string} pathname
 * @param {string} [project]
 * @returns {string | null}
 */
export function proxyTarget(pathname, project = PAGES_PROJECT) {
    const version = /^\/v\/(\d+\.\d+)(\/.*)?$/.exec(pathname);
    if (version) {
        const host = aliasHost(branchForVersion(version[1]), project);
        return `https://${host}${version[2] ?? '/'}`;
    }
    const rustdoc = /^\/rustdoc(\/.*)?$/.exec(pathname);
    if (rustdoc) {
        return `${RUSTDOC_ORIGIN}${(rustdoc[1] ?? '/').slice(1)}`;
    }
    return null;
}

/**
 * The slashed path for a proxied root requested without its slash (`/rustdoc`,
 * `/v/X.Y`), or `null`. Served without the slash, the page's relative links
 * would resolve against `/`.
 *
 * @param {string} pathname
 * @returns {string | null}
 */
export function slashRedirect(pathname) {
    return /^\/(rustdoc|v\/\d+\.\d+)$/.test(pathname) ? `${pathname}/` : null;
}

/**
 * A redirect from the proxied origin, rewritten back onto the docs domain, so
 * a reader is never sent off it. `null` when it points elsewhere.
 *
 * @param {string} location The upstream `Location` header, absolute.
 * @param {string} pathname The path the reader asked for.
 * @param {string} [project]
 * @returns {string | null}
 */
export function proxiedLocation(location, pathname, project = PAGES_PROJECT) {
    if (location.startsWith(RUSTDOC_ORIGIN)) {
        return `/rustdoc/${location.slice(RUSTDOC_ORIGIN.length)}`;
    }
    const version = /^\/v\/(\d+\.\d+)/.exec(pathname);
    if (version) {
        const origin = `https://${aliasHost(branchForVersion(version[1]), project)}/`;
        if (location.startsWith(origin)) {
            return `/v/${version[1]}/${location.slice(origin.length)}`;
        }
    }
    return null;
}

/**
 * The released versions in `/versions.json`, newest first, validated.
 *
 * @param {unknown} json
 * @returns {string[]}
 */
export function releasedVersions(json) {
    const versions = /** @type {any} */ (json)?.versions;
    if (!Array.isArray(versions)) return [];
    return versions
        .filter((v) => typeof v === 'string' && /^\d+\.\d+$/.test(v))
        .sort((a, b) => compareVersions(b, a));
}

/**
 * `json` with release `X.Y.Z`'s minor version added once. A pre-release
 * (`X.Y.Z-rc.1`) freezes no docs, so it adds nothing.
 *
 * @param {unknown} json
 * @param {string} release
 * @returns {{ versions: string[] }}
 */
export function addRelease(json, release) {
    const match = /^(\d+)\.(\d+)\.\d+(-[\w.-]+)?$/.exec(release);
    if (!match) throw new Error(`not a release version: ${release}`);
    const minor = `${match[1]}.${match[2]}`;
    const versions = releasedVersions(json);
    if (match[3] !== undefined) return { versions };
    return {
        versions: releasedVersions({
            versions: versions.includes(minor)
                ? versions
                : [...versions, minor],
        }),
    };
}
