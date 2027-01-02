# PinDrop

**Visual feedback on staging websites, hosted on your own infrastructure.**

PinDrop is a planned open-source alternative to hosted website review tools such as Markup.io and BugHerd. A developer will add one script tag to a staging site, send a review link, and receive comments pinned to the elements clients are looking at. Owners will triage feedback in a dashboard and jump back to each pin on the live page.

**Project status:** Phases 0 and 1 and the first seven dashboard milestones are complete. The pnpm monorepo, responsive Web shell, owner registration and login screens, session-guarded dashboard, project list, creation and setup detail screens, review-link management, feedback List and Kanban views, pin detail and owner actions, shared schemas, MongoDB models, project management API, guest feedback APIs, security tests, and CI exist. Dashboard deep links, the widget, Docker stack, and deployable release do not yet exist. The working name may change. Start with the [build plan](docs/build-plan.md) and [implementation checklist](docs/task.md) if you want to help build v1; there are no production installation instructions yet.

## Why PinDrop?

Feedback such as “the button looks wrong” is hard to act on when it arrives without the page, element, screen size, or browser context. PinDrop aims to put that context beside the comment while keeping review data in a self-hosted MongoDB instance. The v1 design has no required paid service or vendor account.

The intended users are freelancers, small agencies, and frontend teams reviewing work with clients on staging sites. Clients will not need an account: a project-scoped, expiring review link will authorize them to leave and read feedback on allowed pages.

## Planned v1 workflow

1. **Create a project.** The owner enters a staging URL and the exact site origins allowed to use the widget.
2. **Embed the widget.** The owner copies a script tag into each reviewable page. The public embed key identifies the project but does not grant access to feedback.
3. **Share a review link.** A client opens the staging page with a time-limited token. The widget removes the token from the visible URL after reading it.
4. **Pin a comment.** In Comment Mode, the client clicks an element and writes feedback. PinDrop captures a resilient selector, relative click position, page URL, viewport, browser/device summary, and a bounded preview of recent `console.error` text. The reviewer can clear the error preview before submitting.
5. **Triage and reply.** The owner reviews pins in List or Kanban view, filters by page, status, or device, replies in threads, and moves items through **Open → In Progress → Resolved**.
6. **Jump back to the site.** The owner opens a pin's deep link to scroll to the target element. If the DOM has changed, the widget shows an approximate location.

This is a product plan; the review workflow is not available in the current repository. See the [product requirements](docs/prd.md) for the v1 acceptance criteria.

## Scope

| v1 MVP | Later roadmap |
| --- | --- |
| Self-hosted owner dashboard and one bootstrap owner account | Team accounts, invitations, and assignments |
| Script-tag widget with isolated Shadow DOM UI | Screenshots, attachments, and visual annotations |
| Expiring, revocable guest review links | Slack and Discord webhooks; GitHub and Linear sync |
| Anchored pins, replies, status triage, and deep links | Notifications, export, and advanced search |
| Docker Compose deployment with persistent MongoDB | Additional hosting and integration options |

The production widget has a target of **less than 25 KB gzipped**, with no React runtime or host-page CSS changes. Keyboard operation and mobile viewports down to 320 CSS px are part of v1 acceptance.

## Planned architecture

```text
Staging site + script tag
        │
        ▼
Vanilla TypeScript widget (closed Shadow DOM)
        │  HTTPS, project review token
        ▼
Next.js Web origin ── /api/v1 rewrite ── Express API ── MongoDB
        ▲
        │  owner session cookie
Next.js dashboard
```

The pnpm monorepo has `apps/web` (Next.js App Router, TypeScript, Tailwind CSS), `apps/api` (Node.js, Express, TypeScript, MongoDB/Mongoose, Zod, JWT), `packages/widget` (Vanilla TypeScript; Vite single-file IIFE build planned), and `packages/shared` (types and Zod schemas). Docker Compose will run Web, API, and MongoDB. The [architecture specification](docs/architecture.md) defines the data model, endpoints, authorization, and deployment behavior.

## Embed and hosting preview

The intended embed shape is:

```html
<script
  async
  src="https://feedback.example.com/widget.js"
  data-pindrop-key="pk_example"
></script>
```

`feedback.example.com` and `pk_example` are illustrative. The project setup page now generates a script tag with the project's public key and configured Web origin, plus `script-src` and `connect-src` guidance. The `/widget.js` bundle is scheduled for Phase 3, so the generated tag is not yet operational.

Production self-hosting is planned around an HTTPS reverse proxy, a persistent MongoDB volume, `docker-compose.yml`, and `.env.example`. Those deployment files do not exist yet. The implementation plan includes documenting setup, upgrades, and backups before a v1 release.

## Security and privacy model

- The public embed key identifies a project. It cannot read or create feedback without a valid review token.
- Review tokens are scoped to one project, expire, can be revoked, and are stored as hashes. Anyone holding a valid link can review that project, so links should be shared only with intended reviewers.
- The API will check the staging page's exact origin against the project's allowed origins on every guest request. Production deployments should use HTTPS and trusted staging sites with `Referrer-Policy: no-referrer`.
- Owner sessions will use HttpOnly cookies. Comments will be stored and rendered as plain text, with bounded input and server-side validation.
- V1 will not capture screenshots, form values, DOM text, cookies, or full console objects. Recent error text can still contain sensitive information; the widget will preview it and let reviewers clear it before submission.

These are implementation requirements, not current security guarantees. The full contract and verification checks are in [architecture.md](docs/architecture.md) and [rules.md](docs/rules.md).

## Project documents

| Document | What it covers |
| --- | --- |
| [Product requirements](docs/prd.md) | Users, flows, v1 scope, acceptance criteria |
| [Architecture](docs/architecture.md) | Packages, data model, REST API, security, deployment |
| [Design](docs/design.md) | Widget and dashboard UI, states, accessibility |
| [Engineering rules](docs/rules.md) | Code conventions, tests, completion gate, commits |
| [Implementation tasks](docs/task.md) | Ordered, checkable v1 work |
| [Build plan](docs/build-plan.md) | Dependencies, milestone demonstrations, risks, and release gate |
| [Project memory](docs/memory.md) | Locked decisions, active phase, session history |

## Contributing

The project is in **Phase 2: dashboard Web app**. Read the [build plan](docs/build-plan.md), then choose a focused task in [docs/task.md](docs/task.md). Read the relevant product and architecture sections, follow the [engineering rules](docs/rules.md), and update the task checklist and [project memory](docs/memory.md) when a milestone is complete. Use Conventional Commits, such as `feat(widget): add anchored pin composer`.

`CONTRIBUTING.md`, automated checks, and a working local development guide are scheduled for the open-source polish phase. Documentation feedback and corrections are welcome now.

## License

PinDrop is intended to be released under the **MIT License**. The `LICENSE` file is scheduled in [Phase 5](docs/task.md); until it is added, this repository does not grant an open-source license for code or documentation.
