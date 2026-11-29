// Renders src/lib/ui-inventory.mjs as the tables of the UI inventory page.
import { UI_AREAS, UI_ELEMENTS } from './ui-inventory.mjs';

const PLATFORMS = ['cli', 'macos', 'ios', 'android', 'web', 'tvos'];
const MARK = { full: 'F', subset: 'S', none: '-' };

/** @param {readonly string[]} cells */
const line = (cells) => `| ${cells.join(' | ')} |`;

/** The Markdown between the page's generated markers. */
export function inventoryTables() {
    const count = (/** @type {string} */ status) =>
        UI_ELEMENTS.filter((element) => element.status === status).length;
    return [
        `${UI_ELEMENTS.length} rows: ${count('built')} built, ${count('partial')} partial, ${count('planned')} planned.`,
        ...UI_AREAS.map(({ id, label }) =>
            [
                `### ${label}`,
                '',
                line([
                    'Element',
                    'Id',
                    'Kind',
                    'Backed by',
                    'Purpose',
                    'Platforms',
                    'Milestone',
                    'Status',
                ]),
                line(Array(8).fill('---')),
                ...UI_ELEMENTS.filter(({ area }) => area === id).map((e) =>
                    line([
                        e.name,
                        `\`${e.id}\``,
                        e.kind,
                        e.backedBy === 'planned'
                            ? 'planned'
                            : `\`${e.backedBy}\``,
                        e.purpose,
                        `\`${PLATFORMS.map((p) => MARK[e.platforms[p]]).join('')}\``,
                        e.milestone,
                        e.status,
                    ]),
                ),
            ].join('\n'),
        ),
    ].join('\n\n');
}
