import { describe, expect, it } from 'vitest';
import { fill, versionBanner } from './version-banner.mjs';

const released = { versions: ['0.10', '0.9'] };

describe('versionBanner', () => {
    it('is silent before a release and on the newest one', () => {
        expect(versionBanner({ versions: [] }, '', '/x/', '/')).toBeNull();
        expect(
            versionBanner(undefined, '0.1', '/v/0.1/', '/v/0.1/'),
        ).toBeNull();
        expect(
            versionBanner(released, '0.10', '/v/0.10/x/', '/v/0.10/'),
        ).toBeNull();
        // Deployed a moment before the list names it.
        expect(
            versionBanner(released, '0.11', '/v/0.11/', '/v/0.11/'),
        ).toBeNull();
    });

    it('points an older release at the same page in the newest', () => {
        expect(
            versionBanner(released, '0.9', '/v/0.9/ja/x/', '/v/0.9/'),
        ).toEqual({
            kind: 'old',
            newest: '0.10',
            href: '/v/0.10/ja/x/',
            home: '/v/0.10/ja/',
        });
    });

    it('says when the docs are unreleased', () => {
        expect(
            versionBanner(released, '', '/v/dev/x/', '/v/dev/'),
        ).toMatchObject({ kind: 'unreleased', href: '/v/0.10/x/' });
    });
});

describe('fill', () => {
    it('fills placeholders and leaves unknown ones', () => {
        expect(fill('v{a} {b}', { a: '1' })).toBe('v1 {b}');
    });
});
