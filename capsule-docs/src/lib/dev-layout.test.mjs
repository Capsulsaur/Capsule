import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COPIED, MOVED, outDirFor, placeRootFiles } from './dev-layout.mjs';

let root;
beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'capsule-dev-layout-'));
});
afterEach(() => rmSync(root, { recursive: true }));

describe('dev layout', () => {
    it('builds only master after a release away from the root', () => {
        expect(outDirFor('/v/dev/')).toBe('./dist/v/dev');
        expect(outDirFor('/')).toBe('./dist');
        // Proxied with its prefix removed, so its files are at the root.
        expect(outDirFor('/v/0.1/')).toBe('./dist');
    });

    it('puts what acts from the root there', () => {
        const site = join(root, 'v', 'dev');
        mkdirSync(site, { recursive: true });
        for (const name of [...MOVED, ...COPIED]) {
            writeFileSync(join(site, name), name);
        }
        placeRootFiles(site, root);
        for (const name of MOVED) {
            expect(existsSync(join(root, name))).toBe(true);
            expect(existsSync(join(site, name))).toBe(false);
        }
        for (const name of COPIED) {
            expect(existsSync(join(root, name))).toBe(true);
            expect(existsSync(join(site, name))).toBe(true);
        }
    });

    it('fails the build when a root file is gone', () => {
        mkdirSync(join(root, 'v', 'dev'), { recursive: true });
        expect(() => placeRootFiles(join(root, 'v', 'dev'), root)).toThrow();
    });
});
