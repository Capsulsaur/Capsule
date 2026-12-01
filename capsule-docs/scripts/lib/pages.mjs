/** Every authored design and development page's source, by slug. */

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const CONTENT = 'capsule-docs/src/content/docs';

/** @param {string} root @returns {Map<string, string>} */
export function pageSources(root) {
    return new Map(
        ['design', 'development'].flatMap((section) => {
            const dir = resolve(root, CONTENT, section);
            return readdirSync(dir, { recursive: true })
                .map((path) => String(path).replaceAll('\\', '/'))
                .filter((path) => /\.mdx?$/.test(path))
                .sort()
                .map((path) => [
                    `${section}/${path}`
                        .replace(/\.\w+$/, '')
                        .replace(/\/index$/, ''),
                    readFileSync(resolve(dir, path), 'utf8'),
                ]);
        }),
    );
}
