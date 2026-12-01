---
title: AI/ML Integrations
description: On-device AI, its separation from user data, the versions and provenance of its outputs, and one canonical embedding per asset
audit: none
governs:
    - capsule-core/src/ml
    - capsule-core/src/domain/model_identity.rs
    - capsule-library/src/db/vector.rs
---

Search by meaning, people and text in photos need a model to look at every photo. The server cannot, and sending photos elsewhere would end the encryption. So all inference runs on the user's devices, and only after the user opts in. What the models say then syncs, beside things the user wrote, between devices that may run different models.

## Threat

A model is often wrong, and its output must never overwrite what a person wrote or decide anything for them. Vectors of two models, or of two machines that round differently, cannot be compared, and mixing them corrupts results without an error. A weight file is code-like input from the internet, which [](/design/ai-weight-registry/) bounds.

**Limits.** Byte-identical vectors across processors are a hypothesis that no released runtime has tested here; a device that fails the check falls back to its own partition ([](#e6)). The server learns that an asset has one more sealed blob per model, of a size the model fixes. No model ships: what is built runs against a fixture that hashes its input, and no app or command calls it.

## Scope

:::rules[Where AI runs]{complete}

S1. The server has no ML role. It runs no inference, hosts no weights and ships no model. It stores AI outputs only as sealed metadata and sealed derivatives, checked like any upload. Scanning content on the server is ruled out ([](/design/moderation/)).

S2 (planned #1276). Nothing runs before the user opts in. Each tier is offered separately, with its disk cost shown before anything is fetched.

:::

## AI Output Containment

:::rules[Containment]{complete}

O1. AI outputs live in a namespace of their own, by structure and not by policy ([](/design/metadata/#tag-provenance-and-namespacing)). An AI output never overwrites a user field; a user's correction writes a user field, and a re-run leaves it alone. C3 is the one exception.

O2. Every AI output carries `(model_id, model_version)`. Outputs of a superseded generation are stale and excluded from queries until regenerated.

O3. Promoting an AI tag to a user tag is an explicit, signed lifecycle operation, never automatic ([](/design/authorization/#the-closed-action-set)). It makes a new user entry and leaves the AI entry separate.

O4 (planned #1287, #1289). AI grouping is a pure function of the input assets and the model pair: sorted asset ids, fixed seeds, byte-identical output on every run ([](/design/metadata/#grouping-convergence-requirement)).

:::

## Runtime

The runtime is chosen by what the output is for, not by platform. **Deterministic** outputs are compared or stored as facts: embeddings, the boxes that feed a grouping, zero-shot tags, the sensitivity flag. **Ephemeral** outputs are read by a person: captions, recognised text, answers, transcripts, boxes for display.

:::rules[Runtime]{planned="#1276" complete}

R1. Every released weight is one ONNX file at a fixed opset, run through ONNX Runtime from the Rust core behind a feature that is off by default. The platform's text recogniser is the only exception, and only for ephemeral output.

R2. Deterministic outputs run only on the CPU path: fixed thread count, deterministic kernels, quantized weights. They match the release's known-answer output byte for byte.

R3. Ephemeral outputs may use any accelerator the device has, within the release's tolerance of the CPU reference. The text is stored once, by the device that produced it, and never recomputed for comparison.

:::

### Model Batching

:::rules[Batching]{complete}

B1. One model stays resident at a time unless all of them fit the device's memory budget. Micro-batches are of 8, 4 or 1, and work pauses at a thermal threshold.

:::

::source{file="capsule-core/src/ml/orchestrator.rs" symbol="BatchMode"}

## Pipelines and Versioning

A client build versions **pipelines**: everything around a model. Weights are versioned apart from it.

:::rules[Pipelines]{planned="#1276" complete}

P1. A pipeline is `(task, pipeline_version)`. It fixes decoding and preprocessing, the ONNX signature, the operators, postprocessing, the output's dimension and metric, and its class. It is compiled into every client, and changing any of these is a new version and a client release.

P2. `model_id` is a lineage: one line of releases for one task under one pipeline version. A new pipeline version starts a new lineage, so the pair always implies its pipeline. `model_version` is the monotonic release number within it. Today it is a free string.

P3. A client runs the newest release that is not yanked of each lineage it enables and implements, and enables at most one lineage per task.

:::

### Weight Registry

Which releases exist, and who may say so, is [](/design/ai-weight-registry/)'s. Its records carry the licence, the evaluation and the known answer of each release.

### Distribution and Readiness

:::rules[Fetching and readiness]{planned="#1276" complete}

D1. Weights are fetched on demand for each enabled lineage, never bundled in an app, a server image or an installer.

D2. The bytes must match the record's SHA-256 whatever served them. A user or operator may override the URL, never the hash. Another model needs a registry release.

D3. A fetched release first runs its known-answer input on this device. An exact match makes it ready on the shared index; a deterministic pipeline within tolerance makes it ready on this platform's partition ([](#e6)); anything else leaves the previous release serving. The outcome is logged with its provider, release and deviation.

:::

### Generation Cutover

A new release must not break the index a user already has.

:::rules[Cutover]{planned="#1276" complete}

G1. Regenerating a library that has an index starts only on the user's explicit decision, after the new release passes readiness ([](/design/core/media/derivative-versions/#policy)). Today a raised version makes old vectors stale at once.

G2. Regeneration goes asset by asset over originals and writes new rows beside the old ones. Assets imported meanwhile are processed by both generations.

G3. The previous generation answers queries until the new one covers every asset it covers. Cutover is atomic per task. Old rows go only after it, never by truncating first. "Superseded" in O2 means superseded by a completed cutover, and smart albums follow the current generation.

:::

## Embedding Provenance

Vectors are comparable only if the same model produced them in the same way.

:::rules[Embeddings]{complete}

E1. Every stored embedding carries its `(model_id, model_version)`, and embeddings of two pairs are never compared. A single ranking or grouping never mixes generations.

E2. The index refuses an insert whose model is unknown to it. A known, superseded version is admitted as stale, which is the regeneration queue, and is excluded from queries.

E3 (planned #1276). The refusal covers the whole pair, against the registry snapshot. Today any version of a known model is admitted.

E4. A runner that does not produce the task's current pair is refused before the index is touched.

E5 (planned #1286). A device publishes a vector only after matching the release's known answer exactly. Core-tier models are sized for the weakest supported device.

E6. A device that does not match exactly keeps its vectors under a platform discriminator, and they are never merged into the shared index. The worst case is duplicated work, never wrong results.

:::

::source{file="capsule-core/src/ml/index.rs" symbol="EmbeddingInsert"}

### Synced Embeddings

An embedding is computed once per asset and shared, so devices compare the same stored vector. Only the text query is encoded on every device.

:::rules[Synced embeddings]{planned="#1286" complete}

Y1. An image embedding is an `embedding`-role derivative, sealed, chained and charged to quota like any other ([](/design/cryptography/provenance/#derivative-provenance)). It is the asset's canonical vector for that model.

Y2. The indexing queue fetches the asset's embedding for the current model first. It runs inference only when there is none, or when the one there names a model the device does not know.

Y3. A device that computes a vector, satisfies E5 and holds the write tier publishes it as the first link. One that finds a link for the same pair discards its own and adopts that. It never publishes a competing link.

Y4. A new model is a `derivative-replace` naming the new pair.

Y5. Album members open it with the album key, so a reader never re-indexes an album it cannot write.

Y6 (planned #1287). Face boxes and face embeddings are published the same way once their role joins the closed set, which is a `protocol_version` change.

:::

### Database Indexing and View Generation

Embeddings live in the local catalog, through `sqlite-vec`.

:::rules[Index]{complete}

V1. The index is derived state. It is refilled by inference over originals.

V2 (planned #1286). It is refilled from the synced embeddings first.

:::

## Semantic Indexing

### Semantic Search

:::rules[Semantic search]{complete}

Q1. The query is embedded and compared on the device, against vectors of the current generation and partition only. How the result merges with lexical search is [](/design/search/#semantic-search)'s.

Q2 (planned #1276). A device without the embedder's weights runs lexical search only and says so. It never sends a query anywhere to be embedded.

Q3. Similarity is a ranking, never a stored fact: never in a sidecar, never a smart-album term.

Q4 (planned #1276). Structured terms narrow the candidates first, and a small set is ranked exactly rather than filtered after a global top-k. A hit only semantic search produced is marked as one.

:::

### Image Categorization & Tagging

Zero-shot tagging reuses the semantic embeddings. There is no separate scene or object classifier, and no expression model.

## Dense Tagging

Faces and everything built on them are blocked: no face detector or embedder with an admissible licence is known, and the plan is to train both in-project. [](/design/people/) owns clustering and corrections.

### Identity Refinement

:::rules[People and models]{planned="#1287" complete}

I1. A model never learns on the device. Confirming, rejecting, merging and splitting write the user's corrections, never weights, and clustering constants belong to a release, never to a person or user. A better metric is a new release.

I2. A correction is anchored by an asset and a box, not by a vector, so it outlives the model ([](/design/people/#corrections-outlive-models)). Pseudo-labels from confident matches are AI outputs, never user labels.

I3. The review queue orders unassigned faces by distance to the nearest named person's faces.

:::

### Sensitive Content

A small classifier over the semantic embedding flags content a user may not want on screen, above all what a guest just sent.

:::rules[Sensitivity]{planned="#1621" complete}

C1. Clients blur flagged content by default. The flag is advisory and never blocks, and the server never sees it.

C2. It runs at import, and on the provisioning user's client when a drop arrives, before review ([](/design/web-upload/)). A flagged drop raises `drop_sensitive` ([](/design/notifications/#alert-classes)).

C3. On an adopted asset the flag is the AI field `sensitivity_ai`. Dismissing it writes `flagged: false` with the same model pair. Re-runs of that release leave the dismissal alone, and a later generation evaluates the asset again.

:::

## Text Recognition

Recognising text is the first AI feature after v1.

:::rules[Recognised text]{planned="#1288" complete}

X1. The platform recogniser comes first, each a lineage in the registry. An offline ONNX recogniser gives the CLI and desktop the feature. Its output is ephemeral-class.

X2. Recognised text is never a caption or a label. It carries its pair and travels as a model-tagged derivative.

X3. It is indexed for free-text search ([](/design/search/#indexed-axes)). The smart-album `text` term reads only the published derivative, and its arrival triggers import rules ([](/design/organization/#import-rules)).

:::

## Quality Assessment

:::rules[Best shot]{planned="#1289" complete}

A1. Evaluation of a group runs strictly after grouping, keyed by the group, the hash of its sorted member ids and the model pair, so a membership change invalidates it. Ties break by asset id.

A2. Its only durable outcome is the `role = primary` pointer ([](/design/organization/#asset-stacking)).

:::

## Models and Algorithms

### Feature Map

Core features share one semantic embedder: text and similarity search, scene and object tags, near-duplicates, the sensitivity flag. Object boxes, person re-identification, captions, recognised text and video shots are optional downloads. Image chat and speech captions are large ones. Exact duplicates need no model. The semantic model is chosen by measurement ([#1394](https://github.com/Capsulsaurus/Capsule/issues/1394)), and no candidate is chosen before its record carries an evaluation and verified licences ([](/design/licensing/#w2)).

:::rules[Tiers]{planned="#1276" complete}

M1. Each task has one pipeline, and a backbone is reused wherever quality allows.

M2. Tiers bound a download, counted over current releases: Core at most 150 MB in total, Optional at most 500 MB per feature, Large at most 4 GB per feature. Core fits the weakest supported device and Large is for desktops and high-memory devices. A ceiling changes only here, with a decision record.

M3. Image chat and live speech recognition never run on Core devices. Captions and transcripts are batch jobs whose synced output lower tiers read. Orientation comes from EXIF only in v1.

M4. A dataset is for evaluation, or for training only where no admissible weight exists. Each one used is named in the release record with its licence.

:::

### Pipeline Slots

The code has four compiled-in slots that run against the fixture: semantic search, object detection, face detection and face recognition. The model names in them are placeholders, several of which the licence policy refuses. They become pipelines with [#1276](https://github.com/Capsulsaurus/Capsule/issues/1276).

## Validation

- Containment: `capsule-library/tests/ml_orchestrator.rs::auto_tag_lands_matching_labels_in_the_ai_namespace_only`, `capsule-library/tests/model_regen_e2e.rs::e2e_case_10_stale_ai_tags_are_excluded_until_regenerated`, `capsule-library/src/lifecycle/metadata/tests.rs::promote_ai_tag_applies_the_label_rule`.
- Provenance: `capsule-library/src/db/vector/tests.rs::insert_refuses_unknown_model`, `capsule-library/src/db/vector/tests.rs::superseded_but_known_version_is_admitted_as_stale`, `capsule-library/src/db/vector/tests.rs::platform_partitions_are_not_merged`, `capsule-library/tests/ml_orchestrator.rs::embed_and_store_refuses_a_non_canonical_runner`.
- Known answer and batching: `capsule-core/src/ml/orchestrator/tests.rs::a_non_bit_exact_device_falls_back_to_its_own_partition`, `capsule-core/src/ml/orchestrator/tests.rs::thermal_pause_triggers_at_threshold`.
- Not tested: a real runtime on any platform, cutover, readiness, synced embeddings, sensitivity and recognised text. All are unbuilt.

### Implementation Status

Built, against the fixture runner: the slots, the orchestrator, the vector index, tagging, search and the regeneration loop. Nothing else on this page is.

## Gaps

Pipelines, registry, cutover and runtime [#1276](https://github.com/Capsulsaurus/Capsule/issues/1276), synced embeddings [#1286](https://github.com/Capsulsaurus/Capsule/issues/1286), people [#1287](https://github.com/Capsulsaurus/Capsule/issues/1287), recognised text [#1288](https://github.com/Capsulsaurus/Capsule/issues/1288), near-duplicates [#1289](https://github.com/Capsulsaurus/Capsule/issues/1289), choice of model [#1394](https://github.com/Capsulsaurus/Capsule/issues/1394), decision before regeneration [#1429](https://github.com/Capsulsaurus/Capsule/issues/1429), licence gate [#1453](https://github.com/Capsulsaurus/Capsule/issues/1453).
