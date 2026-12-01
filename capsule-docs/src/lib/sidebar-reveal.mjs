// Keeps the sidebar groups around the current page open. Starlight renders
// them open, then restores each group's last manual toggle from session
// storage, so a group the reader once closed stayed closed on its own pages.
// The walk is a pure function of the link it is given, tested here;
// `installScript` is the same logic as a classic inline script, placed between
// Starlight's group and scroll restores (Sidebar.astro). The stored
// toggles are left as they are: a group closes again on a page outside it.

/** The current page's link in the sidebar tree, not the menu below it. */
export const CURRENT_LINK = 'sl-sidebar-state-persist a[aria-current="page"]';

/**
 * Open every group (`<details>`) that encloses `link`.
 *
 * @param {Element | null | undefined} link
 */
export function openAncestors(link) {
    // installScript ships this function's source, which must not refer to
    // anything outside it.
    let details = link?.parentElement?.closest('details');
    while (details) {
        details.open = true;
        details = details.parentElement?.closest('details');
    }
}

/**
 * Inline script, placed after the sidebar's tree: opens the groups around
 * the current page. A no-op on a page that is not in the sidebar.
 *
 * @returns {string}
 */
export function installScript() {
    return `(() => {
const openAncestors = ${openAncestors.toString()};
openAncestors(document.querySelector(${JSON.stringify(CURRENT_LINK)}));
})();`;
}
