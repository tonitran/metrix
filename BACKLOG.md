# Backlog

Someday ideas — **not** to be built until moved into `TODO.md`.
How things work today lives in `CONTEXT.md`.

## Mobile access / hosting (shelved 2026-11-21)
Today: Vite dev-server plugin endpoints on `127.0.0.1`, no auth, POST overwrites whole files. Never expose that as-is.
- [ ] Simplest: private network (Tailscale/WireGuard) — nothing public, no app changes.
- [ ] Or tunnel + identity gate (Cloudflare Tunnel + Access) in front of the unchanged app.
- [ ] Public-ready prerequisites (any host): move endpoints from the Vite plugin to a real server (Express/Fastify) serving `vite build`; auth (bearer token or login); HTTPS; body-size cap; rate limiting; per-record validation; timestamped backups before overwrite; `/api/company-size` must not be an open Wikidata proxy.
- [ ] **AWS option** (~$0–5/mo at this scale):
  - Frontend: `vite build` → S3 (private) + CloudFront (HTTPS, OAC).
  - API: API Gateway (HTTP API) + Lambda — one handler per resource (GET/PUT), replaces the Vite plugin.
  - Storage: S3 JSON objects (closest to today's `data/*.json`; enable versioning = free backups) or DynamoDB (per-record writes instead of whole-file overwrites; better long-term).
  - Auth: Cognito user pool (JWT authorizer on API Gateway) for web + mobile; or a single-user secret token in a Lambda authorizer as a stopgap.
  - Guardrails: API Gateway throttling + payload limits, WAF rate rule optional, CloudWatch logs + a billing alarm, least-privilege IAM role per Lambda.
  - Infra as code (CDK or SAM) so it's reproducible; secrets in SSM/Secrets Manager.
  - Migration: one-time upload of `data/*.json`; frontend `fetch('/api/...')` points at the API base URL + sends the auth token.
  - Pairs with the public-repo item: data leaves git entirely.

## Multi-window sync (shelved 2026-11-22)
Problem: each view loads once and autosaves its whole copy (500 ms debounce), so with two windows open the last saver silently overwrites the other's edits.
- [ ] **Version check (no lost writes):** `jsonFileEndpoint` keeps a version per file (counter or content hash); GET returns it, POST sends `baseVersion` and gets `409` if stale → client refetches, re-applies its pending change, saves again.
- [ ] **Live push via Vite's HMR websocket:** after a successful save, `server.ws.send('data:changed', { file, version })`; clients listen with `import.meta.hot.on(...)` and refetch if the version is newer (works across browsers/devices on the dev server, no new deps).
- [ ] One shared hook `useSyncedJson(endpoint, fallback)` replacing the copy-pasted load/autosave in every view (App job apps, Practice, Behavioral, System Design, Strength, Rewards, Projects). Defer applying remote updates to the field being typed in until blur.
- [ ] Same-field edits: last write wins (acceptable); different records/fields never collide. Tests for version/409 logic and the hook's merge/deferral.
- [ ] Carries over to the AWS plan: DynamoDB conditional writes + API Gateway WebSockets.

## Markdown
- [ ] If notes outgrow the hand-written renderer (links, fenced code blocks, task lists, strikethrough), swap `renderMarkdown()` in `src/lib/markdown.js` for **markdown-it** with `html: false` (or marked + DOMPurify). Single entry point, so ~10-line change; keep the escape/XSS tests.

## Rewards
- [ ] Sources for the untracked tasks (Piano, Ear Training, Production, Japanese) so they're auto-credited too; then drop the manual "+ Add RP" field.
- [ ] Make prize costs editable in the shop.

## Sections still empty
- [ ] Music: Piano, Ear Training, Production
- [ ] Japanese: Kana, Textbook

## Job Apps
- [ ] Purge: optionally also ghost stale `Active` apps at later stages (currently only `Applied`).

## System Design
- [ ] More topics: caching, databases (sharding/replication/indexes), consistency & consensus, load balancing, rate limiting, CDN/storage, API design, observability, classic designs (URL shortener, feed, chat, ride-sharing).
- [ ] Spaced repetition: resurface Shaky questions after N days.

## Behavioral
- [ ] Option for duplicates to start blank (empty deep dive, "Not Started") instead of a full copy.
