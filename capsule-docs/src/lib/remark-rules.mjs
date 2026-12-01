// Remark plugin: renders a `:::rules[Title]{complete}` block
// (scripts/lib/rules.mjs) as labelled rows. A paragraph that opens with a
// label starts a rule, which holds everything up to the next one; each rule is
// the anchor of its label (#k1). Runs on the directive node Starlight's own
// directive syntax produces.
import { visit } from 'unist-util-visit';
import { RULE, ruleAnchor } from '../../scripts/lib/rules.mjs';

const el = (hName, className, children, properties = {}) => ({
    type: 'paragraph',
    data: { hName, hProperties: { className: [className], ...properties } },
    children,
});
const text = (value) => ({ type: 'text', value });

/** `#1, #2` as links to the issues. */
const issueLinks = (issues) =>
    issues.split(', ').flatMap((issue, index) => [
        ...(index ? [text(', ')] : []),
        {
            type: 'link',
            url: `https://github.com/Capsulsaurus/Capsule/issues/${issue.slice(1)}`,
            children: [text(issue)],
        },
    ]);

/** The label match a block child opens with, or null. */
function labelOf(node) {
    if (node.type !== 'paragraph') return null;
    const first = node.children[0];
    return first?.type === 'text' ? RULE.exec(first.value) : null;
}

/** @param {import('mdast').Parent & { attributes?: any }} node */
function render(node) {
    const { attributes = {} } = node;
    const label = node.children[0]?.data?.directiveLabel
        ? node.children.shift()
        : null;
    const blockPlanned = attributes.planned;
    const title = label?.children ?? [];
    const scope = attributes.open ?? null;
    const head = el('div', 'rules-head', [
        el('span', 'rules-title', title),
        el(
            'span',
            'rules-scope',
            [text(scope === null ? 'Complete' : `Open: ${scope}`)],
            { dataScope: scope === null ? 'complete' : 'open' },
        ),
    ]);
    const rows = [];
    let body = null;
    for (const child of node.children) {
        const match = labelOf(child);
        if (!match) {
            (body ?? rows).push(child);
            continue;
        }
        const name = match[1] + match[2];
        const issues = match[4] ?? blockPlanned ?? null;
        child.children[0].value = child.children[0].value.slice(
            match[0].length,
        );
        if (issues)
            child.children.push(
                text(' '),
                el('span', 'rule-planned', [
                    text('planned '),
                    ...issueLinks(issues),
                ]),
            );
        body = [child];
        rows.push(
            el(
                'div',
                'rule',
                [
                    {
                        type: 'link',
                        url: `#${ruleAnchor(name)}`,
                        data: {
                            hProperties: { className: ['rule-label'] },
                        },
                        children: [text(name)],
                    },
                    { ...el('div', 'rule-body', body) },
                ],
                { id: ruleAnchor(name), dataDepth: match[2].split('.').length },
            ),
        );
    }
    node.data = {
        hName: 'section',
        hProperties: { className: ['rules'] },
    };
    node.children = [head, ...rows];
}

export default function remarkRules() {
    return (tree) => {
        visit(tree, 'containerDirective', (node) => {
            if (node.name === 'rules') render(node);
        });
    };
}
