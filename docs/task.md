# PinDrop: ordered v1 implementation tasks

This is the implementation checklist for the MVP in [prd.md](prd.md). Follow the dependency and release plan in [build-plan.md](build-plan.md); tasks within each phase are sequenced by prerequisites. Each checkbox represents a focused coding session with a concrete artifact and verification target. The completion gate is in [rules.md](rules.md). Update this checklist and [memory.md](memory.md) after each completed milestone. The planning documents and README preceded implementation; a minimal Phase 0 Web/API scaffold now exists.

## Phase 0 — Repo and tooling setup

- [x] **P0.1 Create the workspace.** The Git repository and `main` remote already exist. Create `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, root `.gitignore`, and package manifests for `apps/web`, `apps/api`, `packages/widget`, and `packages/shared`. Verify `pnpm install --frozen-lockfile` resolves local workspace imports and `git status` excludes `.env`, `node_modules`, and build outputs.
- [x] **P0.2 Configure TypeScript and quality scripts.** Create root `tsconfig.base.json`, per-package `tsconfig.json`, ESLint configuration, and root `typecheck`, `lint`, `test`, and `build` scripts. Verify `strict: true`, no `any`, and all four commands run on empty package scaffolds.
- [x] **P0.3 Scaffold Web and API entry points.** Create `apps/web/app/layout.tsx`, `apps/web/app/page.tsx`, `apps/web/next.config.ts`, `apps/web/app/globals.css`, `apps/web/postcss.config.mjs`, `apps/api/src/server.ts`, and `apps/api/src/app.ts`. Verify local Web serves a page, API serves `GET /api/v1/health/live`, and Web rewrites `/api/v1/health/live` to API as defined in [architecture.md](architecture.md). Tailwind CSS v4 uses its PostCSS plugin and CSS entry point rather than a required `tailwind.config.ts`.
- [x] **P0.4 Establish CI baseline.** Add `.github/workflows/ci.yml` to run frozen install, typecheck, lint, test, and build. Verify a clean branch passes and an intentionally failing typecheck fails CI. Add the widget gzip check in P3.1 when a bundle exists.

**Phase 0 exit:** A clean checkout installs and passes all existing quality commands in CI; Web and API health routes respond through the planned public path. See [build-plan.md](build-plan.md) for evidence to record.

## Phase 1 — Shared schemas and API core

- [x] **P1.1 Define shared primitives and transport schemas.** Add `packages/shared/src/{constants,auth,project,pin,reply,error,pagination}.ts` and `index.ts` with Zod schemas and inferred types for every request, response, status, anchor, and error in [architecture.md](architecture.md). Verify valid/invalid payload tests in `packages/shared/test/` and reject unknown write fields.
- [x] **P1.2 Validate environment and connect MongoDB.** Add `apps/api/src/config/env.ts`, `db.ts`, `apps/api/src/models/{User,Project,Pin,Reply}.ts`, and an isolated test replica-set fixture under `apps/api/test/`. Verify bad production env fails startup, database readiness tracks connection state, transactions are available, and index creation succeeds against the test database.
- [x] **P1.3 Add API middleware and error envelope.** Create `apps/api/src/middleware/{requestId,validate,errorHandler,rateLimit}.ts` and typed errors in `apps/api/src/lib/errors.ts`. Verify malformed JSON, Zod failures, unknown routes, rate-limit responses, and `X-Request-Id` match the documented envelope.
- [x] **P1.4 Implement bootstrap owner authentication.** Create `apps/api/src/routes/auth.ts`, `controllers/authController.ts`, `services/authService.ts`, and JWT/cookie helpers. Implement `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` under `/api/v1`; verify concurrent first registration yields one owner, password hashing, secure cookie settings, Origin check, wrong-password behavior, and logout.
- [x] **P1.5 Implement project CRUD and ownership.** Add `routes/projects.ts`, `controllers/projectController.ts`, and `services/projectService.ts` for `GET/POST /projects`, `GET/PATCH /projects/:projectId`, and archive/unarchive. Verify exact-origin normalization, site-origin inclusion, pagination, cross-owner denial, and archived-list behavior. Include `openPinCount` in project views as an aggregate.
- [x] **P1.6 Implement review-link lifecycle.** Add `routes/reviewLinks.ts`, `controllers/reviewLinkController.ts`, and `services/reviewLinkService.ts` for `GET/POST /projects/:projectId/review-links` and `DELETE /projects/:projectId/review-links/:linkId`. Verify token randomness, SHA-256 storage, once-only raw-token response, 1–30 day expiry, 20-active-link cap, revocation, and review URL construction.
- [ ] **P1.7 Implement owner pin queries and status.** Add `routes/ownerPins.ts`, `controllers/ownerPinController.ts`, and `services/pinService.ts` for `GET /projects/:projectId/pins`, `GET /projects/:projectId/pins/:pinId`, and `PATCH /projects/:projectId/pins/:pinId`. Verify status, page-path-prefix and device filters, cursor ordering, project ownership, and status transitions.
- [ ] **P1.8 Implement reply transactions.** Add `services/replyService.ts` and `POST /projects/:projectId/pins/:pinId/replies`; create first-reply transaction support in `pinService.ts`. Verify chronological replies, `replyCount`, rollback on a failed transaction, plain-text normalization, and owner attribution.
- [ ] **P1.9 Implement guest authorization and CORS.** Add `middleware/guestAuth.ts` and project-scoped CORS handling for `/widget/*` using the public key in each widget request query. Verify preflight, allowed/disallowed origins, invalid/expired/revoked tokens, archived projects, and no owner-cookie fallback.
- [ ] **P1.10 Implement guest feedback endpoints.** Add `routes/widget.ts` and `controllers/widgetController.ts` for `GET /widget/bootstrap`, `GET/POST /widget/pins`, `GET /widget/pins/:pinId`, and `POST /widget/pins/:pinId/replies`. Verify page URL normalization, page/project isolation, context bounds, first-reply transaction, and guest write rate limit.
- [ ] **P1.11 Run API security regression suite.** Add integration cases under `apps/api/test/` for cross-project IDs, spoofed page URLs, XSS payloads, missing Origin, token logging redaction, registration closure, and all documented error codes. Verify `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm build` pass.

**Phase 1 exit:** The documented API contract passes integration and security tests against the isolated replica set, including the complete guest pin → reply path. No dashboard or widget UI is required for this gate.

## Phase 2 — Dashboard Web app

- [ ] **P2.1 Build theme, shell, and shared components.** Add `apps/web/app/globals.css`, `components/{AppShell,Button,Field,Dialog,StatusBadge}.tsx`, and theme tokens matching [design.md](design.md). Verify light/dark contrast, responsive navigation, skip link, keyboard focus, and no inaccessible icon-only controls.
- [ ] **P2.2 Build auth screens and session handling.** Add `app/register/page.tsx`, `app/login/page.tsx`, `lib/api.ts`, and protected dashboard layout. Wire `/auth/register`, `/auth/login`, `/auth/me`, and `/auth/logout`; verify first-run flow, closed registration state, invalid credentials, session expiry, and safe return URL.
- [ ] **P2.3 Build projects list and form.** Add `app/projects/page.tsx`, `app/projects/new/page.tsx`, and `components/ProjectForm.tsx`; wire `GET/POST /projects`. Verify name/site/allowed-origin errors, empty state, open-pin counts, pagination, and mobile layout.
- [ ] **P2.4 Build project setup detail.** Add `app/projects/[projectId]/page.tsx`, `components/EmbedSnippetDialog.tsx`, and project editing controls; wire `GET/PATCH /projects/:projectId`. Verify script URL/key copy, CSP guidance, connected state from `lastWidgetSeenAt`, archive/unarchive, and origin editing.
- [ ] **P2.5 Build review-link management.** Add `components/ReviewLinkDialog.tsx` and `ReviewLinkList.tsx`; wire `GET/POST/DELETE /projects/:projectId/review-links`. Verify raw link appears only after creation, expiry label, copy action, revocation confirmation, and no token leakage in existing rows.
- [ ] **P2.6 Build feedback List and Kanban.** Add `app/projects/[projectId]/feedback/page.tsx`, `components/{FeedbackFilters,FeedbackList,FeedbackBoard}.tsx`; wire `GET /projects/:projectId/pins`. Verify page path/status/device filters, cursor pagination, empty state, view toggle, and mobile keyboard operation.
- [ ] **P2.7 Build pin detail panel and owner actions.** Add `components/PinDetailPanel.tsx`; wire owner pin detail, `PATCH` status, and `POST` reply endpoints. Verify metadata badges, plain-text rendering, reply chronology, preserved filter/scroll state, focus return, and errors.
- [ ] **P2.8 Build dashboard deep-link action.** Add `lib/deepLink.ts` and **Open on site** to `PinDetailPanel.tsx`; create a fresh review link via `POST /projects/:projectId/review-links` and construct the URL. Verify encoded params, default 14-day expiry disclosure, popup-blocked copy fallback, and no raw-token persistence in dashboard storage.

**Phase 2 exit:** An owner can register, create a project and review link, inspect seeded feedback, change status, reply, and generate an outbound deep link through the dashboard. The target widget behavior follows in Phases 3–4.

## Phase 3 — Embeddable Shadow DOM widget

- [ ] **P3.1 Configure single-file bundle and Web delivery.** Add `packages/widget/vite.config.ts`, `src/index.ts`, and Web build-copy script. Verify an async script tag with `data-pindrop-key` mounts once, `/widget.js` serves from Web, the bundle is one IIFE file, and gzip size is below 25 KB.
- [ ] **P3.2 Build widget shell and design tokens.** Add `packages/widget/src/{mount,styles,components/Launcher}.ts`; create closed Shadow DOM root, light/dark tokens, placement option, loading/ready/unavailable states. Verify no host CSS changes and correct 320 px/safe-area layout.
- [ ] **P3.3 Implement guest session bootstrap.** Add `packages/widget/src/{config,session,apiClient}.ts`; read `pindrop_token`, keep it in memory/same-tab sessionStorage, strip it from visible URL, and call `GET /widget/bootstrap`. Verify missing/expired/revoked token states, exact origin/API base, and no token in logs.
- [ ] **P3.4 Implement Comment Mode targeting.** Add `packages/widget/src/{commentMode,highlight}.ts`; pointer/touch targeting and keyboard element selection with `Escape` teardown. Verify no host-element mutation, no click interception while idle, and focus behavior in [design.md](design.md).
- [ ] **P3.5 Implement the composer UI and draft state.** Add `packages/widget/src/components/Composer.ts` and draft state in `src/mount.ts`. Verify display-name/message validation, cancel, focus trapping/return, and unsent text preservation. P4.4 connects submission and log preview after P4.3 implements capture.
- [ ] **P3.6 Build the guest thread and pin list.** Add `packages/widget/src/components/{ThreadDrawer,PinList}.ts` and `src/pins.ts`; wire guest pin list/detail/reply endpoints using API-seeded fixture pins. Verify page scope, reply chronology, responsive drawer, and keyboard/touch operation. On-page anchored badges follow in P4.2.
- [ ] **P3.7 Enforce baseline teardown and bundle budget.** Add `packages/widget/test/teardown.test.ts` and a host fixture. Verify repeated mount/destroy leaves no current listeners, observers, timers, DOM host, or host style changes; measure and record gzip bytes under 25 KB. Extend teardown tests for the console wrapper in P4.3.

**Phase 3 exit:** A valid review link bootstraps the isolated widget, lists seeded pins, opens threads, and submits a reply; Comment Mode and the composer work as UI states. New anchored-pin submission follows in Phase 4.

## Phase 4 — Deep linking and context capture

- [ ] **P4.1 Implement stable selector generation.** Add `packages/widget/src/anchor/selector.ts` and unit tests for priority, uniqueness, escaping, dynamic-class rejection, sensitive controls, and 512-character cap. Verify selectors resolve to the original element when possible.
- [ ] **P4.2 Implement coordinates and on-page badges.** Add `packages/widget/src/anchor/geometry.ts` and `src/components/PinBadge.ts`; test relative click offsets, document coordinate capture, resize/scroll repositioning, numbered status badges, missing target fallback, and approximate marker labels.
- [ ] **P4.3 Implement bounded environment capture.** Add `packages/widget/src/context/{consoleErrors,device,page}.ts`; wrap/restore `console.error`, capture up to 10 text entries, sanitize obvious credential patterns, and collect canonical URL, viewport, and browser/device. Verify no objects, stacks, DOM text, form values, tokens, or query params are stored; extend teardown tests for the wrapper.
- [ ] **P4.4 Connect pin submission and retry.** Add `packages/widget/src/submitPin.ts`; wire `POST /widget/pins` to the P3.5 composer with selector, geometry, and context from P4.1–P4.3. Verify first reply, clearable error preview, offline draft preservation, retry, and immediate badge placement.
- [ ] **P4.5 Complete widget deep-link jump.** Add `packages/widget/src/deepLink.ts`; handle `pindrop_pin`, load authorized pin, scroll/highlight/open thread, mismatch notice, and changed DOM fallback. Verify with real fixture routes and retained unrelated URL query params.
- [ ] **P4.6 Cross-app end-to-end review.** Add a staging fixture and E2E tests under `e2e/` covering owner setup → review link → guest pin/reply → owner triage → deep-link jump, plus expired link, disallowed origin, mobile, keyboard, and offline retry. Verify the full [rules.md](rules.md) gate.

**Phase 4 exit:** A client can create a pinned comment on a real staging fixture, the owner can triage it, and the deep link returns to the correct anchor or an explicitly approximate fallback. Full cross-app and accessibility checks pass.

## Phase 5 — Docker self-hosting, docs, and open-source polish

- [ ] **P5.1 Build production containers.** Add `docker/{web,api}.Dockerfile` with multi-stage frozen pnpm builds. Verify reproducible builds, runtime-only artifacts, non-root processes, and `widget.js` availability.
- [ ] **P5.2 Add Compose and persistent MongoDB.** Add `docker-compose.yml` and `docker/mongo-init.js` or equivalent single-node replica-set initialization, with healthchecks and a named MongoDB volume. Verify API readiness, pin transaction, restart persistence, and no public database port.
- [ ] **P5.3 Define environment and proxy example.** Add `.env.example` and `docker/reverse-proxy.example.conf`. Verify each variable in [architecture.md](architecture.md) is documented, production refuses weak secrets or HTTP `APP_ORIGIN`, and HTTPS forwarding/cookie behavior works.
- [ ] **P5.4 Finish open-source project docs.** Update the existing planning-stage `README.md` into tested install and usage instructions; add `CONTRIBUTING.md` and MIT `LICENSE`. Document local dev, embed, link security, CSP, backups, tests, issue/PR workflow, and no paid-vendor dependency. Verify commands against a clean checkout.
- [ ] **P5.5 Release verification and documentation sync.** Run CI gate, API security suite, full manual checklist, accessibility checks, production gzip check, and clean Compose startup. Record commands/results, final decisions, and known limits in [memory.md](memory.md); update this checklist and any changed contracts in the other docs. Only then mark v1 ready for a release tag.

**Phase 5 exit:** A clean machine can deploy the documented stack, create and review a pin, restart without data loss, and pass the release gate. The license and contributor instructions are present before a v1 tag.

## Related documents

- [prd.md](prd.md): product definition and v1 acceptance.
- [architecture.md](architecture.md): exact system, API, model, and deployment requirements.
- [design.md](design.md): screen and widget behavior.
- [rules.md](rules.md): task completion gate and contributor conventions.
- [memory.md](memory.md): active phase and historical decisions.
- [build-plan.md](build-plan.md): dependencies, milestones, evidence, and release strategy.
