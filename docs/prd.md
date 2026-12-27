# PinDrop: product requirements (v1)

PinDrop is the working name for an MIT-licensed, self-hostable visual website feedback tool. Names, logos, and package names may change without changing the product contract in this document.

## Vision and problem

Freelancers, small agencies, and frontend teams need clients to point at a live staging page and explain a change in context. Email, chat, and spreadsheets lose the page, element, browser, and state. Existing hosted visual review tools add recurring cost and place review data outside the team's infrastructure. PinDrop puts a small script on a staging site, gives guests a no-login review link, and keeps actionable pins in an owner dashboard.

Success for v1 means an owner can self-host PinDrop, set up a project, send a review link, receive an anchored comment with useful technical context, triage it, reply, and jump back to the site. The product is for review of staging sites; an owner must explicitly allow each site origin.

## Users and permissions

| User | Goal | v1 permission |
| --- | --- | --- |
| Freelancer or agency owner | Set up projects and close feedback | Password account; owns projects, review links, pins, replies, and status changes |
| Frontend team lead | Find and reproduce page issues | Same owner role in v1; team accounts and invitations are later work |
| Client reviewer | Leave contextual feedback without an account | Project-scoped review token; view pins, create pins, and reply in that project only |

An installation has one bootstrap owner account in v1. That owner may create many projects. A review link is a bearer capability: anyone with it can review the project until it expires or is revoked. The public embed key identifies a project and grants no access by itself.

## Core user flows

### 1. Owner onboarding and embed setup

1. The operator starts the Docker Compose stack and opens the dashboard. If no user exists, the registration page creates the bootstrap owner; subsequent public registration is disabled.
2. The owner creates a project with a name, a canonical staging URL, and one or more exact allowed origins such as `https://staging.example.com` (scheme, hostname, and optional port). The staging URL origin must be included.
3. The project detail page shows a copyable script tag: `<script async src="https://feedback.example.com/widget.js" data-pindrop-key="pk_..."></script>`. The script URL uses the configured public app origin; the project key is public.
4. The owner places the tag on allowed staging pages. The dashboard shows setup guidance and a test checklist; it does not claim installation is verified until a permitted widget bootstrap request has succeeded.
5. The owner creates a review link with an optional expiry. The link points to the project's staging URL and includes `pindrop_token`. The raw token appears only at creation; the owner can revoke it or create another link.

### 2. Guest magic-link review

1. The client opens the owner-supplied staging link. No account or separate login is required.
2. The embedded widget reads `pindrop_token` from the URL, validates it through the API, keeps it in memory and `sessionStorage` for the current tab's same-origin navigation, and removes the token query parameter from the visible URL with `history.replaceState`. It also reads an optional `pindrop_pin` for jump-back.
3. The widget shows a launcher and existing pins for the current page when authorization and origin checks pass. An absent, expired, or revoked token produces a small unavailable state and never exposes project feedback.
4. The client toggles Comment Mode, leaves pins, and replies. No reviewer identity is required; the composer asks for a display name on the first submission and retains that name only in the current tab session. Empty or whitespace-only messages cannot be sent.

### 3. Pin creation and automatic context capture

1. In Comment Mode, hovering highlights the target element without changing the host page's layout. Clicking records the clicked element and the click's relative position within its bounding box.
2. The composer lets the reviewer enter a message. On submit, the widget captures the canonical page URL, a best-effort stable CSS selector, normalized element offsets, document coordinates as a fallback, viewport width/height, user-agent-derived browser/device summary, and up to 10 recent `console.error` text entries.
3. The API validates and bounds every field, sets the initial status to `Open`, stores the pin and first reply atomically, and returns the pin. The widget places a numbered badge and opens the thread.
4. If network access fails, the draft remains in the composer with a retry action. No offline queue or silent retry is promised in v1.

The capture is deliberately limited: no screenshots, DOM text, form values, cookies, full console objects, or arbitrary page HTML in v1. The error-log preview warns the reviewer that recent error text is attached; the reviewer can clear those entries before submission.

### 4. Dashboard triage and deep-link jump-back

1. The owner opens a project's Feedback view, switches between Kanban and List, and filters by status, page path, or device class.
2. Opening a pin shows its thread, status, page URL, selector, click offsets, viewport, browser/device summary, and captured error text. The owner replies or moves it between `Open`, `In Progress`, and `Resolved`.
3. **Open on site** creates a fresh review link with the default 14-day expiry, then builds a URL from the pin's stored page URL with `pindrop_token` and `pindrop_pin`. The dashboard discloses the expiry before opening. It cannot recover an existing link's raw token from its stored hash.
4. The widget loads the target pin, scrolls to its resolved element, highlights it, and opens its thread. If the selector no longer resolves, it places an approximate marker at the stored document-coordinate fallback and labels the anchor as approximate.

