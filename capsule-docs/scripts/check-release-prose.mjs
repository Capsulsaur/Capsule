/**
 * Release-prose check.
 *
 * A page that says nothing has been released yet marks that paragraph
 * `pre-release-only`. Once versions.json records a release, which the release
 * pull request does, no marker may be left in any language: the release
 * freezes the docs, and would freeze the claim with them.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { walkFiles } from './lib/walk.mjs';

const SITE_CONTENT = 'capsule-docs/src/content/docs/';
const MARKER = /(?:<!--|\{\/\*)\s*pre-release-only\s*(?:-->|\*\/\})/;

/**
 * The 1-based lines of `source` that carry the marker.
 *
 * @param {string} source
 * @returns {number[]}
 */
export function markedLines(source) {
    return source
        .split('\n')
        .flatMap((line, i) => (MARKER.test(line) ? [i + 1] : []));
}

/**
 * @param {{ path: string, source: string }[]} pages
 * @param {{ versions: string[] }} recorded The parsed versions.json.
 */
export function releaseProse(pages, recorded) {
    const marked = pages.flatMap(({ path, source }) =>
        markedLines(source).map((line) => ({ path, line })),
    );
    return {
        marked: marked.length,
        findings: recorded.versions.length > 0 ? marked : [],
    };
}

/** @param {string} root */
function run(root) {
    const pages = walkFiles(root, (path) => /\.mdx?$/.test(path))
        .filter((path) => path.startsWith(SITE_CONTENT))
        .map((path) => ({
            path,
            source: readFileSync(join(root, path), 'utf8'),
        }));
    return releaseProse(
        pages,
        JSON.parse(
            readFileSync(
                join(root, 'capsule-docs/public/versions.json'),
                'utf8',
            ),
        ),
    );
}

/** @param {ReturnType<typeof releaseProse>} result */
function report({ marked, findings }) {
    if (findings.length === 0) {
        return `release-prose: ok, ${marked} pre-release paragraph(s) marked.`;
    }
    return [
        `release-prose: ${findings.length} paragraph(s) still say nothing is released:`,
        ...findings.map(({ path, line }) => `  ${path}:${line}`),
        '  Rewrite each for the release, in every language, and delete its marker.',
    ].join('\n');
}

export const releaseProseCheck = { name: 'release-prose', run, report };
