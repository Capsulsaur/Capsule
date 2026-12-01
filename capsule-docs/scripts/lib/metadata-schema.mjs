/**
 * The generated schema blocks of `design/metadata.md`.
 *
 * `capsule-core/metadata-schema.json` describes the sidecar's Rust types; this module renders it
 * between the page's `<!-- schema:start … -->` and `<!-- schema:end -->` markers, and refuses to
 * let either copy fall behind:
 *
 * - the artifact names every file it was generated from with its SHA-256, so a description older
 *   than the code is detectable with no Rust toolchain;
 * - a block must equal its rendering, and every type must be in exactly one block.
 *
 * Both hold on every docs build (`gen-reference.mjs`), Cloudflare's included, and in
 * `docs-truth`. Unlike the freshness warning in `staleness.mjs`, neither is ever skipped: a push
 * that bypassed the Rust gate must still not publish an outdated schema.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { slugify } from './markdown.mjs';

/** Repo-relative path of the committed artifact. */
export const ARTIFACT = 'capsule-core/metadata-schema.json';

/** Repo-relative path of the page the blocks are in. */
export const PAGE = 'capsule-docs/src/content/docs/design/metadata.md';

/** Artifact format version this renderer understands. */
const FORMAT = 1;

const FIX = 'run `mise run metadata-schema` and commit the result';

const BLOCK =
    /(<!-- schema:start ([^>]+?) -->\n)([\s\S]*?)(<!-- schema:end -->)/g;

const PRESENCE = {
    required: 'always',
    optional: 'optional',
    register: 'once written',
};

/** `Lww<T>` is headed, linked and listed as `Lww`. */
const baseName = (name) => name.replace(/<T>$/, '');

/** @param {string} root @returns {Record<string, any>} */
export function readArtifact(root) {
    const artifact = JSON.parse(readFileSync(join(root, ARTIFACT), 'utf8'));
    if (artifact.schema !== FORMAT) {
        throw new Error(
            `${ARTIFACT} has schema ${artifact.schema}; this renderer reads ${FORMAT}`,
        );
    }
    return artifact;
}

/**
 * Why the artifact does not describe the code in this tree; empty when it does.
 *
 * @param {string} root
 * @param {Record<string, any>} artifact
 * @returns {string[]}
 */
export function staleSources(root, artifact) {
    const sources = Object.entries(artifact.sources ?? {});
    if (sources.length === 0) return [`${ARTIFACT} names no sources; ${FIX}`];
    const findings = [];
    for (const [file, expected] of sources) {
        const path = join(root, file);
        if (!existsSync(path)) {
            findings.push(`${file} is gone, and ${ARTIFACT} names it; ${FIX}`);
            continue;
        }
        const hash = createHash('sha256').update(readFileSync(path));
        if (hash.digest('hex') !== expected) {
            findings.push(`${file} changed after ${ARTIFACT}; ${FIX}`);
        }
    }
    const lock = readFileSync(join(root, 'Cargo.lock'), 'utf8');
    const locked = /name = "schemars"\nversion = "([^"]+)"/.exec(lock)?.[1];
    if (locked !== artifact.schemars) {
        findings.push(
            `schemars is ${locked}, and ${ARTIFACT} was written with ${artifact.schemars}; ${FIX}`,
        );
    }
    return findings;
}

/** Rust-only links (`[`X`](Self::x)`, `[`X`]`) become their text; a site link takes its target's title. */
function prose(doc) {
    return doc
        .replace(/\[([^\]]+)\]\((?!\/|#|https:)[^)]*\)/g, '$1')
        .replace(/\[[^\]]+\]\((\/[^)]*)\)/g, '[]($1)')
        .replace(/\[(`[^`\]]+`)\](?!\()/g, '$1')
        .replace(/\|/g, '\\|');
}

/** @param {string[]} head @param {string[][]} rows */
function table(head, rows) {
    const widths = head.map((cell, i) =>
        Math.max(3, cell.length, ...rows.map((row) => row[i].length)),
    );
    const line = (cells) =>
        `| ${cells.map((cell, i) => cell.padEnd(widths[i])).join(' | ')} |`;
    return [
        line(head),
        line(widths.map((width) => '-'.repeat(width))),
        ...rows.map(line),
    ].join('\n');
}

/** A type expression as code, linked to the described or external type it is made of. */
function typeCell(type, names) {
    const external = /\[(\w+)\]\(([^)]+)\)/.exec(type);
    if (external) {
        const text = type.replace(external[0], external[1]);
        return `\`${text}\` ([](${external[2].replace('/design/metadata/', '')}))`;
    }
    const words = type.match(/[A-Za-z]\w*/g) ?? [];
    const target = [...words].reverse().find((word) => names.has(word));
    return target ? `\`${type}\` ([](#${slugify(target)}))` : `\`${type}\``;
}