The dashboard creates a fresh token for jump-back because stored review-token hashes cannot be reversed. The token is inserted into the outgoing URL only in the browser; the widget removes it from the visible URL after reading it. Owners should still treat any copied review link as sensitive.

### 5. Self-hosting

1. The operator copies `.env.example` to `.env`, sets a strong JWT secret, MongoDB credentials, `APP_ORIGIN`, and persistent storage settings, then starts `docker compose up -d`.
2. The Web service serves the dashboard and the built `widget.js`; it proxies `/api/v1` to the internal API service. A reverse proxy with HTTPS terminates traffic at `APP_ORIGIN` in production.
3. The API stores data in the Compose MongoDB volume. The operator verifies health endpoints, creates the bootstrap owner, adds an allowed staging origin, and embeds the script.
4. Updates use versioned images or source builds and preserve the MongoDB volume. The README documents backups, token revocation, and upgrade steps.

## v1 MVP scope

- One bootstrap owner account per installation; project CRUD and archive; exact allowed-origin configuration.
- Password login with HttpOnly JWT cookie; no guest login.
- Project-scoped, expiring, revocable review links.
- Single-file Vanilla TypeScript IIFE widget with Shadow DOM UI, launcher, Comment Mode, hover outline, pin badges, composer, thread drawer, and status display.
- Anchored pins, page-specific listing, replies, owner status changes, bounded technical context, and deep-link jump-back.
- Dashboard project list/detail, embed snippet, feedback Kanban/List, filters, pin details, and basic responsive layout.
- Docker Compose self-hosting, MIT license, `.env.example`, README, CONTRIBUTING, and tests described in [rules.md](rules.md).

## v2 and later

- Optional screenshots and visual diff or annotation tools.
- Slack and Discord webhooks; GitHub and Linear issue sync.
- Multi-user teams, invitations, assignments, mentions, and notification preferences.
- Attachments, email notifications, advanced search, CSV export, and retention controls.
- Offline submission queue, stronger SPA route instrumentation, and alternate embed modes for restrictive sites.

These are roadmap ideas, not dependencies for v1 acceptance.

## Non-functional requirements

| Area | v1 requirement | Verification |
| --- | --- | --- |
| Widget size | Production `widget.js` is less than 25 KB gzipped, excluding transport headers | CI builds bundle and checks gzip bytes |
| Isolation | Widget CSS and visual UI live in a closed Shadow DOM root; no style rules or global classes are added to the host document | Host-page fixture checks computed styles before/after mount and teardown |
| Host performance | Widget is async; hover work is throttled with `requestAnimationFrame`; no layout polling while idle | Manual fixture smoke test and browser performance inspection |
| Mobile | Launcher, badges, composer, and drawer work at 320 CSS px width, with safe-area spacing and touch targets at least 44 × 44 CSS px | Mobile viewport smoke test |
| Accessibility | Operable launcher, pins, forms, and drawer by keyboard; visible focus; Escape exits Comment Mode or closes overlay | Keyboard smoke test and automated a11y checks |
| Security | Every guest read/write requires a valid project review token and allowed `Origin`; owner routes require JWT; bounded/sanitized comments | API integration tests for auth, origin, XSS, expiry, and rate limits |
| Reliability | User-visible error states preserve unsent text; API health reports MongoDB readiness | Integration and manual network-failure checks |
| Privacy | Logs are bounded, previewed, and removable; API never stores raw tokens | Schema and API tests |

## Acceptance criteria

1. A fresh self-host installation can register exactly one owner, log in, create a project, and copy a working script tag.
2. The script remains inert on an origin outside `allowedDomains`; a public key alone cannot list or create pins.
3. A guest with a valid review link can create a pin on an allowed page and immediately see it after reload; an expired or revoked link cannot read or write.
4. A pin stores the required anchor, page, viewport, browser/device, and bounded error-log context; raw tokens and page form data are absent from stored records.
5. The owner can filter feedback, change each status, reply, and open a pin on its original page through a deep link.
6. A changed or removed DOM target yields an explicitly approximate fallback marker rather than a silent failure.
7. The widget passes the size, isolation, mobile, keyboard, and teardown checks above; the full monorepo passes the verification gate in [rules.md](rules.md).
8. The documented Compose startup works with the published `.env.example`, persistent MongoDB storage, and no paid service.

## Related documents

- [architecture.md](architecture.md): data model, API, security, and deployment contract.
- [design.md](design.md): screens, widget states, and interaction details.
- [rules.md](rules.md): implementation and verification requirements.
- [task.md](task.md): ordered implementation tasks and acceptance checks.
- [build-plan.md](build-plan.md): milestone dependencies and release evidence.
- [memory.md](memory.md): locked decisions, active phase, and session history.
