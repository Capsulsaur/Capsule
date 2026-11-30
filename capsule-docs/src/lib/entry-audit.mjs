// The computed audit of a docs collection entry, for the site: the sidebar
// (src/route-data.ts) and the page title (src/components/PageTitle.astro) both
// call this, so the two can never disagree. The digest covers the raw file,
// so the file is read from disk rather than reconstructed from parsed data.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pageAudit } from './page-audit.mjs';
import { pageBasis } from './page-basis.mjs';

/** The repository audit commits link into. */
export const REPOSITORY_URL = 'https://github.com/Capsulsaurus/Capsule';

/**
 * @param {{ id: string, filePath?: string, data: { audit?: unknown } }} entry
 * @param {(path: string) => string} [read] Reads a file; injected by tests.
 * @returns {import('./page-audit.mjs').PageAudit | undefined} Undefined for a
 *   page with no audit field: a generated page, or a plugin route with no file.
 */
export function entryAudit(entry, read = (path) => readFileSync(path, 'utf8')) {
    if (entry.data.audit === undefined || !entry.filePath) return undefined;
    const path = resolve(entry.filePath);
    // `/x/src/content/docs/` from `/x/src/content/docs/design/sync.md`.
    const docs = /^.*[\\/]src[\\/]content[\\/]docs[\\/]/.exec(path)?.[0] ?? '';
    const readPage = (/** @type {string} */ slug) =>
        read(
            existsSync(`${docs}${slug}.md`)
                ? `${docs}${slug}.md`
                : `${docs}${slug}/index.md`,
        );
    return pageAudit(read(path), entry.id, () => pageBasis(entry.id, readPage));
}

/**
 * What a page shows beside its title and in the sidebar: its maturity while it
 * is not settled, otherwise its computed audit status.
 *
 * @param {{ id: string, filePath?: string, data: { audit?: unknown, maturity?: string } }} entry
 * @param {(path: string) => string} [read]
 * @returns {string | undefined}
 */
export function entryStatus(entry, read) {
    return entry.data.maturity ?? entryAudit(entry, read)?.status;
}

/** @param {string} commit */
export function commitUrl(commit) {
    return `${REPOSITORY_URL}/commit/${commit}`;
}
