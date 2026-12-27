# PinDrop: engineering rules

These rules apply to Codex and every contributor working from [task.md](task.md). Product requirements live in [prd.md](prd.md), API and deployment contracts in [architecture.md](architecture.md), and interaction details in [design.md](design.md). If implementation reveals a contract change, update the relevant documents in the same milestone before marking it complete.

## Language, packages, and boundaries

1. Use TypeScript with `strict: true` throughout `apps/web`, `apps/api`, `packages/widget`, and `packages/shared`. Do not introduce `any`, `@ts-ignore`, unchecked type assertions, or unvalidated casts at request boundaries. Model unknown input as `unknown` and narrow it with Zod.
2. Define cross-package API request, response, status, anchor, context, and error schemas once in `packages/shared`. Export inferred TypeScript types from those schemas. Keep server-only Mongoose models and secrets out of `packages/shared` and the widget bundle.
3. Keep package imports directional: Web, API, and Widget may import Shared; Shared imports no app package; Widget imports no Web or API module. Avoid circular dependencies and browser-incompatible shared imports.
4. Pin dependencies with the pnpm lockfile. Prefer standard browser/Node APIs and small maintained libraries. Changes that threaten the 25 KB gzip widget budget require measurement in the same task.
5. Make errors explicit and typed. Do not hide failed network or database operations, silently substitute success, or leak raw validation and database exceptions to clients.

## Widget constraints

- `packages/widget` uses Vanilla TypeScript and Vite to build one IIFE file. No React, Next.js runtime, large UI library, or heavy runtime dependency is allowed in the widget.
- Every visible widget element and style lives inside the closed Shadow DOM root. Do not add global CSS, mutate host element styles/classes for highlighting, or attach a stylesheet to the host document. The one widget host element may receive only layout-neutral positioning styles.
- Keep only the minimum global listeners needed by the current state. Register each listener, observer, timer, `requestAnimationFrame` callback, and `console.error` wrapper in a teardown registry. Reinitialization and `destroy()` must leave the host page as it was.
- Use the anchoring and deep-link rules in [architecture.md](architecture.md). Guard selector parsing, cap query work, throttle scroll/resize positioning, and avoid reading form values or DOM text.
- Preserve unsent drafts on API failure. Never put raw review tokens in logs, error messages, analytics, or persistent storage beyond same-tab `sessionStorage` specified in the architecture.
- Serve the widget from the self-hosted Web origin. Build and gzip-check it in CI; `apps/web/public/widget.js` is generated from the widget build and is never hand-edited.

## API and Web conventions

- Express routes use `router → validation middleware → controller → service → Mongoose model`. Controllers translate HTTP to service calls; services own authorization, transactions, and business rules. A centralized error handler maps typed errors to the documented envelope and status codes. One request-ID middleware runs before routes.
- Validate `params`, `query`, `headers`, and `body` with shared Zod schemas or API-only schemas where secrets/server settings are involved. Reject unknown write fields. Do not trust browser-side validation.
- Enforce owner project ownership and guest project/page/origin checks in service or reusable authorization middleware for every relevant route. Do not rely on UI hiding an action.
- Keep comments plain text. Normalize on input, escape on output, and never render user comments through `dangerouslySetInnerHTML` or equivalent HTML insertion.
- Use Mongoose indexes and MongoDB transactions specified in [architecture.md](architecture.md). Database migrations or data backfills must be documented before release; v1 initial schema can be established from an empty database.
- Use environment validation at startup. Do not commit `.env`, JWT secrets, database credentials, or raw review links. Log request IDs and sanitized operational events, with token, cookie, and Authorization redaction.
- Web accesses the API through the same-origin `/api/v1` path. Keep auth cookies HttpOnly; do not mirror JWTs into local storage or expose them to client components. Use server components for read-only dashboard data where appropriate and client components for forms and live interaction.
- Keep user-facing copy aligned with [design.md](design.md). Do not imply real-time updates, automatic screenshot capture, or multi-user accounts in v1.

## Task completion gate

A checkbox in [task.md](task.md) is complete only when its files and behavior are implemented, reviewed against the linked contracts, and the applicable verification passes. Record commands and results in the milestone's changelog entry in [memory.md](memory.md). If a check cannot run, record the reason and leave the checkbox open unless the task is purely documentation.

Minimum automated gate for a coding task:

```text
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

`pnpm test` runs relevant unit and integration suites; CI runs the full monorepo suites. Use focused tests during development, then run the gate before marking the task done. API endpoint tasks require an integration test with an isolated test database for success, validation failure, auth failure, and origin failure where applicable. Widget anchor/capture tasks require unit tests for selector and coordinate behavior. Web interaction tasks require component or route tests for meaningful state changes; avoid tests that only restate static markup. Run security regression tests for expired/revoked tokens, cross-project access, XSS, and rate limits after any auth or guest API change.

Manual smoke checklist for milestones that change UI, widget, or deployment:

1. Start the local stack or dev services and verify first-run registration and login as applicable.
2. On an allowed staging fixture, load a valid review link; place a pin, reload, reply, and verify the stored context and page scope.
3. Check missing/expired/revoked token and an origin outside `allowedDomains`; no feedback should be exposed.
4. In Comment Mode, test mouse, touch at 320 CSS px, keyboard navigation, `Escape`, focus return, and reduced motion.
5. Test a changed DOM anchor, deep-link jump-back, an offline submit/retry, and widget teardown with no leftover host styles or listeners.
6. For Compose changes, start from `.env.example`, check readiness, persistence after restart, and HTTPS proxy instructions.

The full checklist is run before v1 release; individual tasks run the relevant subset and record what was exercised. Measure the production widget gzip size after every widget dependency or bundle change and before release. Accessibility automation and manual keyboard testing are both required for UI milestones.

## Git and documentation discipline

- Use Conventional Commits: `type(scope): imperative summary`, for example `feat(widget): add anchored pin composer`, `fix(api): reject expired review tokens`, or `docs: define v1 API contract`. Common types are `feat`, `fix`, `docs`, `test`, `refactor`, `build`, and `chore`.
- Keep a focused task or tightly related set of tasks per commit. Do not commit generated build artifacts except the intentionally served `apps/web/public/widget.js` if the build pipeline requires it; prefer generating that file during build.
- After every completed milestone, update [task.md](task.md) checkboxes and [memory.md](memory.md) status, active phase, decisions, and session changelog in the same commit. If behavior changes, update [prd.md](prd.md), [architecture.md](architecture.md), and/or [design.md](design.md) in that commit too.
- Maintain README setup and CONTRIBUTING workflow as implementation advances. Keep the MIT `LICENSE` and dependency licenses compatible with redistribution. No paid-vendor dependency may be required for core v1 operation.

## Related documents

- [prd.md](prd.md): product behavior and acceptance criteria.
- [architecture.md](architecture.md): system, schema, API, and security contract.
- [design.md](design.md): visual and accessibility requirements.
- [task.md](task.md): milestone checklist.
- [build-plan.md](build-plan.md): dependencies and release strategy.
- [memory.md](memory.md): project decisions and changelog.
