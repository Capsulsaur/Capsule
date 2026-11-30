/**
 * Docs map check: src/lib/docs-map.mjs against the pages, modules and crates in
 * the tree. It is here as well as in the docs tests because the docs job does
 * not run on a change that touches only a crate, and adding a module is one.
 */

import { authoredPages, treeFindings } from './lib/docs-tree.mjs';

export const docsMapCheck = {
    name: 'docs-map',
    run: (root) => ({
        findings: treeFindings(root),
        checked: authoredPages(root).length,
    }),
    report: ({ findings, checked }) =>
        findings.length === 0
            ? `docs-map: ${checked} page(s) checked, the map matches the tree.`
            : [
                  'docs-map: src/lib/docs-map.mjs does not match the tree.',
                  '',
                  ...findings.map((finding) => `  ${finding}`),
                  '',
                  `docs-map failed: ${findings.length} finding(s).`,
              ].join('\n'),
};
