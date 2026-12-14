# Pinpoint portfolio QA

**Audited:** 14 Dec 2026 · `main` at [6ed2d5a](https://github.com/jeevanhd/PINPOINT/commit/6ed2d5a20e2980657f386094028a34ce7b7c0259). **Verdict:** good portfolio candidate; fix the upload/review and pinning paths before recording a demo. P1 blocks a reliable demo of the core loop; P2 affects data quality, resilience, or accessibility. No application changes in this audit.

## What passed and what did not run

- Clean locked dependency install (with a writable npm cache), Prisma client generation, ESLint, TypeScript checks, and Vite production build passed on Node 24.24.0.
- Applied the committed Prisma migration to disposable PostgreSQL 16.16. All **27 tests in six files passed**, including auth, owner isolation, sequential upload limits, inline extraction, scoring, place/flag updates, recall and dashboard behavior. The build also served the SPA/API through a local Vite preview, and `/api/ready` returned 200 with PostgreSQL ready. Tests used mock AI and local storage; no real student data or provider credentials.
- Chromium browser smoke on a 390 px viewport with real local API/DB: signup, home, and photo upload through Socket.IO to review passed. Reproduced stalled review when the socket was unavailable, retained topic/file after Discard, loss of an unsaved title after a file deletion refreshed the topic, and duplicate pins for the same missed point.
- Reviewed React screens, Express routes/services, Prisma data flow, queue/worker and deployment config. Did not exercise live Gemini, Cloudinary, real phone media permissions or the Caddy/Compose production stack. Source and browser findings are labeled below; the green API suite alone does not cover UI behavior or Redis failure handling.
- **One product, one résumé entry:** [Stark_learning at f3b5906](https://github.com/jeevanhd/Stark_learning/blob/f3b590658b1bdacbcee161c075b1220a0d3721fc/README.md#L1-L15) is the earlier team build with a legacy app and a transitional monorepo. This repository is the recommended portfolio target because it contains the later [single-host deployment work](https://github.com/jeevanhd/PINPOINT/pull/1). Preserve team attribution; do not present the two repositories as separate original projects.

## Fix first

### PP-01 · P1 · UI/API: upload stalls if the socket misses completion

**Reproduced in Chromium:** with the socket unavailable, REST reported the job as done while the screen stayed in progress. The upload handler does not retain the file ID returned with HTTP 202, then renders progress until a socket event changes it. The API already exposes an owner-scoped status endpoint, but this screen never polls or reconciles it on reconnect. It also sets the stage to `analyzing` after the POST resolves, potentially overwriting a fast completion. [Upload UI](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/Topic.tsx#L250-L325) · [Status route](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/api/src/routes/topic.routes.ts#L39-L55)

**Change:** retain the job ID, use socket events as an accelerator, and reconcile through REST with bounded polling and a recoverable timeout. Match updates by topic and file ID. Prevent an older response from replacing a newer terminal state.

**Done when:** a browser test completes an upload with the socket disconnected and a second test delivers completion before the POST settles. Both reach Review once. A failed or unavailable job gets an explicit retry/failure state rather than an endless spinner.

### PP-02 · P1 · UI: “Pin the gaps” keeps choosing the first gap

**Reproduced in Chromium:** two successive Pin the Gaps selections saved two flags for the same key point instead of advancing. Every tap uses `pendingGaps[0]`. Creating a flag refreshes places/dashboard but does not consume a gap, and the API returns the latest explanation's missed points without accounting for pins already on the place. The prompt and badge can remain on the first item while users add duplicate flags. [Gap selection and mutation](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/PlaceView.tsx#L49-L129) · [Server gaps](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/api/src/services/topic.service.ts#L208-L223)

**Change:** derive the remaining list from the selected place's existing links to the current topic; advance only after a successful save and prevent duplicate submissions while pending. Define whether a point may intentionally appear in different places.

**Done when:** two missed key points create two distinct linked pins, survive reload, and show completion. A failed request keeps the same gap available; a rapid double-tap does not create duplicate pins accidentally.

### PP-03 · P1 · UI/API: “Discard” leaves a saved topic

**Reproduced in Chromium:** after clicking Discard and reloading, the topic and original attachment remained. Upload creates a normal topic before review. The Discard button only resets component state. The error handler also does not remove the placeholder after an upload failure. This conflicts with the UI claim that nothing is saved until review, and repeated attempts can clutter the user's topic list. [Pre-review topic creation](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/Topic.tsx#L94-L98) · [Upload and save](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/Topic.tsx#L297-L349) · [Discard](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/Topic.tsx#L403-L415)

**Change:** give extracted material a temporary draft lifecycle distinct from saved topics. Support cleanup on discard and expiry, plus deliberate retry for failed ingestion. Keep review copy explicit about what's persisted.

**Done when:** discard, invalid upload, and an abandoned browser session leave no visible placeholder topic; the successful Save path is idempotent and creates exactly one topic.

## Next pass

### PP-04 · P2 · UI/data: background data refresh can erase an unsaved edit

**Reproduced in Chromium:** removing an attachment reverted an unsaved title to the original. TopicDetail reinitializes all fields and clears the dirty state on any changed topic response. Removing a file explicitly refreshes that same query. When its returned file list changes, an unsaved title, notes, or key-point edit can disappear along with the enabled Save button. [Editor hydration and file mutation](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/TopicDetail.tsx#L19-L71)

**Change:** separate the active edit buffer from the server snapshot; only initialize from the server when entering a topic or confirming an intentional reset. Present a conflict cue for concurrent changes.

**Done when:** start a title/notes edit, remove an attachment, and wait for its list to refresh. The unsaved text and Save button remain. Switching topics must still load the correct values.

### PP-05 · P2 · Worker/ops: a retry looks like a final failure; API readiness is not worker readiness

**Source-confirmed.** BullMQ retries extraction three times, but the processor already publishes `file:error` on each failed attempt and the UI exits the progress screen. Also, the production API health probe checks DB and Redis, not whether the separate worker is accepting work. [Retry policy](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/api/src/queues/queues.ts#L17-L41) · [Error publication](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/api/src/queues/extractionProcessor.ts#L66-L83) · [Readiness/deploy](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/compose.production.yml#L62-L88)

**Change:** distinguish retryable errors from terminal job failures; surface worker health and a bounded “delayed” state for queued work. A stale/paused worker should not present a normal-looking wait forever.

**Done when:** in a disposable worker integration test, one transient provider failure shows retrying then review, an exhausted retry policy shows one terminal message, and a stopped worker surfaces a clear delayed/unavailable state instead of promising progress.

### PP-06 · P2 · Product trust: mock extraction is presented as analysis of the upload

**Source-confirmed.** Mock extraction chooses canned content by filename and byte length, but the review screen says “Extracted” without distinguishing sample output. Mock judging likewise uses keyword matching while the AI wrapper indicates fallback only on an exception. This is useful for a demo but should not be presented as actual document understanding. [Mock provider](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/api/src/ai/mock.ts#L75-L115) · [Judge classification](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/api/src/ai/index.ts#L11-L30) · [Review copy](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/Topic.tsx#L351-L368)

**Change:** carry the result mode through REST and socket responses (`live`, `sample`, `heuristic`, or an equivalent contract); label canned output and degraded grading in the UI.

**Done when:** the no-key flow clearly says “sample output, not based on your upload” during review; a transient live judging failure shows heuristic grading; live analysis is distinguishable without consulting logs.

### PP-07 · P2 · UI accessibility: placing a pin depends on tapping the photo

**Source-confirmed.** Position placement is attached to a photo container's click coordinates. Existing pins have named buttons, but selecting a new position has no keyboard placement control in this flow; dragging existing pins is also turned off for reduced motion without a visible coordinate alternative. [Pixel-to-position handling](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/PlaceView.tsx#L108-L134) · [Photo and pin controls](https://github.com/jeevanhd/PINPOINT/blob/6ed2d5a20e2980657f386094028a34ce7b7c0259/apps/web/src/pages/PlaceView.tsx#L194-L244)

**Change:** add keyboard-accessible placement/move controls (e.g. position editing or a keyboard-driven marker), put focus into the confirmation form, and announce the result.

**Done when:** keyboard-only and reduced-motion users can add, move and remove a pin and complete a two-point recall using the same study flow.

## Suggested implementation order

1. PP-01 and PP-05: fix job status/reconnection and add a transport-failure browser regression to CI.
2. PP-03 and PP-04: fix draft lifecycle and unsaved state, then add a discard/reload test.
3. PP-02 and PP-07: verify gap progression and keyboard placement in one browser scenario.
4. PP-06: distinguish demo and live modes before recording a 90-second demo of upload → teach-back → two distinct pins → recall. Include a README test matrix that separates mocked, browser, and production-only checks.

**Résumé angle:** “Co-built Pinpoint, a study app that scores spoken explanations against key points and turns missed concepts into photo-based recall prompts. Contributed backend and PostgreSQL work, including a deployment fix for Prisma’s serverless runtime.” Add deployment/worker claims only for personally attributable work, and use a verified demo or CI link rather than invented usage or accuracy metrics.
