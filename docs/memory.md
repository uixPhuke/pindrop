# PinDrop: project memory

This is the durable handoff for future Codex sessions and contributors. Read it with [build-plan.md](build-plan.md) and [task.md](task.md) before starting work. Update it after every completed milestone using [rules.md](rules.md). The normative product, API, and UI contracts are [prd.md](prd.md), [architecture.md](architecture.md), and [design.md](design.md).

## Current Project Status

- **State:** Phase 0 and P1.1–P1.10 are complete. The workspace, Web/API scaffolds, CI, shared Zod schemas, MongoDB models, API middleware, owner authentication, project management, review links, owner pin triage, owner replies, and guest feedback endpoints exist. Widget UI and Docker deployment have not been implemented.
- **Working name:** PinDrop. It is a placeholder and may be renamed consistently before implementation.
- **MVP target:** Self-hosted staging-site widget and owner dashboard with no-login review links, anchored pins, replies, triage statuses, deep-link jump-back, and bounded technical context.
- **Documentation present:** Root `README.md` plus `docs/prd.md`, `docs/architecture.md`, `docs/design.md`, `docs/rules.md`, `docs/task.md`, `docs/build-plan.md`, and this file.
- **Next executable step:** P1.11 API security regression suite in [task.md](task.md).

## Locked Architectural Decisions

| Decision | Rationale |
| --- | --- |
| pnpm monorepo: Next.js App Router Web, Express/Mongoose API, Vanilla TypeScript Vite IIFE Widget, shared Zod package | Keeps browser widget small and gives one typed request/response contract. |
| Web public origin serves dashboard, `/widget.js`, and `/api/v1` rewrite to internal API | Simplifies self-hosting, script setup, and same-origin owner cookie handling. |
| One bootstrap owner account in v1; later registration closed | Meets small-team MVP without premature invitation and permission design. |
| Public key identifies a project; random review token authorizes guest read/write for that project | A copied embed tag cannot expose feedback; links can expire and be revoked. |
| `allowedDomains` contains exact origins, despite its name | Prevents broad suffix/wildcard grants and supports staging ports. |
| Review tokens are SHA-256 hashed at rest and raw values are returned once | Limits damage from a database read; a new token is required for dashboard jump-back. |
| Widget stores token in memory and same-tab sessionStorage, then removes it from the visible URL | Allows navigation within a review session while reducing accidental URL sharing. |
| Widget UI uses a closed Shadow DOM and no host CSS changes | Protects host and widget styles from each other. |
| Anchor uses unique selector, relative element offsets, and document-coordinate fallback | Keeps pins useful after layout movement and labels uncertain positions. |
| Comments are bounded plain text; console errors are previewed, capped, and clearable | Reduces XSS and accidental sensitive-data collection. |
| MongoDB single-node replica set in Compose | Supports atomic pin/first-reply and reply-count transactions in self-hosted v1. |
| Project deletion is archive-only in v1; guest writes reject archived projects | Preserves review history while giving owners a reversible project state. |
| No screenshots, real-time sockets, team accounts, notifications, or integrations in v1 | Keeps the first release implementable and aligned with the core review flow. |

## Key Conventions and Gotchas

