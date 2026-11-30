---
title: AI/ML Integrations
description: On-device AI architecture, versioned pipelines, the append-only weight registry, the merged feature map, embedding provenance, and AI/user metadata separation
audit: none
---

All ML runs **client-side**, and only after the user opts in. The stable contract is [](#ai-output-containment), [](#pipelines-and-versioning), the [](#weight-registry) and [](#embedding-provenance). The [](#feature-map) and candidate weights are defaults that will move with evaluation. What is built is under [](#implementation-status).

| Category                | Output                                      |
| ----------------------- | ------------------------------------------- |
| [](#semantic-indexing)  | One global embedding per asset              |
| [](#dense-tagging)      | Local embeddings for objects, faces, scenes |
| [](#quality-assessment) | Per-asset scores                            |

| Part                                  | Module                                                 |
| ------------------------------------- | ------------------------------------------------------ |
| Orchestration, runner seam            | `capsule-core::ml`                                     |
| Pipeline contracts                    | `capsule-core::ml::pipeline` (**Planned**)             |
| Fetching and readiness                | `capsule-sdk::ml` (**Planned**)                        |
| Vector index port; its SQLite adapter | `capsule-core::ml::VectorIndex`; `capsule-library::db` |

## Scope

- **S1.** The server has **no ML role**. It never runs inference, never hosts weights and ships no model in any image.
- **S2.** It stores AI outputs only as encrypted sidecar fields and embedding-class `DerivativeManifest`s ([](/design/cryptography/provenance/#derivative-provenance)), checked against the same blob standards as any other upload.
- **S3.** Server-side content scanning is ruled out by [](/design/moderation/).

## AI Output Containment

- **O1.** **AI outputs live in a separate namespace from user metadata, structurally, not by policy.** [](/design/metadata/#tag-provenance-and-namespacing) owns the shape (`tags_ai` vs `tags_user`, plus AI-only sidecar fields).
- **O2.** An AI output can never overwrite a user field. Each AI facet ships in its own AI-namespaced sidecar field ([](/design/metadata/#sidecar-schema-v1)), user corrections write user fields, and AI re-runs leave them alone. The one exception is dismissing the sensitive-content flag (C4).
- **O3.** Every AI output carries `(model_id, model_version)`. Outputs of a superseded generation (G7) are stale and are excluded from queries until regenerated.
- **O4.** Promoting an AI tag to a user tag is an explicit, signed lifecycle operation ([](/design/authorization/#the-closed-action-set)), never automatic.
- **O5.** **AI grouping is a pure function** of `(input asset set, model_id, model_version)`. Inputs are processed in sorted asset-id order and stochastic steps use fixed seeds, so re-running yields byte-identical output, as [](/design/metadata/#grouping-convergence-requirement) requires.

## Runtime

- **R1.** **ONNX is the only exported model format.** Every released weight is one ONNX file at a fixed opset, and every platform runs it through ONNX Runtime, linked from the Rust core behind the default-off `inference` feature of `capsule-core`. One known-answer fixture checks it everywhere.
- **R2.** The one exception is the platform text recogniser ([](#text-recognition)), which Capsule does not ship and which serves only ephemeral output.
- **R3.** The execution provider (EP) is chosen by **output class**, not by platform:

| Output class      | Tasks                                                                                                                                                                                    | EP                                                                                               | Parity contract                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| **Deterministic** | Every stored embedding (semantic, face, re-ID), and every output that feeds a grouping, a stored tag or a stored flag: face and person boxes, zero-shot tags, the sensitive-content head | Deterministic CPU EP only: fixed thread count, deterministic kernels, quantized weights          | Byte-identical to the release's known-answer output          |
| **Ephemeral**     | Captions, OCR text, VLM answers, transcripts, display-only boxes                                                                                                                         | Any native EP the device has (CoreML, NNAPI/QNN, XNNPACK, CUDA/TensorRT, DirectML), CPU fallback | Within the release's declared tolerance of the CPU reference |

- **R4.** Anything that stored-embedding comparison or AI grouping consumes runs deterministically. Native accelerators serve only outputs a person reads: text that is stored once by the device that produced it, carries its tuple, and is never recomputed for comparison.

## Pipelines and Versioning

**Client builds version pipelines. Weights are versioned separately and never ship in a client build.**

- **P1.** A **pipeline** is `(task, pipeline_version)`. It fixes input decoding and preprocessing, the ONNX input/output signature, required operators, postprocessing, output dimension and metric, and output class. It lives in `capsule-core::ml::pipeline`, compiled into every client. Changing any of those is a new `pipeline_version` and needs a client release.
- **P2.** A **weight release** is any ONNX file that satisfies a pipeline. It is released into the [](#weight-registry) without a client release.
- **P3.** A client runs the newest non-yanked release, for each lineage it enables, whose `pipeline_version` it implements.
- **P4.** `model_id` is the weight **lineage**: one line of releases for one task under **one** `pipeline_version`. A new pipeline version starts a new lineage, so the provenance tuple always implies its pipeline and no stored schema gains a field.
- **P5.** `model_version` is the **release number** within the lineage, monotonic.
- **P6.** A client enables at most **one lineage per task**, so a task's index has one current generation ([](#generation-cutover)).

### Weight Registry

- **W1.** The registry is a **signed, append-only** list of every weight release Capsule has published, and the only source of truth for which `(model_id, model_version)` tuples exist. It lives in the repository and is published with each registry change. Its records are typed in `capsule-core::ml::weights` (**Planned**).
- **W2.** Each release record carries:

| Group          | Fields                                                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity       | `model_id`, `model_version`, task, `pipeline_version` (fixed for the lineage), `released_at`                                                                                 |
| Bytes          | SHA-256, size, and one or more source URLs (GitHub Releases, Hugging Face or another public host)                                                                            |
| Licence        | The weight licence, the training datasets with their licences, and any exception granted under [](/design/licensing/#model-weights-and-datasets)                             |
| Evaluation     | The evaluation sets, scores, and the comparison that justified releasing it                                                                                                  |
| Readiness      | A known-answer input, its reference output, and a tolerance (for deterministic pipelines, the bound inside which a mismatching device may still run on a platform partition) |
| Task constants | The fixed parameters a pipeline's postprocessing reads, such as the face-clustering `min_faces` and `max_distance` ([](/design/people/#clustering))                          |
| Device floor   | Minimum RAM and the tier ([](#feature-map))                                                                                                                                  |

- **W3.** Corrections and withdrawals are **new records** (`supersede`, `yank`) and never edits.
- **W4.** The client enforces append-only behaviour: a fetched registry must extend the cached one byte for byte, and one that drops or rewrites a record is refused. This also stops a rollback to an older registry.
- **W5.** A delegated registry key signs release records. It is named by root-signed `delegate` records in the same log, which also carries root-signed `checkpoint` records for recovery from a fork. Every client compiles in the two root public keys. [](/design/cryptography/keys/#project-release-keys) owns custody, rotation, compromise and fork recovery.
- **W6.** A client that sees a synced AI output whose tuple its snapshot lacks refreshes the registry first. If the tuple is still unknown it refuses the output and keeps the asset's other data.

### Distribution and Readiness

- **D1.** Weights are fetched on demand per enabled lineage after opt-in, never bundled in an app-store binary, a server image or an installer.
- **D2.** The bytes must match the registry record's SHA-256 whatever URL served them. A user or operator may **override the source URL** (a mirror, or an air-gapped copy), but never the hash. A different model needs a registry release.
- **D3.** A fetched release runs its known-answer input on this device's EP:

| Result                                                         | State                                                         |
| -------------------------------------------------------------- | ------------------------------------------------------------- |
| Exact match                                                    | `ready` on the shared index                                   |
| Deterministic pipeline, mismatch within the record's tolerance | `ready` on a `platform` partition ([](#embedding-provenance)) |
| Anything else                                                  | Not `ready`; the previous release (if any) keeps serving      |

- **D4.** Every outcome is logged with the EP, the release and the deviation.
- **D5.** The client offers each tier ([](#feature-map)) separately, with its disk cost shown before anything is fetched.

### Generation Cutover

A new release in a lineage opens a new index **generation**. G2–G5 run in order.

- **G1.** A new release must not break the index a user already has.
- **G2.** The new release is fetched and passes readiness. Regeneration of a library that already has an index starts only on the user's explicit decision.
- **G3.** Regeneration runs in the background over originals, asset by asset, writing new-generation rows beside the old ones. Assets imported while it runs are processed by both generations.
- **G4.** The **previous generation keeps answering queries** until the new one covers every asset the old one covers.
- **G5.** Cutover is atomic per task (P6). Old-generation rows are deleted only after it, never truncate-and-rebuild ([](/design/threat-model/validation/#client-side-validation-invariants)).
- **G6.** A single ranking or grouping never mixes generations.
- **G7.** "Superseded" in O3 means superseded by a completed cutover.
- **G8.** Smart-album AI terms follow the current generation ([](/design/organization/#system--smart-albums-views)).

## Semantic Indexing

Image and text queries are embedded and compared by distance; [](#embedding-provenance) governs cross-device comparability.

### Semantic Search

- **Q1.** The query's free text is embedded with the **semantic embedder** ([](#feature-map)), and its nearest neighbours are taken from the canonical vectors of the current generation ([](#synced-embeddings), [](#generation-cutover)), so stale and unpublished local vectors are excluded structurally. [](/design/search/#semantic-search) owns how the result merges with lexical search.
- **Q2.** The query embedding and the scan run locally. A device without the embedder's weights runs lexical search only and says so; it never sends a query anywhere to be embedded.
- **Q3.** Similarity is a ranking, never a stored fact: it is never written to a sidecar, never a smart-album term, and never compared across `(model_id, model_version)` tuples ([](#embedding-provenance)).
- **Q4.** Structured search terms narrow the candidate set first. When the narrowed set is small, the scan ranks exactly that set rather than taking a global top-_k_ and filtering afterwards.
- **Q5.** A hit that only semantic search produced is marked as a semantic match in the result.

### Image Categorization & Tagging

- **Q6.** Semantic embeddings are reused for zero-shot tagging; there is no separate scene or object classifier.

## Dense Tagging

Face detection and clustering use the face rows of the [](#feature-map). [](/design/people/) owns the clustering contract and the user's corrections. Everything in this section depends on those rows and is **Blocked** with them.

### Identity Refinement

- **I1.** Known people are the user's **corrections** ([](/design/people/#corrections)): names, merges, splits and "not this person", in the people section of the library-settings document, which only the owner's devices read. They are user input to the clustering view, not the view itself, which stays computed ([](/design/metadata/#grouping-convergence-requirement)).
- **I2.** A correction is anchored by an asset id and a box rather than by a vector, so a new release re-embeds the faces it names ([](/design/people/#corrections-outlive-models)).
- **I3.** A model never learns on the device.
- **I4.** Feedback (confirm, reject, merge, split) writes corrections, never weights. Clustering constants stay per-release, never per-person or per-user ([](/design/people/#clustering)).
- **I5.** Pseudo-labels from high-confidence matches are AI outputs in the AI namespace, never user labels.
- **I6.** The review queue orders unassigned faces by their distance to the nearest named person's faces, so the least certain come first.
- **I7.** A metric-learning refresh is a new weight release like any other, and goes through [](#generation-cutover).

### Sensitive Content

A classifier head over the semantic embedding produces a sensitivity flag.

- **C1.** Clients use the flag to **blur by default**.
- **C2.** It runs on the provisioning user's client **when a drop arrives**, before it is reviewed, so the review surface ([](/design/web-upload/)) already blurs it, and **at import**.
- **C3.** A flagged drop raises the `drop_sensitive` local alert ([](/design/notifications/#alert-classes)) to that user, who may be on another device or reviewing later.
- **C4.** On an adopted asset the flag is the AI-namespaced `sensitivity_ai` sidecar field ([](/design/metadata/#sidecar-schema-v1)). A user who disagrees dismisses it, which writes `flagged: false` with the same `model_id` and `model_version`. Re-runs of that release leave a dismissal alone. A later generation evaluates the asset again.
- **C5.** The flag is advisory, never a block, and the server never sees it in plaintext.

## Text Recognition

Text in an image is recognised on device. It is the first post-v1 task to ship.

- **X1.** The platform recogniser comes first (Apple Vision, ML Kit on Android), each a lineage of its own in the [](#weight-registry) whose records name the platform framework and its version in place of weight bytes. An offline ONNX recogniser, released like any other weight, gives the CLI and desktop the same output.
- **X2.** Its output is ephemeral-class ([](#runtime)).
- **X3.** Recognised text is never a caption or a label. It carries `(model_id, model_version)` (O3) and travels as a model-tagged derivative under the rule in [](#synced-embeddings).
- **X4.** The text is indexed into the full-text index ([](/design/search/#indexed-axes)), so free text finds it offline, and is part of the smart-album `text` term ([](/design/organization/#smart-album-definition-schema)), which reads only the published derivative.
- **X5.** Its arrival is a trigger for import rules ([](/design/organization/#import-rules)).

## Quality Assessment

Post-v1, with its sidecar fields reserved under [](#ai-output-containment). Fixed now:

- **A1.** Group-scoped evaluations (best shot within a stack, burst or similarity group) run strictly **after** grouping.
- **A2.** They are keyed by `(group_id, membership_hash, model_id, model_version)`, where `membership_hash` is the hash of sorted member ids, so a membership change invalidates them by construction.
- **A3.** Ties break by asset id.
- **A4.** The only durable outcome is the `role = primary` pointer ([](/design/organization/#asset-stacking)).

## Model Batching

- **B1.** Execution mode is chosen per device from available RAM: **horizontal** (model-by-model, fewer resident models) or **vertical** (all models per asset, less I/O, OOM risk).
- **B2.** Batching uses micro-batches of 1/4/8, INT8/FP16 quantization and a thermal pause past a threshold (e.g. 40 °C).

## Database Indexing and View Generation

- **V1.** Embeddings live in local **SQLite + `sqlite-vec`** and are **derived state**. A lost index is refilled from the synced embedding derivatives ([](#synced-embeddings)) and, for assets that have none, by re-running inference over originals, the same path a new release takes.

## Embedding Provenance

- **E1.** Every stored embedding (local index, backup, or embedding-class `DerivativeManifest`, [](/design/cryptography/provenance/#derivative-provenance)) carries `(model_id, model_version)` naming a [](#weight-registry) record, which also fixes its pipeline.
- **E2.** Embeddings are never compared across tuples.
- **E3.** The index MUST **refuse inserts** from a `(model_id, model_version)` absent from the client's registry snapshot. Known-but-superseded releases are admitted stale-flagged (the regeneration queue) and excluded from queries.
- **E4.** A new release is a new `model_version`, regenerated and cut over under G3–G5.
- **E5. One canonical vector per asset.** Image embeddings are computed once and shared ([](#synced-embeddings)), so devices compare the _same_ stored vector. Only the text-query encoder runs on every device, and its output is only ever compared against image vectors of the same `(model_id, model_version)`.
- **E6.** Stored-embedding pipelines run only on the deterministic CPU path ([](#runtime)), and a device must match the release's known-answer output exactly (D3) before it may **publish** a vector.
- **E7.** Core-tier model size is bounded by the lowest-end supported device.
- **E8.** A device that is within tolerance but not bit-exact never publishes; its locally computed vectors carry a `platform` discriminator and are **never merged** into the canonical index: the worst case is duplicated regeneration, never wrong results (row #14 of [](/design/threat-model/scenarios/#damage-scenario--invariant-map)).

### Synced Embeddings

- **Y1.** An image embedding is stored as an `embedding`-role derivative ([](/design/cryptography/provenance/#derivative-provenance)) carrying its `(model_id, model_version)`, sealed and chained like every other derivative. It is the asset's canonical vector for that model.
- **Y2. Fetch before compute.** The indexing queue first fetches the asset's embedding derivative for the current model. It runs inference only when none exists, or when the existing one names a model the device does not know.
- **Y3. Publish once.** A device that computes a vector, passes the known-answer check and holds the album's write tier publishes it as the first link of the `(asset_id, embedding)` chain.
- **Y4.** A device that finds a chain head already present for the same `(model_id, model_version)` discards its own vector and adopts the head; it never publishes a competing link.
- **Y5.** A model bump is a `derivative-replace` naming the new tuple, so both tuples never mix (E2).
- **Y6. Shared with readers.** Album co-members open the derivative with the album key like any thumbnail, so a reader-tier member never re-indexes an album it can see but cannot write.
- **Y7. Faces** ([](#dense-tagging)): face boxes and face embeddings are published as derivatives of the same model-tagged form once their role is added to the closed role set, which is a `protocol_version` change ([](/design/threat-model/schema-rules/)).
- **Y8. Quota.** Embedding derivatives count as derivative bytes against the asset holder ([](/design/quota/#accounting-model)).
- **Y9. What the server learns.** One more sealed blob per asset per model, of a size fixed by the model; a vector's contents are never visible to it.

## Models and Algorithms

### Feature Map

- **M1.** One pipeline per task. A backbone is reused across features whenever quality allows.
- **M2.** Candidate weights are **candidates**: none is final until its registry record carries an evaluation and licences verified against [](/design/licensing/#model-weights-and-datasets). That rule covers the training data too, which is where most candidates are still unverified. A licence named below is the weight licence only.
- **M3.** Tiers bound what a device downloads. **Core** is sized for the lowest-end supported device. **Optional** is opt-in per feature. **Large** is for desktops and high-RAM devices only. Each tier has a **download ceiling**, counting the weight bytes of the current release of every pipeline in it:

| Tier     | Ceiling              |
| -------- | -------------------- |
| Core     | ≤ 150 MB in total    |
| Optional | ≤ 500 MB per feature |
| Large    | ≤ 4 GB per feature   |

- **M4.** The publishing gate refuses to sign a release record that would push its tier over its ceiling. Clients do not re-check ceilings.
- **M5.** A pipeline counts against the tier in its record, and a shared backbone counts once, in the lowest tier that uses it.
- **M6.** A ceiling changes only by a change to this table, recorded in an ADR.

| Feature                                    | Pipeline                                                            | Candidate weights                                                                     | Tier                      | Status                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------- |
| Text and similarity search, similar photos | Semantic embedder                                                   | SigLIP / OpenCLIP class, INT8 (MobileCLIP weights are research-only, so inadmissible) | Core                      | Planned                                                                                     |
| Scene and object tags (zero-shot)          | Semantic embedder                                                   | (reused)                                                                              | Core                      | Planned                                                                                     |
| Near-duplicate detection                   | Semantic embedder + pHash                                           | (reused)                                                                              | Core                      | Planned                                                                                     |
| Sensitive-content flag                     | Classifier head on the semantic embedding                           | Linear probe trained in-project                                                       | Core                      | Planned                                                                                     |
| Expression search ("happy faces")          | Semantic embedder over face crops                                   | (reused)                                                                              | Core                      | **Blocked** (needs face boxes)                                                              |
| Face boxes and landmarks                   | Face detector                                                       | None admissible known; train in-project                                               | Core                      | **Blocked** (licence)                                                                       |
| Face identity, clustering                  | Face embedder                                                       | None admissible known; train in-project                                               | Core                      | **Blocked** (licence)                                                                       |
| Object and person boxes, region tags       | Object detector                                                     | RT-DETR / D-FINE class (Apache-2.0)                                                   | Optional                  | Planned                                                                                     |
| Person re-ID without a face                | Re-ID embedder                                                      | OSNet class                                                                           | Optional                  | Post-v1                                                                                     |
| Text recognition (OCR)                     | Platform recogniser, else a text recogniser ([](#text-recognition)) | Apple Vision, ML Kit; offline candidate not chosen                                    | Optional                  | Post-v1                                                                                     |
| Alt-text, captions                         | Captioner                                                           | Florence-2 class                                                                      | Optional                  | Post-v1                                                                                     |
| Chat about an image and its metadata       | Small VLM                                                           | SmolVLM / Moondream class, quantized                                                  | Large                     | Post-v1                                                                                     |
| Speech captions for video                  | ASR                                                                 | Whisper class                                                                         | Large (batch on Optional) | Post-v1                                                                                     |
| Video shot boundaries                      | Shot detector                                                       | TransNet v2 class                                                                     | Optional                  | Post-v1                                                                                     |
| Exact duplicates                           | None: content hash                                                  | —                                                                                     | —                         | Implemented                                                                                 |
| Burst detection                            | None: EXIF burst id, capture-time window + pHash                    | —                                                                                     | —                         | Planned, as an extension of stack auto-detection ([](/design/organization/#asset-stacking)) |

- **M7.** Face rows are Blocked until an in-project release passes its evaluation. The widely used face embedders and the strongest detectors (InsightFace's SCRFD and ArcFace, AdaFace, ElasticFace) ship weights or training sets licensed for non-commercial use only; lighter detectors have permissive weight licences but unverified training data. The planned route is to train the detector and embedder in-project from datasets whose licences pass [](/design/licensing/#model-weights-and-datasets), synthetic sets included.
- **M8.** There is no expression model: the semantic embedder over face crops answers expression queries.
- **M9.** There is no content-based orientation model in v1: EXIF orientation only. A rotation classifier is a post-v1 candidate.
- **M10.** There is no VLM chat or real-time ASR on Core-tier devices. Captions and transcripts are batch jobs on Optional devices and stored as AI outputs, so lower-tier devices still read them once synced.
- **M11.** There is no on-device fine-tuning (I3).
- **M12.** There is no dedicated scene or object classifier (Q6). Detection is opt-in.

### Datasets

- **M13.** Datasets are used for **evaluation**, and for **training** only where no acceptable released weight exists (today, faces and the sensitive-content head). Each one a release used is named in its registry record with its licence, under the same rule as weights.

Evaluation candidates, each with its licence still to verify:

| Set                                   | For                                    |
| ------------------------------------- | -------------------------------------- |
| **COCO** (captions, detection boxes)  | Captioner, detector                    |
| **TextCaps**, **TextVQA**             | OCR-aware captioning                   |
| **VQAv2**                             | VLM question answering                 |
| **VATEX** (multilingual), **MSR-VTT** | Video captioning and ASR-adjacent work |

### Key Algorithmic Implementations

- **K1. Video as sparse photos.** Detect scene cuts, sample frames at 10/50/90% of each scene, drop frames below a Laplacian-variance blur threshold, and run ASR on the audio track. Keyframes enter the image queue mapped to `(video_id, timestamp)`.
- **K2. Re-ID pseudo-labelling.** A high-confidence face match labels the person box it overlaps (IoU > 0.7). That box's body embedding then labels the same person facing away within the event by cosine similarity.
- **K3. Vector search.** `sqlite-vec` `vec0` tables with inner-product distance over normalised embeddings and a brute-force SIMD scan. At millions of rows, escalate to its ANN index or a partitioned scan.

### Pipeline Slots

`capsule-core::ml::Registry` currently carries a compiled-in inventory of four slots, which run against the fixture runner: semantic search, object detection, face detection and face recognition. The model ids it names (`mobileclip-b`, `yolov10`, and the face rows) are **fixture placeholders, not release candidates**; several are inadmissible under [](/design/licensing/#model-weights-and-datasets). Once `capsule-core::ml::weights` exists, the slots become pipelines and their weights come from the [](#weight-registry).

## Implementation Status

- **Implemented:** `capsule-core::ml` (registry over the compiled-in inventory, fixture runner, orchestrator, index port, regeneration) and the `sqlite-vec` adapter in `capsule-library::db`.
- **Implemented against the fixture runner only:** `semantic_search` embeds the query, refuses a non-canonical runner and queries the vector index, end to end in `capsule-library/tests/model_regen_e2e.rs`. The fixture runner hashes its input and so answers nothing meaningful. No app or CLI path calls it yet.
- **Planned:**
  - `capsule-core::ml::pipeline`, `capsule-core::ml::weights` and `capsule-sdk::ml`;
  - the ONNX Runtime runner behind `inference`, post-v1 (the feature exists and links nothing yet); v1 ships the execution path, registry, index and staleness rules against a fixture runner;
  - release-key delegation ([](/design/cryptography/keys/#project-release-keys)), the tier-ceiling gate, and generation cutover: `capsule-core::ml::Registry` still reads a compiled-in inventory, and `capsule-core::ml::regen` excludes a superseded version as soon as it is known rather than at cutover;
  - the `sensitivity_ai` sidecar field and the `drop_sensitive` alert class;
  - text recognition, which has no runner, no derivative role and no index;
  - synced embeddings ([](#synced-embeddings)): the index is filled only by local inference, and no device publishes or fetches an `embedding`-role derivative.

  Today `model_version` is a free string, not yet the monotonic release number.
- **Blocked:** the face rows and everything that depends on them ([](#dense-tagging), expression search, [](/design/people/)), until admissible weights exist.

## Known Gaps

- **No freshness bound on the registry head.** W4 refuses a registry that is shorter than, or diverges from, the cached one, and P13 of [](/design/cryptography/keys/#project-release-keys) refuses a fork. Neither refuses an old head that is only withheld from growing: a server that keeps serving the registry from before a `yank` delays that yank for every client that reads it nowhere else, undetected. A bound needs a signed head that expires, and P3 of the same section keeps clocks out of validity, so it waits on an owner decision before the registry is built ([#1276](https://github.com/Capsulsaurus/Capsule/issues/1276)).

## Validation

- **T1. Registry (unit).** Each `(model_id, model_version)` maps to one registry record; unknown tuples are refused at insert.
- **T2. Registry append-only (unit).** A fetched registry that drops, reorders or rewrites a cached record, or fails its signature, is refused, and the cached one stays.
- **T3. Hash pin (unit).** An overridden URL serving different bytes is refused.
- **T4. Delegation (unit).** A record is accepted only under the delegation current at its log position ([](/design/cryptography/keys/#validation)).
- **T5. Tier ceilings (publishing gate).** A record that pushes its tier over its ceiling is refused before signing, and a shared backbone is counted once.
- **T6. Fork recovery (unit).** A divergent registry is refused without a covering `checkpoint` and superseding `delegate`, and is adopted with both.
- **T7. Readiness (smoke).** A release failing its known-answer check is never marked `ready`, and the previous release keeps serving.
- **T8. Generation cutover (unit).** Queries read only the old generation until cutover and only the new one after. Old rows are deleted only after cutover.
- **T9. Provenance round-trip (unit).** The tuple and `pipeline_version` survive insert and query.
- **T10. Namespace separation (unit).** Promotion creates a user-scoped entry with a fresh `add_id`; the AI entry stays separate.
- **T11. Inference parity (smoke, per platform).** Stored-embedding pipelines: the same fixture gives byte-identical vectors, or the platform partition engages. Ephemeral pipelines: every EP is within the release's tolerance of the CPU reference.
- **T12. Synced embeddings (unit).** A present chain head for the current tuple suppresses inference; a device failing the known-answer check never publishes; a second device's vector for the same tuple is discarded, never chained; an unknown tuple triggers local inference.
- **T13. Algorithms (smoke).** Expected keyframes and Re-ID labels.
- **T14. Thermal / batching (smoke).** Pause past threshold, resume after cooldown, no OOM on a low-memory testbed.

End-to-end cases are in the [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs).
