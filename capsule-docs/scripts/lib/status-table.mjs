/**
 * The README's "What works today" table: for each subsystem, how many of its
 * pages' rules are built (lib/rules.mjs). Written by `mise run readme-status`
 * and held to the pages by scripts/status-table.test.mjs.
 */

import { componentOf } from '../../src/lib/docs-graph.mjs';
import { PAGES, SUBSYSTEMS } from '../../src/lib/docs-map.mjs';
import { ruleStatus } from './rules.mjs';

/** The components a reader judges the project by now. */
const SHOWN = ['core', 'protocol', 'library', 'server', 'sdk'];

/** @param {Map<string, string>} sources Page source by slug. */
export function statusTable(sources) {
    const rows = SUBSYSTEMS.filter(({ id }) =>
        SHOWN.includes(componentOf(id)),
    ).flatMap(({ id, label }) => {
        const counts = PAGES.filter(({ subsystem }) => subsystem === id)
            .map(({ slug }) => ruleStatus(sources.get(slug) ?? ''))
            .filter((status) => status !== undefined);
        const total = counts.reduce((sum, { total }) => sum + total, 0);
        const built = counts.reduce((sum, { built }) => sum + built, 0);
        return total ? [`| ${label} | ${built} | ${total - built} |`] : [];
    });
    return [
        '| Part | Rules built | Rules planned |',
        '| --- | ---: | ---: |',
        ...rows,
    ].join('\n');
}

const REGION = /(<!-- status:begin -->\n)[\s\S]*?(<!-- status:end -->)/;

/** @param {string} readme @param {Map<string, string>} sources */
export const withStatus = (readme, sources) =>
    readme.replace(
        REGION,
        (_, open, close) => `${open}\n${statusTable(sources)}\n\n${close}`,
    );