- The planning documents cross-reference each other. Keep them synchronized when a decision changes; [architecture.md](architecture.md) controls API shape, [design.md](design.md) controls visible interaction, [prd.md](prd.md) controls scope and acceptance, and [build-plan.md](build-plan.md) controls milestone sequencing.
- `publicKey` is safe to embed in HTML. `reviewToken` and JWT secrets are not. Raw review tokens must never be logged or saved in project records; existing links show metadata only.
- Browser CORS preflight cannot read a custom header's **value**. The widget request URL must carry the public project key for project-specific preflight handling; the bearer token remains in the Authorization header.
- The term `allowedDomains` means exact serialized origins (`scheme://host[:port]`). No wildcard domains, `null` origin, or path values. The canonical project site URL's origin must appear in that set.
- A pin's stored `pageUrl` is origin + pathname. Query parameters and fragments, especially `pindrop_token`, are excluded. Page matching and list access use this normalized key.
- A dashboard **Open on site** action issues a fresh 14-day link because token hashes cannot be reversed. The action must disclose that it creates a new bearer capability.
- The widget's closed Shadow DOM does not make the token private from other scripts running on the staging origin; use trusted staging sites and a no-referrer policy.
- The shared package has seven schema tests and the API has fourteen integration/unit tests, including the complete guest pin and reply flow. Web and widget test runners still execute zero cases until their planned phases.
- API tests start a disposable local `mongod` single-node replica set when available. GitHub CI starts `mongo:8.0` and supplies `PINDROP_TEST_MONGODB_URI`; the fixture initiates the replica set. A plain standalone MongoDB server cannot verify the planned transactions.
- Mongoose models use `strict: true`; `strict: 'throw'` interfered with Mongoose 9 transaction rollback bookkeeping for nested documents. Shared/API Zod schemas reject unknown write fields before persistence.
- API errors use one JSON envelope with a generated request ID. Validation detail text is fixed by issue category, so rejected values and arbitrary unknown field names are not echoed. Rate-limit keys are SHA-256 hashes in bounded process memory; multi-replica deployment still requires a shared limiter.
- Root `pnpm typecheck` and `pnpm test` build `@pindrop/shared` first because its package exports point to generated `dist` files. This order matters on clean checkouts; package-only API commands assume Shared has been built.
- Owner authentication uses Argon2id hashes and 7-day HS256 JWTs in HttpOnly, SameSite=Lax cookies (Secure under production HTTPS). A unique fixed `bootstrapKey` index prevents a second owner during concurrent registration. JWT logout clears the browser cookie; as a stateless session, a copied token remains valid until expiry unless `JWT_SECRET` is rotated.
- Project list cursors encode the last project’s `createdAt` and `_id` for newest-first ordering. Project views count open pins with a scoped aggregate; token records are never serialized in project responses.
- Review-link creation stores only SHA-256 token hashes, returns the 32-byte base64url token once, and enforces the 20-active-link cap atomically per project. Revocation is idempotent; creation prunes token metadata expired or revoked more than 90 days ago. The same per-owner write limiter covers project and review-link mutations.
- Owner pin lists use newest-first `createdAt`/`_id` cursors, optional status, device, and query-free path-prefix filters, and a first-reply preview aggregate. Detail responses expose the full stored context and chronological replies. Status changes are reversible, and archive does not hide owner history.
- Pin plus first reply creation and later owner reply plus `replyCount` updates use MongoDB transactions. The first-reply helper expects a validated input and an already authorized project; the guest route verifies token, origin, and page before calling it. Owner replies use the `Owner` display label because the v1 user model has no display name; archived projects retain owner discussion access.
- Widget preflight resolves `?key=pk_...` and only grants exact `allowedDomains` origins, `GET`/`POST`, and `Authorization`/`Content-Type`; it never allows credentials. Actual requests repeat the origin check and require a valid bearer review token. Owner cookies and `pindrop_token` query values cannot authorize the widget API. The guest middleware supplies project and token IDs to widget handlers without returning a raw token or hash.
- Guest pin list/detail and replies are constrained by project and canonical origin + pathname. The API rejects a submitted page origin different from the request Origin, stores no query or fragment in page keys, and normalizes path segments with the URL parser. Guest bootstrap records `lastWidgetSeenAt` after successful authorization. Reads are limited to 120/IP+project/minute and writes to 20/token+IP/hour in process memory.
- The test replica-set fixture gives each test file a unique database when CI supplies one external MongoDB server, preventing parallel test data collisions.
- Phase 0 uses Next.js 16.5.3 with webpack for dev/build because Turbopack's CSS worker could not bind a local process port in the development sandbox. Tailwind CSS 4.3.5 uses `postcss.config.mjs` and `app/globals.css` rather than a required Tailwind config file. Revisit bundler choice only with a passing equivalent build.
- pnpm 11 requires an explicit build-script allowlist; `pnpm-workspace.yaml` allows `esbuild` for the API development tool. No blanket dependency-script approval is configured.

## Active Phase

**Phase 1 — Shared Schemas and API Core.** Phase 0 and P1.1–P1.10 are complete. Start P1.11 API security regression suite.

## Session Changelog

