#!/usr/bin/env node

/** Rewrites the README's status table from the pages (lib/status-table.mjs). */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageSources } from './lib/pages.mjs';
import { withStatus } from './lib/status-table.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const file = resolve(root, 'README.md');
writeFileSync(file, withStatus(readFileSync(file, 'utf8'), pageSources(root)));
