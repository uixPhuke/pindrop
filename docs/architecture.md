# PinDrop: architecture and API contract

This document specifies v1 implementation. Product behavior is in [prd.md](prd.md); visual behavior is in [design.md](design.md). The API examples are representative JSON; the schemas in `packages/shared` are the executable validation source of truth once built.

## Repository layout and boundaries

```text
.
├── apps/
│   ├── web/                  # Next.js App Router, TypeScript, Tailwind, dashboard
│   │   └── public/widget.js  # copied Vite IIFE build artifact, never edited by hand
│   └── api/                  # Express, TypeScript, Mongoose, Zod, JWT
├── packages/
│   ├── shared/               # types, constants, Zod request/response schemas
│   └── widget/               # Vanilla TypeScript, Vite single-file IIFE, Shadow DOM
├── docker/                   # Dockerfiles and reverse-proxy example
├── docs/                     # product, engineering, build, and project-memory documents
├── docker-compose.yml
├── .env.example
├── pnpm-workspace.yaml
├── package.json
├── README.md
├── CONTRIBUTING.md
└── LICENSE                   # MIT
```

`apps/web` owns the same-origin browser entry point at `APP_ORIGIN`: dashboard routes, static `/widget.js`, and a `/api/v1/:path*` rewrite to `http://api:4000/api/v1/:path*` inside Compose. The browser never needs the internal API hostname. `apps/api` owns authentication, validation, authorization, persistence, and rate limits. `packages/shared` has browser-safe types and Zod schemas only; it must not import server modules. The widget is framework-free and has no dependency on dashboard JavaScript.

## Data and request flow

```text
Allowed staging page
  └─ <script src="APP_ORIGIN/widget.js" data-pindrop-key="pk_...">
       └─ Widget (closed Shadow DOM; review token in memory/sessionStorage)
            └─ HTTPS APP_ORIGIN/api/v1/widget/*
                 └─ Web rewrite → Express API → MongoDB

Owner browser → APP_ORIGIN dashboard → APP_ORIGIN/api/v1/* → Express API → MongoDB
```

The script derives its API base from its own absolute `src` origin, not the staging site's origin. On bootstrap, the API checks the project key, review token, project state, and request `Origin`. Pins are page-scoped by normalized URL (origin + pathname; fragment and query are ignored). `pindrop_token` and `pindrop_pin` are never part of a stored page URL. Each API response includes only fields appropriate to the caller; neither role receives token hashes.

### Shadow DOM and host-page boundary

The widget appends one host element to `document.documentElement` and calls `attachShadow({ mode: 'closed' })`. All widget DOM and CSS, including reset rules, font stack, outlines, badges, dialogs, and responsive rules, live inside that shadow root. The host element itself has only a minimal inline positioning style necessary to avoid layout impact. The widget uses system fonts and inline SVG; it loads no external font or stylesheet. Pointer and key listeners on `document` exist only while Comment Mode or a dialog needs them. The wrapper around `console.error` preserves the original function and is restored only if still owned by the widget. A single `destroy()` path removes listeners, observers, timers, console wrapper, shadow host, and session-local state. It runs on explicit teardown and before duplicate initialization. Host-page CSP must allow the script origin and API connection origin; the README provides a sample policy.

## Anchor capture and resolution

The anchor record is `{ selector, offsetX, offsetY, documentX, documentY, elementTag }`. `offsetX` and `offsetY` are click offsets divided by the target's `getBoundingClientRect()` width/height and clamped to `[0,1]`. Document coordinates are click client coordinates plus current scroll offset. The widget ignores its own shadow tree, elements with zero-size boxes, and sensitive input controls as direct targets; it walks to the nearest usable ancestor when needed.

Selector generation prefers, in order: a unique `data-pindrop-anchor` value, a unique stable `id`, a unique `data-testid`, then a bounded ancestor path of stable tag/class segments and `:nth-of-type()` only where needed. A candidate must resolve uniquely to the clicked element before it is accepted. Reject generated-looking IDs/classes, private form attributes, and selectors longer than 512 characters. Escape every identifier with `CSS.escape`. Store no element text or form value. If no unique selector fits, store an empty selector and rely on coordinates.

