// Renders a component's generated block: its subsystems, their modules and
// their pages, from the docs map. Links carry no text, so each shows its
// target's own title (remark-link-titles.mjs).
import { componentOf } from './docs-graph.mjs';

/** The page that introduces a component. @param {string} id */
export const indexSlug = (id) => `design/${id}`;

/**
 * @param {import('./docs-graph.mjs').DocsMap} map
 * @param {string} id Component id.
 * @returns {string} Markdown.
 */
export function componentBlock({ subsystems, pages }, id) {
    return subsystems
        .filter((subsystem) => componentOf(subsystem.id) === id)
        .map((subsystem) => {
            const rows = pages
                .filter(
                    ({ slug, subsystem: owner }) =>
                        owner === subsystem.id && slug !== indexSlug(id),
                )
                .map(
                    ({ slug, owns }) =>
                        `| [](/${slug}/) | ${owns.join('; ') || 'Overview'} |`,
                );
            const modules = subsystem.modules.map((m) => `\`${m}\``).join(', ');
            return [
                `## ${subsystem.label}`,
                ...(modules ? [`**Modules:** ${modules}`] : []),
                rows.length > 0
                    ? ['| Page | Owns |', '| --- | --- |', ...rows].join('\n')
                    : 'No page yet.',
            ].join('\n\n');
        })
        .join('\n\n');
}
