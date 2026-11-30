/**
 * Astro integration: put a release build's site-absolute links under its base.
 *
 * Astro prefixes its own assets and Starlight its navigation with the build's
 * `base` (`/v/X.Y/` for a release; src/lib/docs-version.mjs), but a link
 * written anywhere else (Markdown, MDX, the hero's raw HTML, a component's
 * hard-coded path) is left as written, and on a release build it would leave
 * the version for the latest docs. So once the build is done, every `href`,
 * `src`, `srcset` and redirect-page refresh target in every HTML page goes
 * through `withBase`, which leaves
 * external, relative, shared-root and already-based links alone. On the
 * build at `/` it does nothing.
 *
 * A release build is also pinned to its release: a link to a repository file on
 * `master` becomes one at the release's tag, and the blog, which is not
 * versioned, is left out.
 */

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rehype } from 'rehype';
import { visit } from 'unist-util-visit';
import { DOCS_HOST, isBlogPath, stripBase, withBase } from './docs-version.mjs';

const ORIGIN = `https://${DOCS_HOST}`;

/**
 * `withBase`, for a link that may name the docs domain: a redirect page's
 * canonical link does.
 *
 * @param {string} href
 * @param {string} base
 */
function rebase(href, base) {
    return href.startsWith(`${ORIGIN}/`)
        ? ORIGIN + withBase(href.slice(ORIGIN.length), base)
        : withBase(href, base);
}

const ON_MASTER =
    /^(https:\/\/github\.com\/Capsulsaurus\/Capsule\/(?:blob|tree)\/)master(\/.*)?$/;

/**
 * A link to a repository file on `master`, at the release's tag instead. The
 * roadmap stays on `master`: a frozen one is only out of date.
 *
 * @param {string} href
 * @param {string | null} release `X.Y.Z`, or null when not a release build.
 * @returns {string}
 */
export function pinToRelease(href, release) {
    const match = ON_MASTER.exec(href);
    if (release === null || !match) return href;
    if (/^\/ROADMAP\.md(?=$|[?#])/.test(match[2] ?? '')) return href;
    return `${match[1]}v${release}${match[2] ?? ''}`;
}

/**
 * A Markdown bundle (`llms*.txt`) with its links under `base`, as `rebaseHtml`.
 *
 * @param {string} text
 * @param {string} base
 * @param {string | null} release
 * @returns {string}
 */
export function rebaseMarkdown(text, base, release) {
    return text.replace(/(\]\()([^)\s]+)/g, (_, open, href) => {
        return `${open}${pinToRelease(rebase(href, base), release)}`;
    });
}

/**
 * `html` with its site-absolute links under `base`.
 *
 * @param {string} html A whole document.
 * @param {string} base
 * @param {string | null} [release]
 * @returns {string}
 */
export function rebaseHtml(html, base, release = null) {
    if (base === '/') return html;
    const processor = rehype().use(() => (tree) => {
        visit(tree, 'element', (node) => {
            const props = node.properties ?? {};
            for (const name of ['href', 'src']) {
                if (typeof props[name] === 'string') {
                    props[name] = pinToRelease(
                        rebase(props[name], base),
                        release,
                    );
                }
            }
            // A redirect page (a retired route) refreshes to its target.
            if (
                node.tagName === 'meta' &&
                String(props.httpEquiv).toLowerCase() === 'refresh' &&
                typeof props.content === 'string'
            ) {
                props.content = props.content.replace(
                    /(url=)(\S+)/i,
                    (_, key, url) => `${key}${withBase(url, base)}`,
                );
            }
            // A srcset is comma-separated candidates, each a URL and a size.
            if (typeof props.srcSet === 'string') {
                props.srcSet = props.srcSet
                    .split(',')
                    .map((candidate) => {
                        const [url, ...size] = candidate.trim().split(/\s+/);
                        return [withBase(url, base), ...size].join(' ');
                    })
                    .join(', ');
            }
        });
    });
    return String(processor.processSync(html));
}

/**
 * A sitemap without the blog's pages.
 *
 * @param {string} xml
 * @param {string} base
 * @returns {string}
 */
export function sitemapWithoutBlog(xml, base) {
    return xml.replace(/<url><loc>([^<]*)<\/loc>.*?<\/url>/gs, (url, loc) =>
        isBlogPath(stripBase(new URL(loc).pathname, base)) ? '' : url,
    );
}

/**
 * Astro integration: takes the blog out of a release build's sitemap. After
 * Starlight, whose sitemap is written by then.
 *
 * @param {{ base: string, release: string | null }} options
 * @returns {import('astro').AstroIntegration}
 */
export function releaseSitemap({ base, release }) {
    return {
        name: 'capsule-release-sitemap',
        hooks: {
            'astro:build:done': ({ dir }) => {
                if (release === null) return;
                const root = fileURLToPath(dir);
                for (const name of readdirSync(root)) {
                    if (!/^sitemap-\d+\.xml$/.test(name)) continue;
                    const file = join(root, name);
                    writeFileSync(
                        file,
                        sitemapWithoutBlog(readFileSync(file, 'utf8'), base),
                    );
                }
            },
        },
    };
}

/**
 * @param {{ base: string, release: string | null }} options
 * @returns {import('astro').AstroIntegration}
 */
export default function baseLinks({ base, release }) {
    return {
        name: 'capsule-base-links',
        hooks: {
            'astro:build:done': ({ dir, pages }) => {
                if (base === '/') return;
                const root = fileURLToPath(dir);
                if (release !== null) {
                    for (const { pathname } of pages) {
                        if (isBlogPath(`/${pathname}`)) {
                            rmSync(join(root, pathname), {
                                recursive: true,
                                force: true,
                            });
                        }
                    }
                }
                const files = readdirSync(root, {
                    recursive: true,
                    encoding: 'utf8',
                });
                for (const path of files) {
                    if (!/(^|\/)(_llms-txt\/.*|llms[^/]*)\.txt$/.test(path)) {
                        continue;
                    }
                    const file = join(root, path);
                    writeFileSync(
                        file,
                        rebaseMarkdown(
                            readFileSync(file, 'utf8'),
                            base,
                            release,
                        ),
                    );
                }
                for (const page of files.filter((p) => p.endsWith('.html'))) {
                    const file = join(root, page);
                    writeFileSync(
                        file,
                        rebaseHtml(readFileSync(file, 'utf8'), base, release),
                    );
                }
            },
        },
    };
}
