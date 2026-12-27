# PinDrop: project memory

This is the durable handoff for future Codex sessions and contributors. Read it with [build-plan.md](build-plan.md) and [task.md](task.md) before starting work. Update it after every completed milestone using [rules.md](rules.md). The normative product, API, and UI contracts are [prd.md](prd.md), [architecture.md](architecture.md), and [design.md](design.md).

## Current Project Status

- **State:** Planning documentation and a public-facing README are present. A Git repository exists and tracks `origin/main`; application source code, workspace tooling, Docker files, and tests have not been created.
- **Working name:** PinDrop. It is a placeholder and may be renamed consistently before implementation.
- **MVP target:** Self-hosted staging-site widget and owner dashboard with no-login review links, anchored pins, replies, triage statuses, deep-link jump-back, and bounded technical context.
- **Documentation present:** Root `README.md` plus `docs/prd.md`, `docs/architecture.md`, `docs/design.md`, `docs/rules.md`, `docs/task.md`, `docs/build-plan.md`, and this file.
- **Next executable step:** Phase 0, task P0.1 in [task.md](task.md), using the dependency and exit-gate sequence in [build-plan.md](build-plan.md).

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
- No application tests or build commands exist yet. Do not mark Phase 0 coding tasks complete based on the documents alone.

## Active Phase

**Phase 0 — Repo and Tooling Setup.** All task checkboxes are open. Start with P0.1; follow the milestone sequence in [build-plan.md](build-plan.md) and the completion gate in [rules.md](rules.md). Git initialization is already done, but pnpm workspace setup remains open.

## Session Changelog

| Entry | Date | Milestone | Changes and verification | Next action |
| --- | --- | --- | --- | --- |
| 1 | 2026-12-27 | Initial documentation scaffold | Created the six requested Markdown files with v1 scope, data/API/security contract, design, engineering rules, ordered tasks, and durable decisions. Verified file presence, cross-links, and absence of unfinished placeholders. No application code or tests were run. | Review open product/security choices, then begin P0.1. |
| 2 | 2026-12-27 | Repository README | Added a project landing page with planned workflow, architecture, scope, security model, contribution path, and an explicit pre-implementation status. Updated memory; Phase 0 tasks remain open. Verified local documentation links and README claims against the six planning documents. | Begin P0.1 workspace setup. |
| 3 | 2026-12-27 | Build execution plan | Added `docs/build-plan.md` with dependencies, phase demonstrations, verification layers, risk controls, and release gate. Reordered widget tasks so submission follows selector, geometry, and context capture; aligned README and checklist. Verified seven-doc cross-links, README links, 41 unique task IDs, and `git diff --check`. No application code or tests were run. | Begin P0.1 workspace setup. |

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
