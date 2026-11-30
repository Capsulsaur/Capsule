// The "Suggest a change" link: a docs-suggestion issue naming the page and the
// commit the reader was on. The `page` parameter is the form's field id.

const FORM = 'https://github.com/Capsulsaurus/Capsule/issues/new';

/**
 * @param {string} id The entry's page id, `index` for the front page.
 * @param {import('./build-commit.mjs').BuildCommit | null} commit The commit this build was made from.
 * @returns {string}
 */
export function suggestUrl(id, commit) {
    const page = commit ? `${id} (at ${commit.sha.slice(0, 12)})` : id;
    return `${FORM}?${new URLSearchParams({ template: 'docs_suggestion.yml', page })}`;
}
