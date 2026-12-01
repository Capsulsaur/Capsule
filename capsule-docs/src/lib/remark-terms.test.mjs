import { fromMarkdown } from 'mdast-util-from-markdown';
import { expect, test } from 'vitest';
import { linkTerms, matcher } from './remark-terms.mjs';
import { TERMS } from './terms.mjs';

/** Every link's text, the page's own included. */
const links = (markdown) => {
    const found = [];
    const walk = (node) => {
        if (node.type === 'link') found.push(node.children[0].value);
        node.children?.forEach(walk);
    };
    walk(linkTerms(fromMarkdown(markdown)));
    return found;
};

test('links the first mention of a term only', () => {
    expect(links('CBOR here. CBOR there.\n\nCBOR again.')).toEqual(['CBOR']);
});

test('two spellings of one standard are one term', () => {
    expect(links('RFC 9420 defines MLS.')).toEqual(['RFC 9420']);
});

test('leaves headings, links, code and parts of words alone', () => {
    expect(links('# CBOR\n\n[CBOR](/x/) `CBOR` CBOR-like x/CBOR')).toEqual([
        'CBOR',
    ]);
});

test('every name belongs to one term', () => {
    const names = TERMS.flatMap((term) => term.names);
    expect(new Set(names).size).toBe(names.length);
    expect(matcher(TERMS).byName.size).toBe(names.length);
});
