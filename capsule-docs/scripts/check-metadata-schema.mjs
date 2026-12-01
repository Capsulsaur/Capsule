/**
 * Metadata-schema check: the committed schema artifact describes the code in this tree, and the
 * page's blocks are its rendering (`lib/metadata-schema.mjs`).
 */

import { schemaFindings } from './lib/metadata-schema.mjs';

export const metadataSchemaCheck = {
    /** @param {string} root */
    run: (root) => ({ findings: schemaFindings(root) }),
    /** @param {{ findings: string[] }} result */
    report: ({ findings }) =>
        [
            `metadata-schema: ${findings.length} finding(s)`,
            ...findings.map((finding) => `  ${finding}`),
        ].join('\n'),
};
