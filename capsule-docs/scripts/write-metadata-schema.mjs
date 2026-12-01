#!/usr/bin/env node

/** Rewrite the schema blocks of `design/metadata.md`; run by `mise run metadata-schema`. */

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeBlocks } from './lib/metadata-schema.mjs';

writeBlocks(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
