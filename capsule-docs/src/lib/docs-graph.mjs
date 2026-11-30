// Everything the docs map implies (src/lib/docs-map.mjs). Pure functions over
// the declared data, with no `node:` imports.

/** @typedef {import('./docs-map.mjs').Component} Component */
/** @typedef {import('./docs-map.mjs').Subsystem} Subsystem */
/** @typedef {import('./docs-map.mjs').Page} Page */
/** @typedef {{ components: Component[], subsystems: Subsystem[], pages: Page[] }} DocsMap */

/** The component a subsystem id belongs to. @param {string} subsystem */
export const componentOf = (subsystem) => subsystem.split('/', 1)[0];

/** @template T @param {T[]} items @param {(item: T) => string} key */
function duplicates(items, key) {
    const seen = new Set();
    return items.map(key).filter((id) => {
        if (seen.has(id)) return true;
        seen.add(id);
        return false;
    });
}

/**
 * The first cycle found along `needs`, as the slugs walked, or null.
 *
 * @param {Page[]} pages
 * @returns {string[] | null}
 */
export function findCycle(pages) {
    const bySlug = new Map(pages.map((page) => [page.slug, page]));
    const done = new Set();
    /** @param {string} slug @param {string[]} path @returns {string[] | null} */
    const walk = (slug, path) => {
        const at = path.indexOf(slug);
        if (at !== -1) return [...path.slice(at), slug];
        if (done.has(slug)) return null;
        for (const need of bySlug.get(slug)?.needs ?? []) {
            const cycle = walk(need, [...path, slug]);
            if (cycle) return cycle;
        }
        done.add(slug);
        return null;
    };
    for (const { slug } of pages) {
        const cycle = walk(slug, []);
        if (cycle) return cycle;
    }
    return null;
}

/**
 * Every way the map contradicts itself, the pages that exist, or the modules
 * that exist. Empty when it is sound.
 *
 * @param {DocsMap} map
 * @param {{ slugs: string[], modules: string[] }} tree What the repository has.
 * @returns {string[]}
 */
export function mapFindings({ components, subsystems, pages }, tree) {
    const findings = [];
    const rank = new Map(components.map(({ id, rank }) => [id, rank]));
    const known = new Set(subsystems.map(({ id }) => id));
    const bySlug = new Map(pages.map((page) => [page.slug, page]));

    for (const id of duplicates(components, (c) => c.id))
        findings.push(`component ${id} is declared twice`);
    for (const id of duplicates(subsystems, (s) => s.id))
        findings.push(`subsystem ${id} is declared twice`);
    for (const slug of duplicates(pages, (p) => p.slug))
        findings.push(`page ${slug} is declared twice`);

    for (const dir of duplicates(
        components.flatMap(({ dirs }) => dirs),
        (d) => d,
    ))
        findings.push(`directory ${dir} belongs to two components`);
    for (const { id } of subsystems)
        if (!rank.has(componentOf(id)))
            findings.push(`subsystem ${id} names an unknown component`);

    for (const slug of tree.slugs)
        if (!bySlug.has(slug))
            findings.push(`page ${slug} has no row in docs-map.mjs`);
    const exists = new Set(tree.slugs);
    const owners = new Map();
    for (const { slug, subsystem, owns, needs } of pages) {
        if (!exists.has(slug))
            findings.push(`${slug} is in docs-map.mjs but is not a page`);
        if (!known.has(subsystem))
            findings.push(`${slug} names unknown subsystem ${subsystem}`);
        for (const subject of owns) {
            const key = subject.toLowerCase();
            if (subject.includes(','))
                findings.push(
                    `${slug} owns "${subject}": list one subject each`,
                );
            if (owners.has(key))
                findings.push(
                    `"${subject}" is owned by both ${owners.get(key)} and ${slug}`,
                );
            owners.set(key, slug);
        }
        for (const need of needs ?? []) {
            const target = bySlug.get(need);
            if (!target) {
                findings.push(`${slug} needs ${need}, which has no row`);
                continue;
            }
            const from = rank.get(componentOf(subsystem)) ?? 0;
            const to = rank.get(componentOf(target.subsystem)) ?? 0;
            if (to > from)
                findings.push(
                    `${slug} needs ${need}, which is in a higher component (${componentOf(target.subsystem)})`,
                );
        }
    }
    const cycle = findCycle(pages);
    if (cycle) findings.push(`needs form a cycle: ${cycle.join(' → ')}`);

    const claimed = subsystems.flatMap(({ modules }) => modules);
    for (const module of duplicates(claimed, (m) => m))
        findings.push(`module ${module} is claimed by two subsystems`);
    for (const module of tree.modules)
        if (!claimed.includes(module))
            findings.push(`module ${module} belongs to no subsystem`);
    for (const module of claimed)
        if (!tree.modules.includes(module))
            findings.push(`module ${module} is claimed but does not exist`);
    return findings;
}

