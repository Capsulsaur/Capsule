// How settled a docs page is, from its frontmatter `maturity`. A page without
// one is stable: it states the contract and is open to audit. Independent of
// whether the code exists.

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
 *
 * @param {string} source
 * @returns {Maturity | undefined}
 */
export function parseMaturity(source) {
    const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '';
    const value = /^maturity:\s*['"]?([a-z]+)/m.exec(block)?.[1];
    if (value === undefined) return undefined;
    if (!MATURITIES.includes(/** @type {Maturity} */ (value)))
        throw new Error(`unknown maturity "${value}"`);
    return /** @type {Maturity} */ (value);
}