On render, `querySelector` runs inside a `try/catch`. If the selector resolves to one visible element, place the badge at its current bounding box using stored relative offsets; reposition on resize and throttled scroll. If it fails, use stored document coordinates clamped to the current document bounds and show an **Approximate location** label. The pin number is the page-local order by `createdAt`, then `_id`; status controls badge color. A deep link with `pindrop_pin` loads the pin through the authorized widget endpoint, verifies that the pin belongs to the current page key, scrolls the resolved target into view (or to the fallback coordinate), highlights it briefly, and opens the thread. If the pin belongs to a different page, the widget displays a page-mismatch notice and a link to the stored URL; it never silently jumps elsewhere.

The dashboard builds deep links from the pin's validated `pageUrl` and a newly issued review token: `https://staging.example.com/path?pindrop_token=<token>&pindrop_pin=<pinId>`. The stored canonical page URL excludes query and fragment, so the generated link contains only these two query parameters. After reading, the widget removes `pindrop_token` from the address bar with `history.replaceState`, preserving `pindrop_pin` and any unrelated parameters already present in a shared link. The token is in memory and same-tab `sessionStorage` until tab close or revocation. This mitigates casual copying and referrer exposure but does not make a bearer link safe from other scripts on the staging origin. The README must recommend trusted staging sites and `Referrer-Policy: no-referrer`.

## MongoDB model

All collections use stringified Mongo ObjectIds at the API boundary, `timestamps: true`, Mongoose strict mode, and explicit indexes. API timestamps are ISO 8601 UTC strings. Project ownership is checked on every owner resource access. Guest list queries are constrained by `projectId` and page key.

| Collection | Fields and types | Indexes and relationships |
| --- | --- | --- |
| `User` | `_id: ObjectId`; `bootstrapKey: 'owner'` (private fixed sentinel); `email: string` (trimmed/lowercase, max 254); `passwordHash: string` (Argon2id); `role: 'owner'`; `createdAt`, `updatedAt: Date` | Unique `email` and unique `bootstrapKey`; the fixed sentinel allows exactly one bootstrap owner even during concurrent registration. Neither `bootstrapKey` nor `passwordHash` appears in API views. |
| `Project` | `_id: ObjectId`; `ownerId: ObjectId`; `name: string` (1–100); `siteUrl: string` (HTTPS URL except localhost dev); `allowedDomains: string[]` (exact serialized origins, max 20); `publicKey: string` (`pk_` + random); `reviewTokens: { id: ObjectId, tokenHash: string, label: string, createdAt: Date, expiresAt: Date, revokedAt: Date \| null }[]`; `archivedAt: Date \| null`; `lastWidgetSeenAt: Date \| null`; timestamps | Unique `publicKey`; indexes `{ ownerId: 1, archivedAt: 1, createdAt: -1, _id: -1 }` and `{ ownerId: 1, createdAt: -1, _id: -1 }` for default and archived-inclusive cursor lists; `ownerId → User`. At most 20 active token entries; prune expired/revoked entries after 90 days. Token hash is SHA-256 of a 32-byte random base64url token; raw value is returned once. |
| `Pin` | `_id: ObjectId`; `projectId: ObjectId`; `pageUrl: string` (canonical origin + path, max 2048); `pageKey: string` (normalized origin + path); `status: 'open' \| 'in_progress' \| 'resolved'`; `anchor: { selector: string (max 512), offsetX: number, offsetY: number, documentX: number, documentY: number, elementTag: string }`; `context: { viewport: { width: number, height: number }, userAgent: string (max 512), browser: string (max 80), device: 'desktop' \| 'tablet' \| 'mobile' \| 'unknown', consoleErrors: { message: string (max 500), at: Date }[] (max 10) }`; `createdBy: { kind: 'guest' \| 'owner', displayName: string (max 80) }`; `replyCount: number`; timestamps | Index `{ projectId: 1, pageKey: 1, createdAt: 1, _id: 1 }`; indexes `{ projectId: 1, status: 1, createdAt: -1, _id: -1 }` and `{ projectId: 1, createdAt: -1, _id: -1 }` for owner cursor lists; `projectId → Project`. First message is a `Reply` created in the same transaction. |
| `Reply` | `_id: ObjectId`; `pinId: ObjectId`; `projectId: ObjectId`; `author: { kind: 'guest' \| 'owner', displayName: string }`; `body: string` (1–3000, normalized plain text); timestamps | Index `{ pinId: 1, createdAt: 1, _id: 1 }`; `pinId → Pin`, `projectId → Project`. Deleting a project is archive-only in v1, so replies are retained. |

