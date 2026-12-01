---
title: Import
description: How Capsule brings assets from external sources into a library
audit: none
governs: none # a pointer to the pages that bind the import code
---

Import brings files from outside, a folder, a camera, another photo service, into one library on one device. The bytes then reach a server through [](/design/transfer/), and other devices learn of them through [](/design/sync/).

Read [](/design/import/pipeline/) first: it scans, plans and executes, and holds the rules every source follows. [](/design/import/camera-import/) is one such source. Moving a library between devices is not an import: that is [](/design/peering/), through the backup artifact ([](/design/backup-recovery/)).