| Entry | Date | Milestone | Changes and verification | Next action |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-27 | Initial documentation scaffold | Created the six requested Markdown files with v1 scope, data/API/security contract, design, engineering rules, ordered tasks, and durable decisions. Verified file presence, cross-links, and absence of unfinished placeholders. No application code or tests were run. | Review open product/security choices, then begin P0.1. |
| 2 | 2026-12-27 | Repository README | Added a project landing page with planned workflow, architecture, scope, security model, contribution path, and an explicit pre-implementation status. Updated memory; Phase 0 tasks remain open. Verified local documentation links and README claims against the six planning documents. | Begin P0.1 workspace setup. |
| 3 | 2026-12-27 | Build execution plan | Added `docs/build-plan.md` with dependencies, phase demonstrations, verification layers, risk controls, and release gate. Reordered widget tasks so submission follows selector, geometry, and context capture; aligned README and checklist. Verified seven-doc cross-links, README links, 41 unique task IDs, and `git diff --check`. No application code or tests were run. | Begin P0.1 workspace setup. |
| 4 | 2026-12-27 | Phase 0 local scaffold (P0.1–P0.3) | Created workspace manifests/lockfile, strict TS/ESLint scripts, Next.js/Tailwind placeholder, Express liveness route, and CI workflow. `CI=true pnpm install --frozen-lockfile --offline`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (0 test cases), and `pnpm build` passed. Local HTTP checks returned the Web page and `{ status: 'ok' }` directly and through the Web rewrite. An injected type error made typecheck fail, then was removed. Remote CI verification is pending. | Confirm P0.4 CI, then begin P1.1. |
| 5 | 2026-12-27 | Phase 0 complete (P0.4) | GitHub Actions run [52147825089](https://github.com/uixPhuke/pindrop/actions/runs/52147825089) passed on commit `ac10a6a`: frozen install, typecheck, lint, test, and build. Local injected type error previously failed typecheck as intended. No widget bundle exists yet, so the gzip gate remains scheduled for P3.1. | Begin P1.1 shared schemas. |
| 6 | 2026-12-27 | Shared schemas (P1.1) | Added pinned Zod 4.6.7 schemas for auth, projects, review links, pins, replies, pagination, health, and API errors, with inferred types and seven valid/invalid payload tests. `CI=true pnpm install --frozen-lockfile --offline`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` passed; the shared runtime export resolved from the API package. | Begin P1.2 MongoDB models and test replica set. |
| 7 | 2026-12-27 | MongoDB core (P1.2) | Added API environment validation, MongoDB connection/readiness functions, full User/Project/Pin/Reply Mongoose schemas and indexes, and an isolated replica-set test fixture. Added CI MongoDB container for integration tests. `CI=true pnpm install --frozen-lockfile --offline`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, and `pnpm test` passed locally (7 shared and 2 API tests); transaction commit and rollback succeeded. [GitHub CI run 52150831655](https://github.com/uixPhuke/pindrop/actions/runs/52150831655) passed on `31a8d85`, including the MongoDB fixture. | Begin P1.3 middleware. |
| 8 | 2026-12-28 | API middleware (P1.3) | Added generated request IDs, Helmet and 64 KB JSON parsing, reusable Zod validation, bounded hashed-key rate limiting, typed API errors, centralized error handling, and HTTP tests. Local frozen install, typecheck, lint, build, and test passed (7 shared and 6 API tests). Malformed/oversized JSON, unknown routes, readiness, validation privacy, server failures, rate limits, and `Retry-After` were exercised. Initial clean CI failed because typecheck imported unbuilt Shared declarations; root typecheck/test now build Shared first. [Corrected CI run 52224649516](https://github.com/uixPhuke/pindrop/actions/runs/52224649516) passed. | Begin P1.4 owner authentication. |
| 9 | 2026-12-28 | Owner authentication (P1.4) | Added first-owner registration with a unique bootstrap marker, Argon2id password hashing, signed 7-day JWT cookies, login/me/logout routes, same-origin mutation checks, and a shared auth attempt limiter. Local frozen install, typecheck, lint, build, and test passed (7 shared and 8 API tests), including concurrent registration, expired/tampered tokens, cookie flags, wrong credentials, origin rejection, and logout. [GitHub CI run 52225914598](https://github.com/uixPhuke/pindrop/actions/runs/52225914598) passed on `c89bc30`. | Begin P1.5 project CRUD. |
| 10 | 2026-12-28 | Project management (P1.5) | Added owner-scoped project create/list/detail/patch routes, exact allowed-origin normalization, site-origin validation on create and merged updates, opaque newest-first cursors, open-pin aggregation, reversible archive, and per-owner write limiting. Frozen offline install, typecheck, lint, build, and test passed (7 shared and 9 API tests). HTTP integration covers bad input, origin/auth failures, cross-owner 404, cursors, counts, archive, and 429 response. | Begin P1.6 review-link lifecycle. |
| 11 | 2026-12-28 | Review-link lifecycle (P1.6) | Added owner-scoped list/create/revoke routes, 32-byte random review tokens hashed with SHA-256 at rest, 1–30 day expiry, atomic 20-active-link cap, 90-day stale metadata pruning, idempotent revocation, and project-site review URL generation. Shared the 120/min owner write limiter across project and link mutations. Frozen offline install, typecheck, lint, build, and test passed locally (7 shared and 10 API tests); HTTP integration covers concurrent cap, expiry, pruning, auth/origin/ownership, and archived-project behavior. [GitHub CI run 52228520950](https://github.com/uixPhuke/pindrop/actions/runs/52228520950) passed on `5084aad`. | Begin P1.7 owner pin queries and status changes. |
| 12 | 2026-12-28 | Owner pin triage (P1.7) | Added owner-scoped pin list/detail/status routes, newest-first stable cursor pagination, page-path/status/device filters, first-reply previews, full detail context and chronological replies, and reversible status updates. Aligned MongoDB indexes and permitted empty selectors for coordinate fallback. Frozen offline install, typecheck, lint, build, and test passed locally (7 shared and 11 API tests); HTTP integration covers filters, cursor ties, ownership, validation, origin checks, response privacy, and status transitions. [GitHub CI run 52229354940](https://github.com/uixPhuke/pindrop/actions/runs/52229354940) passed on `e56db49`. | Begin P1.8 reply transactions. |
| 13 | 2026-12-28 | Reply transactions (P1.8) | Added owner reply route and service with plain-text normalization, owner attribution, and transactional `replyCount` increment. Added reusable pin/first-reply transaction helper for P1.10. Local frozen offline install, typecheck, lint, build, and test passed (7 shared and 12 API tests); MongoDB integration covers first-reply rollback, missing-pin orphan rollback, chronology, concurrent replies, auth/origin/ownership, and archived owner follow-up. [GitHub CI run 52237560349](https://github.com/uixPhuke/pindrop/actions/runs/52237560349) passed on `e03aec6`. | Begin P1.9 guest authorization and CORS. |
| 14 | 2026-12-28 | Guest authorization and CORS (P1.9) | Added project-key CORS preflight, exact-origin checks, bearer review-token validation, archived-project rejection, and a scoped guest context for future widget endpoints. Local frozen offline install, typecheck, lint, build, and test passed (7 shared and 13 API tests). Integration covers allowed/disallowed preflight, methods/headers, no credentials, missing Origin, invalid/expired/revoked/cross-project tokens, query-token rejection, and owner-cookie fallback rejection. [GitHub CI run 52309924756](https://github.com/uixPhuke/pindrop/actions/runs/52309924756) passed on `6bad643`. | Begin P1.10 guest feedback endpoints. |
| 15 | 2026-12-28 | Guest feedback endpoints (P1.10) | Added widget bootstrap, page scoped pin list/detail, transactional pin plus first reply creation, transactional guest replies, page-origin enforcement, and read/write rate limits. Local frozen offline install, typecheck, lint, build, and test passed (7 shared and 14 API tests). MongoDB HTTP integration covers URL normalization, pagination, page/project isolation, context bounds, first reply, reply count, auth/CORS, and rate limiting. [GitHub CI run 52312493345](https://github.com/uixPhuke/pindrop/actions/runs/52312493345) passed on `a3c7037`. | Begin P1.11 API security regression suite. |

For future entries, record the phase/task IDs, files or API behavior changed, exact commands and results, decisions made, unresolved risks, and the next task. Append rows; do not rewrite past entries to imply work that was not done.

## Review choices before first implementation

These are reviewable defaults already specified consistently across the docs, not missing design inputs:

1. **Single owner account:** v1 has one bootstrap user rather than team invitations. Multi-user support is on the roadmap.
2. **Review-token lifetime:** 14 days by default, configurable from 1 to 30 days; opening a pin from the dashboard creates a new link.
3. **Guest visibility:** A valid project token can read all pins on the requested page and reply; guests cannot change status.
4. **Technical context:** Recent `console.error` text is attached to pins unless the reviewer clears it; there are no screenshots in v1.
5. **Hosting shape:** One public Web origin proxies the API and serves the widget; production expects an operator-managed HTTPS reverse proxy.

If any choice changes, revise [prd.md](prd.md), [architecture.md](architecture.md), [design.md](design.md), [task.md](task.md), and this memory before coding the affected feature.

## Related documents

- [prd.md](prd.md): vision, flows, scope, acceptance.
- [architecture.md](architecture.md): data model, API, security, deployment.
- [design.md](design.md): UI states and accessibility.
- [rules.md](rules.md): contributor rules and completion gate.
- [task.md](task.md): ordered implementation checklist.
- [build-plan.md](build-plan.md): dependencies, milestones, and release gate.