`pageKey` is computed server-side from `pageUrl` as the URL parser's serialized origin plus normalized pathname; clients cannot set it. Guest list, detail, pin creation, and reply calls reject a submitted page URL whose origin differs from the request `Origin`. Detail and reply lookup require both the authorized project ID and this exact page key. All numeric bounds and string lengths are enforced with shared Zod schemas and database constraints. New pins and their first reply use a MongoDB transaction; the Compose MongoDB service runs as a single-node replica set to support it. `replyCount` updates in the same transaction as new replies. Archived projects reject all guest access and are hidden from default project lists.

## REST API contract

Base path: `/api/v1`. JSON requests and responses use camelCase. Success uses HTTP 200/201/204, pagination uses `limit` (default 30, maximum 100) and an opaque `cursor`, and list responses use `{ items: [...], nextCursor: string | null }`. Unknown fields are rejected on writes. Dates are ISO strings; IDs are strings. A `204` has no body. Request IDs are generated per request and returned as `X-Request-Id`.

**Auth labels:** `owner` means `pindrop_session` JWT in a Secure (HTTPS production), HttpOnly, SameSite=Lax cookie plus a same-origin `Origin` check on mutations. `guest` means `Authorization: Bearer <reviewToken>` plus `Origin` exact match to the project's `allowedDomains`; every widget URL includes `?key=pk_...` so preflight can identify the project. `none` means no authentication. The widget never sends an owner cookie; owner requests use `credentials: 'same-origin'`.

| Method and path | Auth | Request | Success response |
| --- | --- | --- | --- |
| `GET /health/live` | none | None | `200 { status: 'ok' }` |
| `GET /health/ready` | none | None | `200 { status: 'ready' }` if MongoDB connected; otherwise 503 error |
| `POST /auth/register` | none, first user only | `{ email, password }` (password 12–128 chars) | `201 { user: UserView }`; sets session cookie. Later calls return `registration_closed`. |
| `POST /auth/login` | none | `{ email, password }` | `200 { user: UserView }`; sets session cookie. |
| `POST /auth/logout` | owner | Empty object | `204`; clears cookie. |
| `GET /auth/me` | owner | None | `200 { user: UserView }`. |
| `GET /auth/registration-status` | none | None | `200 { registrationOpen: boolean }`; the first-run screen uses this hint, while registration still enforces the single-owner rule atomically. |
| `GET /projects` | owner | `?includeArchived=false&limit=&cursor=` | `200 { items: ProjectView[], nextCursor }`. |
| `POST /projects` | owner | `{ name, siteUrl, allowedDomains }` | `201 { project: ProjectView }`. |
| `GET /projects/:projectId` | owner | None | `200 { project: ProjectView }`. |
| `PATCH /projects/:projectId` | owner | Any nonempty subset of `{ name, siteUrl, allowedDomains, archived: boolean }` | `200 { project: ProjectView }`. `archived` changes `archivedAt`; no physical delete in v1. |
| `GET /projects/:projectId/review-links` | owner | None | `200 { items: ReviewLinkView[] }`; hashes and raw tokens excluded. |
| `POST /projects/:projectId/review-links` | owner | `{ label, expiresInDays }` (`1..30`, default 14) | `201 { link: ReviewLinkView, token, reviewUrl }`; raw token is returned only here. Creation rejects archived projects and atomically enforces 20 active links with `409 conflict`. `reviewUrl` is the project `siteUrl` with `pindrop_token` added, retaining unrelated query parameters; its 4096-character response bound allows the token to extend a valid 2048-character site URL. |
| `DELETE /projects/:projectId/review-links/:linkId` | owner | None | `204`; revokes token. Repeated deletion of an already revoked link also returns `204`; an unknown or unowned link returns `404`. |
| `GET /projects/:projectId/pins` | owner | `?status=&pagePath=&device=&limit=&cursor=` | `200 { items: PinSummary[], nextCursor }`; sorted by `createdAt` then `_id`, newest first. `pagePath` is a query-free path prefix matched across stored page origins. |
| `GET /projects/:projectId/pins/:pinId` | owner | None | `200 { pin: PinView, replies: ReplyView[] }`. |
| `PATCH /projects/:projectId/pins/:pinId` | owner | `{ status: 'open' \| 'in_progress' \| 'resolved' }` | `200 { pin: PinView }`. |
| `POST /projects/:projectId/pins/:pinId/replies` | owner | `{ body }` | `201 { reply: ReplyView }`; author is the authenticated owner with display label `Owner`. Owner replies remain available on archived projects. Reply insertion and `replyCount` increment commit in one transaction. |
| `GET /widget/bootstrap` | guest | `?key=pk_...` | `200 { project: { name, publicKey }, pageScope: 'origin-path' }`; records `lastWidgetSeenAt` on successful call. |
| `GET /widget/pins` | guest | `?key=pk_...&pageUrl=<encoded canonical URL>&limit=&cursor=` | `200 { items: PinSummary[], nextCursor }`; only the requested allowed page. |
| `POST /widget/pins` | guest | `?key=pk_...` and `{ pageUrl, anchor, context, displayName, body }` | `201 { pin: PinView, firstReply: ReplyView }`. |
| `GET /widget/pins/:pinId` | guest | `?key=pk_...&pageUrl=<encoded canonical URL>` | `200 { pin: PinView, replies: ReplyView[] }`; only if the pin belongs to this project and page. |
| `POST /widget/pins/:pinId/replies` | guest | `?key=pk_...` and `{ pageUrl, displayName, body }` | `201 { reply: ReplyView }`; page and project must match. |

