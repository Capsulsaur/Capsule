import { describe, expect, it } from 'vitest';
import {
    pinToRelease,
    rebaseHtml,
    rebaseMarkdown,
    sitemapWithoutBlog,
} from './base-links.mjs';

describe('rebaseHtml', () => {
    it('puts every site-absolute link under a release base, once', () => {
        const html = rebaseHtml(
            '<a href="/design/">d</a><img src="/x.png" srcset="/x.png 1x"><a href="https://e.x/">e</a><link href="/v/0.1/_astro/a.css" rel="stylesheet"><a href="/rustdoc/">r</a>',
            '/v/0.1/',
        );
        expect(html).toContain('<a href="/v/0.1/design/">d</a>');
        expect(html).toContain('src="/v/0.1/x.png"');
        expect(html).toContain('srcset="/v/0.1/x.png 1x"');
        expect(html).toContain('href="https://e.x/"');
        expect(html).toContain('href="/v/0.1/_astro/a.css"');
        expect(html).toContain('<a href="/rustdoc/">r</a>');
    });

    it('keeps a redirect page inside the version', () => {
        const html = rebaseHtml(
            '<meta http-equiv="refresh" content="0;url=/design/principles/">',
            '/v/0.1/',
        );
        expect(html).toContain('content="0;url=/v/0.1/design/principles/"');
    });

    it('rebases a link that names the docs domain', () => {
        expect(
            rebaseHtml(
                '<link rel="canonical" href="https://capsule.justinchung.net/design/">',
                '/v/0.1/',
            ),
        ).toContain('href="https://capsule.justinchung.net/v/0.1/design/"');
    });

    it('pins repository links to the release', () => {
        expect(
            rebaseHtml(
                '<a href="https://github.com/Capsulsaurus/Capsule/blob/master/a.rs">a</a>',
                '/v/0.1/',
                '0.1.2',
            ),
        ).toContain('/blob/v0.1.2/a.rs');
    });

    it('returns a build at the root untouched', () => {
        const html = '<a href="/design/">d</a>';
        expect(rebaseHtml(html, '/')).toBe(html);
    });
});

describe('pinToRelease', () => {
    const repo = 'https://github.com/Capsulsaurus/Capsule';

    it('moves a file on master to the tag', () => {
        expect(pinToRelease(`${repo}/tree/master/x#L1`, '0.1.2')).toBe(
            `${repo}/tree/v0.1.2/x#L1`,
        );
    });

    it('leaves the roadmap, other links and unreleased builds', () => {
        for (const [href, release] of [
            [`${repo}/blob/master/ROADMAP.md`, '0.1.2'],
            [`${repo}/issues`, '0.1.2'],
            [`${repo}/blob/masterful/x`, '0.1.2'],
            ['https://github.com/other/repo/blob/master/x', '0.1.2'],
            [`${repo}/blob/master/x`, null],
        ]) {
            expect(pinToRelease(href, release)).toBe(href);
        }
    });
});

describe('rebaseMarkdown', () => {
    it('rebases the links of a text bundle', () => {
        expect(
            rebaseMarkdown(
                '[a](/design/) [b](#x) [c](/blog/)',
                '/v/0.1/',
                null,
            ),
        ).toBe('[a](/v/0.1/design/) [b](#x) [c](/blog/)');
    });
});

describe('sitemapWithoutBlog', () => {
    it('drops the blog in every locale and nothing else', () => {
        const url = (path) =>
            `<url><loc>https://capsule.justinchung.net/v/0.1/${path}</loc><x:link href="y"/></url>`;
        expect(
            sitemapWithoutBlog(
                url('') + url('blog/') + url('ja/blog/post/') + url('guides/'),
                '/v/0.1/',
            ),
        ).toBe(url('') + url('guides/'));
    });
});