function fieldRows(fields, names) {
    return fields.map((field) => [
        `\`${field.key}\``,
        typeCell(field.type, names),
        PRESENCE[field.presence] ??
            fail(`unknown presence \`${field.presence}\``),
        prose(field.doc),
    ]);
}

function fail(message) {
    throw new Error(`${ARTIFACT}: ${message}`);
}

const FIELD_HEAD = ['Field', 'Type', 'Written', 'Description'];

function renderSidecar(type, names) {
    const groups = Map.groupBy(type.fields, (field) => field.group);
    return [...groups]
        .map(([group, fields]) => {
            const note =
                fields[0].status === 'planned'
                    ? '**Planned**: not implemented. Today a reader keeps each of these keys verbatim as an unknown key.'
                    : `**${group}**`;
            return `${note}\n\n${table(FIELD_HEAD, fieldRows(fields, names))}`;
        })
        .join('\n\n');
}

function renderType(type, names) {
    const parts = [`#### ${baseName(type.name)}`];
    const planned = type.status === 'planned' ? '**Planned.** ' : '';
    parts.push(`${planned}${prose(type.doc)}`);
    if (type.kind === 'record') {
        parts.push(table(FIELD_HEAD, fieldRows(type.fields, names)));
    } else if (type.kind === 'enum') {
        parts.push(
            table(
                ['Value', 'Meaning'],
                type.values.map(({ value, doc }) => [
                    `\`${value}\``,
                    prose(doc),
                ]),
            ),
        );
    } else if (type.kind === 'union') {
        parts.push(
            'One of, under its name as the only key:',
            table(
                ['Key', 'Fields', 'Description'],
                type.variants.map(({ key, doc, fields }) => [
                    `\`${key}\``,
                    fields
                        .map((field) => `\`${field.key}: ${field.type}\``)
                        .join(', '),
                    prose(doc),
                ]),
            ),
        );
    } else {
        fail(`unknown kind \`${type.kind}\` of ${type.name}`);
    }
    return parts.join('\n\n');
}

function renderContentTypes(groups) {
    return table(
        ['`content_type`', 'Values'],
        ['images', 'RAW', 'video'].map((group) => [
            group,
            (groups[group] ?? fail(`no content types for ${group}`))
                .map((value) => `\`${value}\``)
                .join(', '),
        ]),
    );
}

/**
 * The page with every block rendered.
 *
 * @param {string} page
 * @param {Record<string, any>} artifact
 * @returns {string}
 */
export function fillBlocks(page, artifact) {
    const names = new Set(artifact.types.map(({ name }) => baseName(name)));
    const unplaced = new Set([...names, 'content_type']);
    const filled = page.replace(BLOCK, (_, start, list, _body, end) => {
        const parts = list.split(/,\s*/).map((name) => {
            if (!unplaced.delete(name)) {
                fail(`no type \`${name}\`, or it is in two blocks of ${PAGE}`);
            }
            if (name === 'content_type') {
                return renderContentTypes(artifact.content_types);
            }
            const type = artifact.types.find((t) => baseName(t.name) === name);
            return name === 'SidecarV1'
                ? renderSidecar(type, names)
                : renderType(type, names);
        });
        return `${start}\n${parts.join('\n\n')}\n\n${end}`;
    });
    if (unplaced.size > 0) {
        fail(`no block of ${PAGE} shows ${[...unplaced].join(', ')}`);
    }
    return filled;
}

/** Table padding is the formatter's; everything else must match. */
const cells = (text) => text.replace(/ *\| */g, '|').replace(/-{3,}/g, '---');

/**
 * Every reason the published schema would not be the code's; empty when it is.
 *
 * @param {string} root
 * @returns {string[]}
 */
export function schemaFindings(root) {
    try {
        const artifact = readArtifact(root);
        const findings = staleSources(root, artifact);
        const page = readFileSync(join(root, PAGE), 'utf8');
        if (cells(fillBlocks(page, artifact)) !== cells(page)) {
            findings.push(
                `a schema block of ${PAGE} differs from ${ARTIFACT}; ${FIX}`,
            );
        }
        return findings;
    } catch (error) {
        return [String(error.message)];
    }
}

/** Rewrite the page's blocks from the artifact. @param {string} root */
export function writeBlocks(root) {
    const path = join(root, PAGE);
    const page = readFileSync(path, 'utf8');
    writeFileSync(path, fillBlocks(page, readArtifact(root)));
}