`UserView = { id, email, role }`. `ProjectView = { id, name, siteUrl, allowedDomains, publicKey, openPinCount, archivedAt, lastWidgetSeenAt, createdAt, updatedAt }`, with `openPinCount` computed from pins. `ReviewLinkView = { id, label, createdAt, expiresAt, revokedAt }`. `PinSummary = { id, projectId, pageUrl, status, anchor, createdBy, firstReplyPreview, replyCount, context: { viewport, browser, device }, createdAt, updatedAt }`, where `firstReplyPreview` is the first 160 plain-text characters of the initial reply. `PinView` extends `PinSummary` with `context.userAgent` and `context.consoleErrors`. `ReplyView = { id, pinId, author, body, createdAt }`. The first reply is included in detail responses. Owner and guest pin views share a shape, but only an owner can change status.

Example pin creation body:

```json
{
  "pageUrl": "https://staging.example.com/pricing",
  "anchor": { "selector": "#hero-cta", "offsetX": 0.42, "offsetY": 0.68, "documentX": 711, "documentY": 390, "elementTag": "button" },
  "context": { "viewport": { "width": 1440, "height": 900 }, "userAgent": "Mozilla/5.0 ...", "browser": "Chrome 126", "device": "desktop", "consoleErrors": [{ "message": "Request failed", "at": "2026-12-27T10:00:00.000Z" }] },
  "displayName": "Alex",
  "body": "The button label is hard to read."
}
```

Error format is consistent for all non-2xx responses:

```json
{ "error": { "code": "validation_error", "message": "Check the submitted fields.", "details": [{ "path": "anchor.offsetX", "message": "Must be between 0 and 1" }], "requestId": "req_..." } }
```

Use `400 validation_error`, `401 unauthenticated` or `invalid_review_token`, `403 origin_not_allowed` or `forbidden`, `404 not_found`, `409 conflict` or `registration_closed`, `429 rate_limited` (with `Retry-After`), and `503 unavailable`. Malformed JSON returns `400 validation_error`, oversized JSON returns `413 validation_error`, and unexpected server failures return `500 internal_error` with no exception detail. Avoid revealing whether a project or pin exists to an unauthorized guest; return the same `404 not_found` for invalid project/pin combinations. Never reflect raw input in error messages.

## Security and privacy

