// What the version banner says: nothing on the newest release, or before there
// is one; otherwise which version this is and where the newest release is.
// Decided in the browser from /versions.json, so a release frozen long ago
// still learns of the ones after it. Pure functions.
import {
    compareVersions,
    releasedVersions,
    switchHome,
    switchTarget,
} from './docs-version.mjs';

/** The English labels the switcher and the banner use (src/lib/nav-labels.mjs). */
export const VERSION_LABELS = Object.freeze([
    'Unreleased',
    'latest',
    'You are reading the docs for v{current}.',
    'These docs describe unreleased changes.',
    'Read v{newest}, the newest release',
]);

/**
 * @param {unknown} json The parsed `/versions.json`.
 * @param {string} current `X.Y`, or `''` for master's docs.
 * @param {string} pathname The page being read.
 * @param {string} fromBase This build's base.
 * @returns {{ kind: 'old' | 'unreleased', newest: string, href: string, home: string } | null}
 *   `href` is this page in the newest release, `home` where to go if it has none.
 */
export function versionBanner(json, current, pathname, fromBase) {
    const [newest] = releasedVersions(json);
    if (newest === undefined) return null;
    if (current !== '' && compareVersions(current, newest) >= 0) return null;
    const base = `/v/${newest}/`;
    return {
        kind: current === '' ? 'unreleased' : 'old',
        newest,
        href: switchTarget(pathname, fromBase, base),
        home: switchHome(pathname, fromBase, base),
    };
}

/**
 * `text` with its `{name}` placeholders filled.
 *
 * @param {string} text
 * @param {Record<string, string>} values
 */
export function fill(text, values) {
    return text.replace(/\{(\w+)\}/g, (hole, name) => values[name] ?? hole);
}
