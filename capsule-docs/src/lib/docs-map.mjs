// The docs map: the one declaration of how the design and development pages
// relate. Everything derived from it (the sidebar, the page map, the owner
// table, "required by", affected pages) is computed by docs-graph.mjs and never
// written down. Pure data, no imports: the Astro config and the docs-truth
// checks, which install nothing, both read it.
//
// - A component is a directory of the repository, or a contract, assurance or
//   process that no single directory owns. `rank` orders them: a page may only
//   need pages of the same or a lower rank.
// - A subsystem is a component's root-level modules that change together.
// - A page belongs to exactly one subsystem. `owns` names the subjects it is
//   the single source of truth for. `needs` lists the pages whose contract it
//   relies on: `null` until someone has read the page to find out, `[]` for
//   none. Body links are navigation, not dependency.
//
// Array order is reading order.

/**
 * @typedef {object} Component
 * @property {string} id
 * @property {string} label
 * @property {number} rank
 * @property {string[]} dirs Repository directories it owns.
 * @property {'repo' | 'contract' | 'assurance' | 'process'} kind
 */
/**
 * @typedef {object} Subsystem
 * @property {string} id `<component>/<name>`.
 * @property {string} label
 * @property {string[]} modules Root-level modules, as `<dir>/<module>`.
 */
/**
 * @typedef {object} Page
 * @property {string} slug
 * @property {string} subsystem
 * @property {string[]} owns
 * @property {string[] | null} needs
 */

/** @type {Component[]} */
export const COMPONENTS = [
    {
        id: 'foundations',
        label: 'Foundations',
        kind: 'contract',
        rank: 0,
        dirs: [],
    },
    {
        id: 'core',
        label: 'Core',
        kind: 'repo',
        rank: 1,
        dirs: ['capsule-core'],
    },
    {
        id: 'i18n',
        label: 'Localization',
        kind: 'repo',
        rank: 1,
        dirs: ['capsule-i18n'],
    },
    {
        id: 'protocol',
        label: 'Protocol',
        kind: 'contract',
        rank: 2,
        dirs: [],
    },
    {
        id: 'library',
        label: 'Library',
        kind: 'repo',
        rank: 3,
        dirs: ['capsule-library', 'ptpip-rs'],
    },
    {
        id: 'server',
        label: 'Server',
        kind: 'repo',
        rank: 3,
        dirs: ['capsule-server'],
    },
    { id: 'sdk', label: 'SDK', kind: 'repo', rank: 4, dirs: ['capsule-sdk'] },
    {
        id: 'apps',
        label: 'Clients',
        kind: 'repo',
        rank: 6,
        dirs: ['capsule-cli'],
    },
    {
        id: 'assurance',
        label: 'Threat Model',
        kind: 'assurance',
        rank: 7,
        dirs: [],
    },
    {
        id: 'process',
        label: 'Process',
        kind: 'process',
        rank: 7,
        dirs: [],
    },
];

/** @param {string} dir @param {string} names */
const mods = (dir, names) => names.split(' ').map((name) => `${dir}/${name}`);

