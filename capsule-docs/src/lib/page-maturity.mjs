// How settled a docs page is, from its frontmatter `maturity`. A page without
// one is stable: it states the contract and is open to audit. Independent of
// whether the code exists.

import { normalize, splitFrontmatter } from './page-audit.mjs';

/** @typedef {'draft' | 'tentative'} Maturity */

/** @type {readonly [Maturity, ...Maturity[]]} */
export const MATURITIES = Object.freeze(['draft', 'tentative']);

/** @type {Record<Maturity, string>} */
const NOTICES = {
    draft: 'Draft: work in progress, not a contract. Do not build on it or audit it.',
    tentative:
        'Tentative: a proposed contract waiting for the owner’s decision. It may change and is not open to audit.',
};

/** @param {string | undefined} maturity */
export function maturityNotice(maturity) {
    return NOTICES[/** @type {Maturity} */ (maturity)];
}

/**
 * The maturity in a raw page's frontmatter, or undefined for a stable page.
 * Only the plain spelling is accepted: anything YAML might read differently
 * throws, so a draft can never be taken for a stable page.
 *
 * @param {string} source
 * @returns {Maturity | undefined}
 */
export function parseMaturity(source) {
    const lines = splitFrontmatter(normalize(source))?.lines ?? [];
    const line = lines.find((text) => /^["']?maturity["']?\s*:/.test(text));
    if (line === undefined) return undefined;
    const value = /^maturity: (\w+)$/.exec(line.trimEnd())?.[1];
    if (!MATURITIES.includes(/** @type {Maturity} */ (value)))
        throw new Error(
            `write maturity as "maturity: ${MATURITIES.join('" or "maturity: ')}", not "${line}"`,
        );
    return /** @type {Maturity} */ (value);
}
