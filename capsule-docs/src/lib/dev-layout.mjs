/**
 * Astro integration: the files a deployment needs at its root when master's
 * docs are built under `/v/dev/` (`versionFromBranch`). The site itself is in
 * `<dist>/v/dev/`; the host reads `_headers` and `_routes.json`, crawlers read
 * `robots.txt`, and every other path without a file gets `404.html`, all from
 * `<dist>/`.
 */
import { copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEV_BASE } from './docs-version.mjs';

/** Files that act only from the root, so they are moved there. */
export const MOVED = ['_headers', '_routes.json', 'robots.txt'];
/** Files needed in both places. */
export const COPIED = ['404.html', 'favicon.svg'];

/**
 * Where a build at `base` is written.
 *
 * @param {string} base
 * @returns {string}
 */
export function outDirFor(base) {
    return base === DEV_BASE ? './dist/v/dev' : './dist';
}

/**
 * @param {string} site The built site's directory, `<dist>/v/dev/`.
 * @param {string} root `<dist>/`.
 */
export function placeRootFiles(site, root) {
    for (const name of [...MOVED, ...COPIED]) {
        copyFileSync(join(site, name), join(root, name));
    }
    for (const name of MOVED) rmSync(join(site, name));
}

/**
 * @param {{ base: string }} options
 * @returns {import('astro').AstroIntegration}
 */
export default function devLayout({ base }) {
    return {
        name: 'capsule-dev-layout',
        hooks: {
            'astro:build:done': ({ dir }) => {
                if (base !== DEV_BASE) return;
                const site = fileURLToPath(dir);
                placeRootFiles(site, join(site, '..', '..'));
            },
        },
    };
}