/** @type {Subsystem[]} */
export const SUBSYSTEMS = [
    { id: 'foundations/rules', label: 'Foundations', modules: [] },
    {
        id: 'core/crypto',
        label: 'Cryptography',
        modules: mods(
            'capsule-core',
            'crypto cbor ambient constants enrollment cohort drop sharing federation backup',
        ),
    },
    {
        id: 'core/metadata',
        label: 'Metadata',
        modules: mods(
            'capsule-core',
            'metadata sidecar domain exif culling validation import client_build',
        ),
    },
    {
        id: 'core/media',
        label: 'Media',
        modules: mods(
            'capsule-core',
            'media lqip derivative_format content_type',
        ),
    },
    {
        id: 'core/intelligence',
        label: 'Intelligence & Alerts',
        modules: mods('capsule-core', 'ml notify'),
    },
    {
        id: 'i18n/catalog',
        label: 'Localization',
        modules: mods(
            'capsule-i18n',
            'bundles catalog format generated negotiate plural',
        ),
    },
    { id: 'protocol/api', label: 'API & Networking', modules: [] },
    { id: 'protocol/identity', label: 'Identity', modules: [] },
    { id: 'protocol/transfer', label: 'Transfer & Sync', modules: [] },
    { id: 'protocol/sharing', label: 'Sharing', modules: [] },
    { id: 'protocol/federation', label: 'Federation', modules: [] },
    {
        id: 'library/storage',
        label: 'Local Storage',
        modules: mods(
            'capsule-library',
            'account album_store ambient db file_metadata library sidecar_io signers test_heap utils',
        ),
    },
    {
        id: 'library/import-export',
        label: 'Import & Export',
        modules: [
            ...mods('capsule-library', 'import exif'),
            ...mods(
                'ptpip-rs',
                'codec dataset error packet ptp session tcp testkit vendor',
            ),
        ],
    },
    {
        id: 'library/lifecycle',
        label: 'Organization & Recovery',
        modules: mods('capsule-library', 'lifecycle'),
    },
    {
        id: 'server/storage',
        label: 'Server Storage',
        modules: mods(
            'capsule-server',
            'blob gc index ledger scrub store quota attestation verify postgres upload sync escrow',
        ),
    },
    {
        id: 'server/access',
        label: 'Server Access',
        modules: mods(
            'capsule-server',
            'activity album auth counter directory enrollment membership drop share discovery',
        ),
    },
    {
        id: 'server/governance',
        label: 'Moderation',
        modules: mods('capsule-server', 'moderation federation'),
    },
    {
        id: 'server/runtime',
        label: 'Server Runtime',
        modules: mods(
            'capsule-server',
            'app body boot cli client_addr config health limits negotiation openapi problem request_span routes serve',
        ),
    },
    {
        id: 'sdk/network',
        label: 'Network Path',
        modules: mods(
            'capsule-sdk',
            'albums auth cache_budget client cohort directory events federation fetch ffi net push recovery share staged sync testmock upgrade upload verify',
        ),
    },
    {
        id: 'sdk/peering',
        label: 'Peering',
        modules: mods('capsule-sdk', 'peering'),
    },
    {
        id: 'apps/shared',
        label: 'Client Standards',
        modules: mods(
            'capsule-cli',
            'cache camera_discovery camera_import camera_pairing cli client_build_wiring_tests cull db demo docs edit escrow_tests federation federation_report_tests i18n import_report import_run library_info_tests oidc oidc_login_tests peer peering_state reannounce remote repair restore server_info_tests session share show status stdin_secret_tests syncstore tui utils verify',
        ),
    },
    { id: 'apps/platform', label: 'Platforms', modules: [] },
    { id: 'assurance/threat-model', label: 'Threat Model', modules: [] },
    { id: 'process/quality', label: 'Quality', modules: [] },
    { id: 'process/workflow', label: 'Workflow', modules: [] },
];

/** @type {(slug: string, subsystem: string, owns?: string[], needs?: string[] | null) => Page} */
const page = (slug, subsystem, owns = [], needs = null) => ({
    slug,
    subsystem,
    owns,
    needs,
});
const D = (/** @type {string} */ name) => `design/${name}`;

