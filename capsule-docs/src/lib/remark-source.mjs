// Remark plugin: `::source{file="capsule-core/src/…rs" symbol="Name"}` shows
// the item as it is in the code, folded, with a link to the file. The page
// holds no copy, so there is nothing to drift. A missing item fails the build
// here and in check-docs-truth (scripts/check-page-sources.mjs).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { visit } from 'unist-util-visit';
import { rustItem } from '../../scripts/lib/rust-items.mjs';

const BLOB = 'https://github.com/Capsulsaurus/Capsule/blob/master';
const el = (hName, children, hProperties = {}) => ({
    type: 'paragraph',
    data: { hName, hProperties },
    children,
});

/** @param {{ root: string }} options */
export default function remarkSource({ root }) {
    return (tree, file) => {
        visit(tree, 'leafDirective', (node, index, parent) => {
            if (node.name !== 'source') return;
            const { file: path, symbol } = node.attributes ?? {};
            const item =
                path &&
                symbol &&
                rustItem(readFileSync(join(root, path), 'utf8'), symbol);
            if (!item)
                throw new Error(
                    `${file.path}: ::source names ${symbol} in ${path}, which is not there`,
                );
            parent.children[index] = el(
                'details',
                [
                    el('summary', [
                        { type: 'inlineCode', value: symbol },
                        { type: 'text', value: ' in ' },
                        {
                            type: 'link',
                            url: `${BLOB}/${path}#L${item.line}`,
                            children: [{ type: 'inlineCode', value: path }],
                        },
                    ]),
                    { type: 'code', lang: 'rust', value: item.text },
                ],
                { className: ['source-embed'] },
            );
        });
    };
}
