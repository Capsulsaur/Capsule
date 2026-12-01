/**
 * What a design or development page declares about itself and the code: rule
 * blocks are well formed and every rule link resolves (lib/rules.mjs), every
 * `::source` names an item that exists (lib/rust-items.mjs), and every
 * `governs` entry matches a tracked file (lib/governs.mjs).
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rootModules } from './lib/docs-tree.mjs';
import { governsFindings, pagesGoverning } from './lib/governs.mjs';
import { linkTargets } from './lib/markdown.mjs';
import { pageSources } from './lib/pages.mjs';
import { ruleAnchor, ruleFindings, rulesOf } from './lib/rules.mjs';
import { embedsOf, rustItem } from './lib/rust-items.mjs';

/** A link to a rule: `/design/x/#k1` or `#k1`. */
const RULE_LINK =
    /^(?:\/((?:design|development)(?:\/[^#]*)?)\/)?#([a-z]{1,3}\d+(?:\.\d+)*)$/;

/**
 * @param {string} root
 * @param {string[]} [tracked]
 */
export function pageSourceFindings(root, tracked) {
    const pages = pageSources(root);
    tracked ??= execFileSync('git', ['ls-files', '-z'], {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 1 << 26,
    }).split('\0');
    const findings = governsFindings(pages, tracked);
    for (const module of rootModules(root)) {
        const [dir, name] = module.split('/');
        const paths = tracked.filter(
            (path) =>
                path === `${dir}/src/${name}.rs` ||
                path.startsWith(`${dir}/src/${name}/`),
        );
        if (paths.length > 0 && pagesGoverning(pages, paths).length === 0)
            findings.push(`no page governs ${dir}/src/${name}`);
    }
    const rules = new Map(
        [...pages].map(([slug, source]) => [
            slug,
            new Set(rulesOf(source).map(({ label }) => ruleAnchor(label))),
        ]),
    );
    for (const [slug, source] of pages) {
        for (const { line, message } of ruleFindings(source))
            findings.push(`${slug}:${line}  ${message}`);
        for (const { file, symbol, line } of embedsOf(source)) {
            const abs = join(root, file);
            if (
                !existsSync(abs) ||
                !rustItem(readFileSync(abs, 'utf8'), symbol)
            )
                findings.push(`${slug}:${line}  no ${symbol} in ${file}`);
        }
        for (const { target, line } of linkTargets(source)) {
            const match = RULE_LINK.exec(target);
            if (!match) continue;
            const page = match[1] ?? slug;
            if (!rules.get(page)?.has(match[2]))
                findings.push(`${slug}:${line}  ${target} names no rule`);
        }
    }
    return { findings, checked: pages.size };
}

export const pageSourcesCheck = {
    name: 'page-sources',
    run: (root) => pageSourceFindings(root),
    report: ({ findings, checked }) =>
        findings.length === 0
            ? `page-sources: ${checked} page(s) checked.`
            : [
                  `page-sources: ${findings.length} finding(s).`,
                  ...findings.map((finding) => `  ${finding}`),
              ].join('\n'),
};
