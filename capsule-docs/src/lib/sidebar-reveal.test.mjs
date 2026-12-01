import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
    CURRENT_LINK,
    installScript,
    openAncestors,
} from './sidebar-reveal.mjs';

/** A stub element whose closest enclosing <details> is `outer`. */
const inside = (outer) => ({
    closest: (selector) => {
        expect(selector).toBe('details');
        return outer;
    },
});

/** A stub <details>, itself inside `outer` if given. */
const group = (open, outer = null) => ({ open, parentElement: inside(outer) });

/** A stub current-page link inside `inner`, or inside no group. */
const link = (inner = null) => ({ parentElement: inside(inner) });

describe('openAncestors', () => {
    it('opens every enclosing group, at any depth', () => {
        const outer = group(false);
        const middle = group(false, outer);
        const inner = group(false, middle);
        openAncestors(link(inner));
        expect([outer, middle, inner].map(({ open }) => open)).toEqual([
            true,
            true,
            true,
        ]);
    });

    it('opens a closed outer group around an open one', () => {
        const outer = group(false);
        const inner = group(true, outer);
        openAncestors(link(inner));
        expect([outer.open, inner.open]).toEqual([true, true]);
    });

    it('leaves a group that does not enclose the link alone', () => {
        const outer = group(false);
        const inner = group(false, outer);
        const sibling = group(false, outer);
        openAncestors(link(inner));
        expect(sibling.open).toBe(false);
    });

    it('does nothing for a link in no group', () => {
        expect(() => openAncestors(link())).not.toThrow();
    });

    it.each([[null], [undefined]])('does nothing for %j', (missing) => {
        expect(() => openAncestors(missing)).not.toThrow();
    });
});

describe('installScript', () => {
    // Runs the inline script against a stub document.
    function run(current) {
        const queries = [];
        const document = {
            querySelector: (selector) => {
                queries.push(selector);
                return current;
            },
        };
        new Function('document', installScript())(document);
        return queries;
    }

    it('opens the groups around the current page', () => {
        const outer = group(false);
        const inner = group(false, outer);
        run(link(inner));
        expect([outer.open, inner.open]).toEqual([true, true]);
    });

    it('looks only in the sidebar tree, not the menu below it', () => {
        expect(CURRENT_LINK).toBe(
            'sl-sidebar-state-persist a[aria-current="page"]',
        );
        expect(run(null)).toEqual([CURRENT_LINK]);
    });
});

// No browser runs in this suite, so where the script sits is checked in source.
describe('Sidebar.astro', () => {
    const STARLIGHT = '../../node_modules/@astrojs/starlight/dist/components';
    const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
    // A component's markup: what follows its frontmatter, without whitespace
    // between tags.
    const markup = (path) =>
        read(path)
            .split(/^---$/m)
            .slice(2)
            .join('')
            .replace(/>\s+</g, '><')
            .trim();

    const SCRIPT =
        '<script is:inline aria-hidden="true" set:html={installScript()} />';
    const TREE = '<SidebarSublist sublist={sidebar} />';
    const FOOTER = '<div class="md:sl-hidden"><MobileMenuFooter /></div>';

    it("is Starlight's own markup, the script after the tree", () => {
        expect(markup('../components/Sidebar.astro')).toBe(
            `<SidebarPersister>${TREE}${SCRIPT}</SidebarPersister>${FOOTER}`,
        );
        // A change here is one to carry over to our copy.
        expect(markup(`${STARLIGHT}/Sidebar.astro`)).toBe(
            `<SidebarPersister>${TREE}</SidebarPersister>${FOOTER}`,
        );
    });

    it('sits in a slot after the group restore, before the scroll one', () => {
        expect(read(`${STARLIGHT}/SidebarPersister.astro`)).toMatch(
            /customElements\.define[\s\S]*<slot \/>[\s\S]*scrollTop =/,
        );
    });

    it('is the sidebar the site renders', () => {
        expect(read('../../astro.config.mjs')).toMatch(
            /^\s*Sidebar: '\.\/src\/components\/Sidebar\.astro',$/m,
        );
    });
});
