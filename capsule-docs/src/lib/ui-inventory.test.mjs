import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { UI_AREAS, UI_ELEMENTS } from './ui-inventory.mjs';
import { inventoryTables } from './ui-inventory-table.mjs';

const PAGE = resolve(
    import.meta.dirname,
    '../content/docs/design/apps/shared/ui-inventory.md',
);
const BLOCK = /(<!-- inventory:start -->\n)[\s\S]*?(<!-- inventory:end -->)/;
// Table padding is the formatter's business, not the generator's.
const cells = (text) => text.replace(/ *\| */g, '|').replace(/-{3,}/g, '---');

// UPDATE_INVENTORY=1 rewrites the page's tables from the data.
test('the page shows exactly the data', () => {
    const page = readFileSync(PAGE, 'utf8');
    if (process.env.UPDATE_INVENTORY) {
        writeFileSync(
            PAGE,
            page.replace(
                BLOCK,
                (_, a, b) => `${a}\n${inventoryTables()}\n\n${b}`,
            ),
        );
        return;
    }
    expect(cells(BLOCK.exec(page)?.[0] ?? '')).toContain(
        cells(inventoryTables()),
    );
});

test('every row is well formed', () => {
    const areas = UI_AREAS.map(({ id }) => id);
    expect(new Set(UI_ELEMENTS.map(({ id }) => id)).size).toBe(
        UI_ELEMENTS.length,
    );
    for (const e of UI_ELEMENTS) {
        expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(areas, e.id).toContain(e.area);
        expect(['widget', 'button', 'panel', 'page', 'flow']).toContain(e.kind);
        expect(['mvp', 'macos', 'v1', 'later']).toContain(e.milestone);
        expect(['built', 'partial', 'planned']).toContain(e.status);
        expect(Object.keys(e.platforms).sort()).toEqual([
            'android',
            'cli',
            'ios',
            'macos',
            'tvos',
            'web',
        ]);
        for (const value of Object.values(e.platforms))
            expect(['full', 'subset', 'none']).toContain(value);
        expect(`${e.name}${e.purpose}`).not.toContain('|');
        // A planned row has nothing running behind it.
        if (e.status === 'built') expect(e.backedBy, e.id).not.toBe('planned');
    }
});

test('every area has rows', () => {
    for (const { id } of UI_AREAS)
        expect(
            UI_ELEMENTS.some(({ area }) => area === id),
            id,
        ).toBe(true);
});
