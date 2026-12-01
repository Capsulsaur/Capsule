// Remark plugin: links the first mention of each standard or term on a page to
// the document that defines it (src/lib/terms.mjs). Only the first, and drawn
// as a dotted underline in the text's own colour, so a term used forty times
// on a page marks the page once. Headings, links and code are never touched.
import { TERMS } from './terms.mjs';

const BLOCKED = new Set(['heading', 'link', 'linkReference', 'definition']);

export const TERM_CLASS = 'term';

const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @param {import('./terms.mjs').Term[]} terms */
export function matcher(terms) {
    const byName = new Map(
        terms.flatMap((term) => term.names.map((name) => [name, term])),
    );
    const names = [...byName.keys()].sort((a, b) => b.length - a.length);
    return {
        byName,
        pattern: new RegExp(
            `(?<![\\w./@-])(?:${names.map(escapeRegExp).join('|')})(?![\\w/@'’-]|\\.\\w)`,
            'g',
        ),
    };
}

/** @param {any} tree @param {import('./terms.mjs').Term[]} [terms] */
export function linkTerms(tree, terms = TERMS) {
    const { byName, pattern } = matcher(terms);
    const linked = new Set();
    const split = (value) => {
        const out = [];
        let rest = 0;
        for (const match of value.matchAll(pattern)) {
            const term = byName.get(match[0]);
            if (linked.has(term)) continue;
            linked.add(term);
            if (match.index > rest)
                out.push({
                    type: 'text',
                    value: value.slice(rest, match.index),
                });
            out.push({
                type: 'link',
                url: term.url,
                data: { hProperties: { className: [TERM_CLASS] } },
                children: [{ type: 'text', value: match[0] }],
            });
            rest = match.index + match[0].length;
        }
        if (rest < value.length)
            out.push({ type: 'text', value: value.slice(rest) });
        return out;
    };
    const walk = (node, blocked) => {
        if (!Array.isArray(node.children)) return;
        const inside = blocked || BLOCKED.has(node.type);
        node.children = node.children.flatMap((child) => {
            if (!inside && child.type === 'text') return split(child.value);
            walk(child, inside);
            return [child];
        });
    };
    walk(tree, false);
    return tree;
}

export default function remarkTerms() {
    return (tree) => {
        linkTerms(tree);
    };
}