/** @type {Page[]} */
export const PAGES = [
    page('design', 'foundations/rules'),
    page(
        D('principles'),
        'foundations/rules',
        ['Principles', 'Audit status'],
        [],
    ),
    page(
        D('versioning'),
        'foundations/rules',
        ['System invariants', 'Album protocol version pinning'],
        ['design/principles'],
    ),
    page(
        D('licensing'),
        'foundations/rules',
        ['Outbound licence', 'Dependency-licence policy'],
        [],
    ),
    page(D('foundations/version-registry'), 'foundations/rules', [
        'Version schemes',
    ]),
    page('development/components', 'foundations/rules', [
        'Component dependencies',
    ]),

    page(D('core'), 'core/crypto'),
    page(D('cryptography'), 'core/crypto'),
    page(
        D('cryptography/primitives'),
        'core/crypto',
        ['Cryptographic primitives', 'Constructions', 'Version identifiers'],
        ['design/versioning'],
    ),
    page(
        D('cryptography/keys'),
        'core/crypto',
        ['Key hierarchy', 'Device coordination'],
        ['design/cryptography/primitives', 'design/versioning'],
    ),
    page(D('cryptography/encryption'), 'core/crypto', [
        'Asset and metadata encryption',
    ]),
    page(
        D('cryptography/mls'),
        'core/crypto',
        ['MLS membership', 'Ciphersuite binding'],
        [
            'design/cryptography/primitives',
            'design/cryptography/keys',
            'design/cryptography/encryption',
            'design/versioning',
        ],
    ),
    page(
        D('cryptography/provenance'),
        'core/crypto',
        ['Provenance chains', 'Signed manifests'],
        [
            'design/cryptography/primitives',
            'design/cryptography/keys',
            'design/cryptography/encryption',
        ],
    ),
    page(D('core/crypto/streaming-encryption'), 'core/crypto', [
        'Streaming payloads',
    ]),
    page(D('core/crypto/single-shot-encryption'), 'core/crypto', [
        'Single-shot payloads',
    ]),
    page(D('core/crypto/envelopes'), 'core/crypto', ['Key envelopes']),
    page(D('core/crypto/signature-coverage'), 'core/crypto', [
        'Signature coverage',
    ]),
    page(D('core/crypto/owner-group-key'), 'core/crypto', ['Owner group key']),
    page(
        D('mls-resilience'),
        'core/crypto',
        ['MLS resilience'],
        [
            'design/cryptography/mls',
            'design/cryptography/keys',
            'design/versioning',
        ],
    ),
    page(
        D('metadata'),
        'core/metadata',
        ['CRDTs', 'Identifiers', 'Geolocation', 'Sidecar schema'],
        [
            'design/versioning',
            'design/cryptography/primitives',
            'design/cryptography/keys',
            'design/cryptography/provenance',
        ],
    ),
    page(
        D('thumbnails'),
        'core/media',
        ['LQIP', 'Thumbnail and preview formats'],
        [
            'design/metadata',
            'design/cryptography/provenance',
            'design/licensing',
        ],
    ),
    page(D('core/media/derivative-versions'), 'core/media', [
        'Derivative generator versions',
        'Re-optimisation policy',
    ]),
    page(D('core/media/jxl-archival-research'), 'core/media', []),
    page(
        D('ai'),
        'core/intelligence',
        [
            'ML pipelines',
            'Weight registry',
            'Model identities',
            'Embedding provenance',
        ],
        [
            'design/metadata',
            'design/cryptography/provenance',
            'design/cryptography/keys',
            'design/licensing',
        ],
    ),
    page(
        D('notifications'),
        'core/intelligence',
        ['Alerts', 'Delivery', 'Wake tier'],
        ['design/principles', 'design/i18n'],
    ),
    page(
        D('i18n'),
        'i18n/catalog',
        ['Catalogs', 'Locale resolution', 'Error codes'],
        [],
    ),

    page(D('protocol'), 'protocol/api'),
    page(
        D('api-surfaces'),
        'protocol/api',
        ['API surface to transport map'],
        ['design/versioning', 'design/i18n'],
    ),
    page(
        D('networking'),
        'protocol/api',
        ['Connection and retry classes', 'Transport security'],
        ['design/versioning', 'design/api-surfaces'],
    ),
    page('development/api-practices', 'protocol/api'),
    page(
        D('authentication'),
        'protocol/identity',
        ['Tokens', 'Identity binding', 'Auth flow'],
        [
            'design/cryptography/keys',
            'design/cryptography/primitives',
            'design/metadata',
            'design/networking',
        ],
    ),
    page(
        D('device-enrollment'),
        'protocol/identity',
        ['Device enrollment'],
        [
            'design/cryptography/primitives',
            'design/cryptography/keys',
            'design/cryptography/mls',
            'design/authentication',
        ],
    ),
    page(D('protocol/identity/sponsored-accounts'), 'protocol/identity', [
        'Sponsored account provisioning',
    ]),
    page(
        D('transfer'),
        'protocol/transfer',
        ['Transfer failure model'],
        [
            'design/versioning',
            'design/principles',
            'design/cryptography/primitives',
            'design/cryptography/keys',
            'design/cryptography/encryption',
            'design/networking',
        ],
    ),
    page(
        D('transfer/upload'),
        'protocol/transfer',
        ['Upload protocol'],
        [
            'design/transfer',
            'design/cryptography/encryption',
            'design/cryptography/primitives',
            'design/cryptography/provenance',
            'design/cryptography/keys',
            'design/metadata',
            'design/thumbnails',
            'design/networking',
            'design/versioning',
            'design/i18n',
        ],
    ),
    page(
        D('transfer/download'),
        'protocol/transfer',
        ['Download', 'Transfer scheduler'],
        [
            'design/transfer',
            'design/cryptography/encryption',
            'design/thumbnails',
            'design/networking',
        ],
    ),
    page(
        D('transfer/durability'),
        'protocol/transfer',
        ['Storage durability', 'Verify-before-destroy'],
        [
            'design/transfer',
            'design/cryptography/encryption',
            'design/cryptography/keys',
            'design/versioning',
        ],
    ),
    page(D('protocol/transfer/image-latency'), 'protocol/transfer', [
        'Image latency budget',
    ]),
    page(
        D('sync'),
        'protocol/transfer',
        ['Sync feed', 'Auto-sync'],
        [
            'design/transfer',
            'design/cryptography/keys',
            'design/cryptography/provenance',
            'design/cryptography/mls',
            'design/networking',
            'design/notifications',
            'design/authentication',
        ],
    ),
    page(
        D('share-links'),
        'protocol/sharing',
        ['Share links'],
        [
            'design/cryptography/encryption',
            'design/cryptography/keys',
            'design/metadata',
            'design/federation',
        ],
    ),
    page(
        D('web-upload'),
        'protocol/sharing',
        ['Upload links', 'Guest drops'],
        [
            'design/share-links',
            'design/cryptography/encryption',
            'design/cryptography/keys',
            'design/transfer/upload',
        ],
    ),
    page(
        D('federation'),
        'protocol/federation',
        ['Federation trust', 'Capability tokens'],
        [
            'design/cryptography/provenance',
            'design/cryptography/mls',
            'design/authentication',
            'design/sync',
            'design/metadata',
        ],
    ),

    page(D('library'), 'library/storage'),
    page(D('filesystem'), 'library/storage', [], []),
    page(
        D('filesystem/client'),
        'library/storage',
        ['Client filesystem', 'Local index'],
        [
            'design/metadata',
            'design/cryptography/provenance',
            'design/versioning',
            'design/transfer/durability',
            'design/transfer/upload',
            'design/thumbnails',
            'design/networking',
        ],
    ),
    page(
        D('filesystem/maintenance'),
        'library/storage',
        ['Library self-maintenance', 'Atomic-write granularity'],
        [
            'design/filesystem/client',
            'design/metadata',
            'design/cryptography/provenance',
            'design/cryptography/primitives',
            'design/transfer/upload',
            'design/transfer/durability',
        ],
    ),
    page(
        D('local-gallery'),
        'library/storage',
        ['Offline-first requirements'],
        [
            'design/filesystem/client',
            'design/metadata',
            'design/transfer/download',
            'design/networking',
        ],
    ),
    page(
        D('import'),
        'library/import-export',
        [],
        ['design/import/pipeline', 'design/import/camera-import'],
    ),
    page(
        D('import/pipeline'),
        'library/import-export',
        ['Import pipeline'],
        [
            'design/metadata',
            'design/cryptography/provenance',
            'design/transfer/upload',
            'design/transfer/durability',
            'design/thumbnails',
        ],
    ),
    page(
        D('import/camera-import'),
        'library/import-export',
        ['Tethered camera import'],
        ['design/import/pipeline', 'design/transfer/durability'],
    ),
    page(
        D('export'),
        'library/import-export',
        ['Plaintext export', 'Archive format'],
        [
            'design/metadata',
            'design/licensing',
            'design/networking',
            'design/transfer/download',
            'design/thumbnails',
            'design/organization',
        ],
    ),
    page(
        D('backup-recovery'),
        'library/lifecycle',
        ['Backup container', 'Escrow', 'Recovery paths'],
        [
            'design/cryptography/keys',
            'design/cryptography/primitives',
            'design/cryptography/provenance',
            'design/metadata',
            'design/transfer/durability',
            'design/device-enrollment',
            'design/notifications',
        ],
    ),
    page(
        D('organization'),
        'library/lifecycle',
        ['Stacking', 'Trash retention'],
        [
            'design/metadata',
            'design/cryptography/keys',
            'design/cryptography/mls',
            'design/cryptography/provenance',
            'design/sync',
            'design/filesystem/client',
            'design/versioning',
        ],
    ),
    page(
        D('search'),
        'library/lifecycle',
        ['Search grammar', 'Search index'],
        [
            'design/organization',
            'design/places',
            'design/people',
            'design/ai',
            'design/filesystem/client',
        ],
    ),
    page(D('library/lifecycle/search-quality'), 'library/lifecycle', [
        'Search success metrics',
    ]),
    page(
        D('places'),
        'library/lifecycle',
        ['Places', 'Map clustering', 'Geocoding'],
        ['design/metadata', 'design/licensing', 'design/ai'],
    ),
    page(
        D('people'),
        'library/lifecycle',
        ['Face clustering', 'People corrections'],
        ['design/metadata', 'design/ai', 'design/organization'],
    ),
    page(
        D('memories'),
        'library/lifecycle',
        ['Memory generators', 'Memory state'],
        [
            'design/metadata',
            'design/organization',
            'design/places',
            'design/people',
        ],
    ),

    page(D('server'), 'server/storage'),
    page(
        D('filesystem/server'),
        'server/storage',
        ['Server filesystem', 'Required services'],
        [
            'design/cryptography/encryption',
            'design/cryptography/provenance',
            'design/transfer',
            'design/transfer/upload',
            'design/transfer/durability',
            'design/versioning',
        ],
    ),
    page(
        D('quota'),
        'server/storage',
        ['Quota accounting and enforcement'],
        [
            'design/filesystem/server',
            'design/transfer/upload',
            'design/federation',
            'design/web-upload',
        ],
    ),
    page(D('server/storage/failure-matrix'), 'server/storage', [
        'Failure classes',
    ]),
    page(
        D('authorization'),
        'server/access',
        [
            'Lifecycle action set',
            'Rate limits',
            'Freshness gates',
            'Server-side membership',
        ],
        [
            'design/cryptography/keys',
            'design/cryptography/provenance',
            'design/cryptography/mls',
            'design/authentication',
            'design/metadata',
        ],
    ),
    page(
        D('activity-log'),
        'server/access',
        ['Account activity log'],
        ['design/authentication', 'design/authorization'],
    ),
    page(
        D('moderation'),
        'server/governance',
        ['Moderation', 'Reporting', 'Blocklists'],
        [
            'design/federation',
            'design/authentication',
            'design/transfer/durability',
            'design/authorization',
        ],
    ),
    page(D('server/runtime/metrics'), 'server/runtime', ['Metric catalogue']),

    page(D('sdk'), 'sdk/network'),
    page(
        D('peering'),
        'sdk/peering',
        ['LAN discovery', 'Peer channel'],
        [
            'design/versioning',
            'design/cryptography/primitives',
            'design/cryptography/keys',
            'design/cryptography/encryption',
            'design/networking',
            'design/device-enrollment',
            'design/transfer/upload',
            'design/transfer/durability',
            'design/sync',
            'design/backup-recovery',
            'design/organization',
            'design/authorization',
            'design/filesystem/server',
        ],
    ),

    page(D('apps'), 'apps/shared'),
    page(
        D('clients'),
        'apps/shared',
        ['Client validation duties', 'Sandboxed decoder'],
        [
            'design/principles',
            'design/versioning',
            'design/cryptography/keys',
            'design/metadata',
            'design/i18n',
            'design/networking',
            'design/sync',
            'design/notifications',
            'design/web-upload',
            'design/local-gallery',
            'design/places',
            'design/backup-recovery',
        ],
    ),
    page(D('apps/shared/ui-inventory'), 'apps/shared', ['UI elements']),
    page(D('apps/shared/inspection-tools'), 'apps/shared', [
        'Image inspection tools',
    ]),
    page(D('apps/shared/client-floor'), 'apps/shared', ['Client OS floors']),
    page('development/visual-language', 'apps/shared', [
        'Brand and docs-site presentation',
    ]),
    page(
        D('platform-integrations'),
        'apps/platform',
        ['OS integrations'],
        [
            'design/clients',
            'design/metadata',
            'design/sync',
            'design/transfer/download',
            'design/import/pipeline',
            'design/organization',
            'design/search',
            'design/local-gallery',
            'design/backup-recovery',
        ],
    ),
    page(D('apps/platform/background-transfer'), 'apps/platform', [
        'Background transfer',
    ]),
    page(D('apps/platform/push-relay'), 'apps/platform', ['Push relay']),

    page(
        D('threat-model'),
        'assurance/threat-model',
        ['Client classes'],
        [
            'design/cryptography/keys',
            'design/transfer/durability',
            'design/authorization',
            'design/filesystem/server',
            'design/networking',
            'design/federation',
            'design/web-upload',
            'design/peering',
            'design/clients',
            'design/platform-integrations',
        ],
    ),
    page(
        D('threat-model/risks'),
        'assurance/threat-model',
        ['Risk register'],
        [
            'design/threat-model',
            'design/cryptography/encryption',
            'design/metadata',
            'design/filesystem/server',
            'design/peering',
        ],
    ),
    page(
        D('threat-model/scenarios'),
        'assurance/threat-model',
        ['Damage scenarios'],
        ['design/threat-model', 'design/threat-model/validation'],
    ),
    page(
        D('threat-model/schema-rules'),
        'assurance/threat-model',
        ['Schema evolution', 'Deprecation'],
        [
            'design/principles',
            'design/versioning',
            'design/metadata',
            'design/authorization',
            'design/cryptography/keys',
        ],
    ),
    page(
        D('threat-model/validation'),
        'assurance/threat-model',
        ['Refuse-by-default validation invariants'],
        [
            'design/threat-model',
            'design/threat-model/schema-rules',
            'design/cryptography/keys',
            'design/cryptography/encryption',
            'design/transfer/upload',
            'design/transfer/durability',
            'design/federation',
            'design/web-upload',
        ],
    ),

    page('development/testing', 'process/quality', ['Test layers']),
    page('development/performance', 'process/quality', [
        'Performance metrics',
        'Benchmarks',
    ]),
    page('development/supply-chain', 'process/quality', [
        'Supply-chain policy',
    ]),
    page('development/local-development', 'process/workflow'),
    page(D('developer-docs'), 'process/workflow', [
        'Developer-reference generation',
    ]),
];

/**
 * Retired routes and where their content went. Kept for good: a link to a
 * retired page outlives it.
 */
export const REDIRECTS = {
    '/design/module-map/': '/design/principles/',
    '/design/dependencies/': '/design/licensing/',
    '/design/cryptography/failure-modes/':
        '/design/backup-recovery/#recovery-paths',
    '/development/architecture/': '/development/components/',
    '/reference/crates/': '/reference/sdk/rust/',
};

/**
 * The post that tells the story of a page's contract, by blog entry id. Shown
 * on the page once the post is published; a draft shows nothing.
 *
 * @type {Record<string, string>}
 */
export const WHY = {
    'design/cryptography/encryption': 'blog/the-blob-format-part-by-part',
    'design/transfer': 'blog/transfers-on-bad-networks',
    'design/transfer/upload': 'blog/transfers-on-bad-networks',
    'design/library/lifecycle/search-quality': 'blog/measuring-semantic-search',
    'design/search': 'blog/measuring-semantic-search',
    'design/thumbnails': 'blog/thumbnails-previews-and-jxl',
    'design/apps/platform/push-relay': 'blog/why-no-relay-became-a-relay',
    'design/principles': 'blog/docs-you-can-audit',
};