/**
 * The pages that need each page directly.
 *
 * @param {Page[]} pages
 * @returns {Map<string, string[]>}
 */
export function requiredBy(pages) {
    /** @type {Map<string, string[]>} */
    const result = new Map(pages.map(({ slug }) => [slug, []]));
    for (const { slug, needs } of pages)
        for (const need of needs ?? []) result.get(need)?.push(slug);
    return result;
}

/**
 * Every page whose contract may be affected by a change to `slugs`: the pages
 * themselves and, transitively, whatever needs them.
 *
 * @param {Page[]} pages
 * @param {Iterable<string>} slugs
 * @returns {Set<string>}
 */
export function affectedBy(pages, slugs) {
    const dependents = requiredBy(pages);
    const result = new Set(slugs);
    for (const slug of result)
        for (const dependent of dependents.get(slug) ?? [])
            result.add(dependent);
    return result;
}

/**
 * The pages that own the modules a changed file lies in.
 *
 * @param {DocsMap} map
 * @param {string} file Repository-relative path.
 * @returns {string[]}
 */
export function pagesForFile({ subsystems, pages }, file) {
    const match = /^([^/]+)\/src\/([^/]+?)(?:\.rs|\/|$)/.exec(file);
    if (!match) return [];
    const module = `${match[1]}/${match[2]}`;
    const owner = subsystems.find(({ modules }) => modules.includes(module));
    return pages
        .filter(({ subsystem }) => subsystem === owner?.id)
        .map(({ slug }) => slug);
}

/**
 * The Design section's sidebar: one group per component in map order, its
 * index page first, then one group per subsystem. A component with a single
 * subsystem lists its pages directly.
 *
 * @param {DocsMap} map
 * @param {string} [prefix]
 */
export function designSidebar(
    { components, subsystems, pages },
    prefix = 'design',
) {
    return components
        .map(({ id, label }) => {
            const index = `${prefix}/${id}`;
            const groups = subsystems
                .filter((subsystem) => componentOf(subsystem.id) === id)
                .map((subsystem) => ({
                    label: subsystem.label,
                    collapsed: true,
                    items: pages
                        .filter(
                            ({ slug, subsystem: owner }) =>
                                owner === subsystem.id &&
                                slug !== index &&
                                (slug === prefix ||
                                    slug.startsWith(`${prefix}/`)),
                        )
                        .map(({ slug }) => ({ slug })),
                }))
                .filter(({ items }) => items.length > 0);
            return {
                label,
                collapsed: true,
                items: [
                    ...(pages.some(({ slug }) => slug === index)
                        ? [{ slug: index }]
                        : []),
                    ...(groups.length === 1 ? groups[0].items : groups),
                ],
            };
        })
        .filter(({ items }) => items.length > 0);
}

/**
 * Rows of the owner table: each settled page that owns a subject, in map order.
 *
 * @param {Page[]} pages
 * @param {ReadonlySet<string>} proposed Slugs whose maturity is draft or tentative.
 * @returns {string} Markdown.
 */
export function ownerTable(pages, proposed) {
    const rows = pages
        .filter(({ slug, owns }) => owns.length > 0 && !proposed.has(slug))
        .map(({ slug, owns }) => `| ${owns.join(', ')} | [](/${slug}/) |`);
    return ['| Domain | Owner doc |', '| --- | --- |', ...rows].join('\n');
}
