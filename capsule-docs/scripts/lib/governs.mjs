/**
 * Which files each design and development page governs, from its frontmatter:
 *
 *     governs:
 *       - capsule-core/src/crypto/encryption/**
 *     governs: none # why
 *
 * The one copy of the page-to-code map: the docs map's modules, the footer of
 * a page and `mise run docs-for` are all read from it. Node built-ins only.
 */

import { matchesGlob } from 'node:path';

const BLOCK = /^---\n([\s\S]*?)\n---/;

/**
 * @param {string} source
 * @returns {{ state: 'absent' } | { state: 'none', why: string } | { state: 'globs', globs: string[] }}
 */
export function parseGoverns(source) {
    const front = BLOCK.exec(source)?.[1].split('\n') ?? [];
    const at = front.findIndex((line) => /^governs:/.test(line));
    if (at === -1) return { state: 'absent' };
    const none = /^governs:\s*none(?:\s+#\s*(.*))?$/.exec(front[at]);
    if (none) return { state: 'none', why: (none[1] ?? '').trim() };
    const globs = [];
    for (const line of front.slice(at + 1)) {
        const item = /^\s+-\s+["']?([^"'\s]+)["']?\s*$/.exec(line);
        if (!item) break;
        globs.push(item[1]);
    }
    return globs.length > 0 ? { state: 'globs', globs } : { state: 'absent' };
}

/** Whether `glob` covers `path`: a file, a directory of it, or a glob. */
export const covers = (glob, path) =>
    path === glob ||
    path.startsWith(`${glob.replace(/\/\*\*$/, '')}/`) ||
    matchesGlob(path, glob);

/**
 * @param {Map<string, string>} pages Source by slug.
 * @param {string[]} tracked Every tracked path.
 * @returns {string[]}
 */
export function governsFindings(pages, tracked) {
    const findings = [];
    for (const [slug, source] of pages) {
        const governs = parseGoverns(source);
        if (governs.state === 'absent') findings.push(`${slug} has no governs`);
        if (governs.state === 'none' && governs.why === '')
            findings.push(`${slug} governs none: say why, "governs: none # …"`);
        if (governs.state !== 'globs') continue;
        for (const glob of governs.globs)
            if (!tracked.some((path) => covers(glob, path)))
                findings.push(
                    `${slug} governs ${glob}, which matches no tracked file`,
                );
    }
    return findings;
}

/**
 * The pages that govern any of `paths`.
 *
 * @param {Map<string, string>} pages
 * @param {string[]} paths
 */
export function pagesGoverning(pages, paths) {
    return [...pages]
        .filter(([, source]) => {
            const governs = parseGoverns(source);
            return (
                governs.state === 'globs' &&
                paths.some((path) =>
                    governs.globs.some((glob) => covers(glob, path)),
                )
            );
        })
        .map(([slug]) => slug);
}