- **Origin and CORS:** `allowedDomains` stores exact origins, despite its product-facing name. Normalize with the URL parser; reject wildcards, subdomain suffix matching, credentials, paths, and `null` origins. Production requires HTTPS, with `http://localhost` and `http://127.0.0.1` allowed for local development. Every widget URL carries `key=pk_...` so guest preflight can resolve an unarchived project from the URL and check `Origin`. An allowed preflight returns that exact origin, `Vary: Origin`, `GET, POST, OPTIONS`, `Authorization, Content-Type`, a 600-second max age, and no credential allowance. Unknown or archived keys return `404` without an allow-origin header; disallowed origins or requested methods/headers return `403` without one. Every actual guest request repeats project and origin checks and requires a live bearer token. Owner cookies and `pindrop_token` query values never authorize guest API access. Owner auth calls are same-origin through Web; no permissive auth CORS.
- **Keys and links:** `publicKey` is a nonsecret identifier embedded in page source. A review token is 32 cryptographically random bytes, hashed at rest, scoped to one project, expires within 1–30 days, and can be revoked. Do not log token-bearing URLs or Authorization headers. API logs redact `pindrop_token`, cookies, and authorization values. Token query parameters are accepted only by the widget page, never as API credentials.
- **Cookies and CSRF:** Owner JWTs use HS256 with fixed `issuer: 'pindrop'` and `audience: 'pindrop-owner'` and contain `sub`, `iat`, `exp`, `jti`; the HMAC secret comes from `JWT_SECRET`; lifetime is 7 days. Cookie is HttpOnly, Secure in HTTPS production, SameSite=Lax, Path=/ so server-rendered dashboard routes can verify sessions. Login/register set it; logout clears it. Logout clears the browser cookie but does not revoke a copied stateless token before expiry; rotating `JWT_SECRET` invalidates all sessions. Owner mutations require an exact `Origin: APP_ORIGIN`, including logout, to prevent cross-site form requests. The API rejects a missing Origin on browser mutations; CLI administration is outside v1.
- **Input and output:** Shared Zod schemas cap fields and reject unknown keys. Comment bodies are normalized plain text, stored without HTML, and rendered as text nodes/React escaped text. Never use `innerHTML` or Markdown rendering for comments. Limit selector and error strings; do not store raw DOM, cookies, form values, or full console objects. The widget offers a clear-errors control before submit. The API enforces the same limits regardless of client behavior.
- **Rate limits:** Login/register: 10 attempts per IP per 15 minutes; guest bootstrap/list/detail: 120 requests per IP+project per minute; guest writes: 20 per token+IP per hour; owner writes: 120 per account per minute. Return `429` with `Retry-After`. Use bounded in-memory limits for single-instance v1; document that multi-replica deployments need a shared limiter.
- **Headers and dependencies:** Web sets CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` for dashboard, and HTTPS guidance. API uses `helmet`, request body limit 64 KB, and dependency auditing. API 5xx logs include only event name, request ID, error code, and status; no URL, token, cookie, Authorization value, request body, or exception text is logged. The staging site must allow the PinDrop script and connection in its own CSP. Never commit `.env`, secrets, or raw review links.

## Compose and environment architecture

Compose services are `mongo` (MongoDB single-node replica set, named persistent volume, healthcheck), `api` (internal port 4000; waits for healthy MongoDB), and `web` (published port 3000; depends on API readiness). The operator's HTTPS reverse proxy forwards the public hostname to Web. Dockerfiles are in `docker/`; multi-stage builds install with frozen pnpm lockfile and copy only runtime artifacts. The database port is not publicly published by default. For local development, `APP_ORIGIN=http://localhost:3000` and an explicitly allowed localhost staging origin are valid.

| Variable | Service | Purpose |
| --- | --- | --- |
| `APP_ORIGIN` | Web, API | Absolute public dashboard/widget origin; source of script URL and cookie Origin check; review links use each project's `siteUrl` |
| `API_INTERNAL_URL` | Web | Internal rewrite target, default `http://api:4000` in Compose |
| `PORT` | API | Listen port, default `4000` |
| `MONGODB_URI` | API | Authenticated replica-set connection string; credentials come from `.env` |
| `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD` | Mongo, API connection | Initial database credentials; never checked in with real values |
| `JWT_SECRET` | API | At least 32 random bytes, used for owner JWT signing |
| `NODE_ENV` | Web, API | `development` or `production`; production enables secure cookie behavior |
| `TRUST_PROXY` | API | Number of trusted proxy hops; set to `1` in Compose behind Web |

The actual `.env.example` created in Phase 5 must contain safe example values and explain which secrets must be changed. The API fails startup when production `APP_ORIGIN` is not HTTPS, `JWT_SECRET` is weak, or required environment values are absent. A reverse proxy example in `docker/` covers HTTPS and appropriate forwarded headers. Back up the MongoDB volume before upgrades; retain `.env` securely. No external paid vendor is required.

## Related documents

- [prd.md](prd.md): user flows, scope, and acceptance criteria.
- [design.md](design.md): UI surfaces and interaction states.
- [rules.md](rules.md): engineering and verification rules.
- [task.md](task.md): phased implementation plan.
- [build-plan.md](build-plan.md): phase handoffs, risks, and release gate.
- [memory.md](memory.md): decisions and session history.
