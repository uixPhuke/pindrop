# PinDrop v1 build plan

This document turns the [task checklist](task.md) into an execution sequence with dependency gates and evidence for each milestone. It is a planning artifact; no application source or deployment stack exists yet. Product scope is defined in the [PRD](prd.md), technical contracts in [architecture.md](architecture.md), UI behavior in [design.md](design.md), and the task completion rules in [rules.md](rules.md). Preserve decisions and actual results in [memory.md](memory.md).

## Goal and release boundary

Deliver a self-hosted v1 in which an owner can start a clean installation, create a project, embed the widget on an allowed staging origin, send a no-login review link, receive a pinned comment with bounded context, reply and triage it, and jump back to the page. The release is complete only when this works through the documented Docker Compose deployment and passes the [PRD acceptance criteria](prd.md#acceptance-criteria).

Keep screenshots, third-party integrations, team invitations, real-time updates, and a paid hosted service out of the v1 critical path. Do not count a UI mock or an isolated endpoint as a finished user flow. Each phase closes with a runnable demonstration and recorded verification.

## Execution model

- **Unit of work:** One numbered checkbox in [task.md](task.md) is the default unit for a focused coding session. Keep its PR or commit narrow enough to review, with its tests and documentation changes included.
- **Order:** Complete phases in order. Within a phase, follow task order unless a task explicitly has no dependency on the preceding one. This avoids implementing UI against a moving API contract.
- **Source of truth:** Shared Zod schemas implement the transport contract; the architecture document remains the human-readable contract. When the contract changes, update both in the same task.
- **Evidence:** For each completed task, record the changed behavior, relevant verification commands and outcomes, and the next task in [memory.md](memory.md). Check its box only after the [rules.md completion gate](rules.md#task-completion-gate) passes.
- **Integration cadence:** Run the API integration suite after API changes, the widget size and isolation checks after widget changes, and a full owner-to-guest smoke flow at every phase exit where both sides exist. Run the full release gate in P5.5.
- **Repository state:** Git and the planning README already exist. P0.1 creates the pnpm workspace; it does not repeat Git initialization. README installation instructions become operational in P5.4.

## Milestones and dependencies

| Milestone | Tasks | Prerequisite | Demonstrable outcome | Exit evidence |
| --- | --- | --- | --- | --- |
| M0: repeatable workspace | P0.1–P0.4 | Planning contract reviewed | Clean checkout installs; Web and API health paths work; CI runs quality commands | Frozen install, typecheck, lint, test, build, CI result, health-route response |
| M1: secure feedback API | P1.1–P1.11 | M0; isolated MongoDB test replica set in P1.2 | Owner account and projects; expiring links; authorized guest pin/reply; owner triage | Endpoint integration suite, origin/token/XSS/rate-limit cases, transaction rollback check |
| M2: owner dashboard | P2.1–P2.8 | M1 | Owner manages projects/links and triages API-seeded pins; outbound deep link is generated | Browser walkthrough, keyboard/a11y checks, API calls, responsive view |
| M3: isolated guest widget | P3.1–P3.7 | M1 and Web delivery from M0 | Valid link loads widget; guest sees seeded pins and replies; composer/Comment Mode UI works | Allowed/disallowed origin fixture, teardown test, 320 px check, gzip result |
| M4: complete review loop | P4.1–P4.6 | M2 and M3 | Guest creates anchored pin with context; owner triages; deep link returns to target or fallback | End-to-end run, selector/geometry/context tests, mobile and keyboard smoke |
| M5: self-hosted release | P5.1–P5.5 | M4 | Clean Compose install, persistent data, complete public docs and MIT license | Fresh-install transcript, restart/persistence check, full CI and security suite, release checklist |

The **critical path** is M0 → M1 → M3 → M4 → M5. M2 can begin once M1's API is stable, but M4 requires its pin detail and deep-link action. The owner UI may use API-seeded pins until the widget can create them. The widget may use API-seeded pins until selector, geometry, and context capture are ready. Seed data belongs in tests and local fixtures, never in production startup.

### Phase handoffs

1. **M0 → M1:** Freeze package boundaries, root scripts, and the Web `/api/v1` rewrite. Decide test database setup before the first transactional endpoint. The isolated test MongoDB must support transactions; a plain standalone server is insufficient.
2. **M1 → M2/M3:** Freeze the v1 route names and shared response schemas. Provide a local test fixture that creates one owner, one project, one allowed staging origin, one review token, and sample pins. The fixture must never use hard-coded production credentials.
3. **M2/M3 → M4:** Connect the dashboard and widget to the same fixture. P3 supplies session, list, thread, composer, and targeting behavior; P4 supplies selector generation, badge placement, context capture, submission, and jump-back. This removes the earlier dependency loop between widget submission and capture.
4. **M4 → M5:** Treat the full review flow as functionally frozen. Package it for Compose, validate production environment and reverse-proxy settings, then turn README examples into tested commands.

## Verification plan

### Automated layers

| Layer | What it proves | Introduced by |
| --- | --- | --- |
| Shared schema tests | Every request/response shape, length bound, enum, unknown-field rejection, URL normalization | P1.1 |
| API integration tests | Real middleware, auth, origin checks, persistence, transactions, pagination, error envelope | P1.2–P1.11 |
| Web interaction tests | Login, form validation, filter/status state, link creation, plain-text rendering, focus behavior | P2.2–P2.8 |
| Widget unit/host-fixture tests | Mount isolation, teardown, keyboard/touch states, selectors, geometry, capture bounds, size | P3.1–P4.4 |
| End-to-end tests | Owner setup → guest review → owner triage → jump-back; failure paths | P4.6 |
| Deployment checks | Fresh Compose start, readiness, transaction, restart persistence, HTTPS proxy behavior | P5.1–P5.5 |

For API and end-to-end tests, use an isolated disposable MongoDB replica set so each run starts with known data. Test one valid staging origin and one disallowed origin; use separate projects to prove token and pin isolation. Add a fixture page with stable IDs, generated-looking classes, nested scroll areas, a removable target, console errors, and narrow viewport behavior. These cases cover the anchor and privacy risks in [architecture.md](architecture.md) without depending on a real client site.

### Phase demonstrations

- **M1:** Use HTTP requests to create the first owner and a project, issue a review link, create and read a guest pin, reply, change status, revoke the link, and confirm access stops.
- **M2:** Walk through the same owner operations in the dashboard using seeded pins. Show link copying, filters, status changes, replies, and an outbound deep-link URL.
- **M3:** Load the widget on the allowed fixture with a valid link. Verify an invalid/disallowed link exposes no pins; open seeded threads and reply; mount/destroy twice without changing host styles.
- **M4:** Create a pin by clicking an element, inspect captured metadata, resolve it from the dashboard, and open the deep link. Remove the target and confirm the approximate fallback. Repeat at 320 CSS px and by keyboard.
- **M5:** Start from a fresh documented checkout and `.env.example`, deploy with HTTPS, complete the M4 flow, restart services, and confirm the pin remains.

## Risks and early controls

| Risk | Earliest proof or control | Stop condition |
| --- | --- | --- |
| Review token leaks through links, logs, or staging scripts | P1.6/P1.9 security tests; P3.3 URL stripping; P5 docs for trusted staging and no-referrer policy | Raw tokens appear in server logs, stored records, or dashboard link lists |
| Project origin or page-scope bypass | P1.9/P1.10 integration tests with disallowed origins and two projects | A key or token reads/writes outside its project and page |
| MongoDB transactions fail in local or Compose setup | P1.2 test replica set; P5.2 production Compose transaction smoke | Pin is saved without its first reply, or reply count diverges |
| Widget exceeds 25 KB or alters host page | P3.1 baseline gzip; P3.7 teardown fixture; repeat after P4 changes | Bundle misses budget or host CSS/listeners remain after teardown |
| Anchor cannot survive DOM/layout changes | P4.1/P4.2 selector and fallback fixture cases | Pin disappears or appears exact when only approximate data remains |
| Error capture includes sensitive material | P4.3 bounded/redacted capture and clearable preview | Tokens, objects, DOM/form values, or unbounded text reach the API |
| Dashboard built against an incomplete contract | Finish M1 and shared schemas before P2 data screens | Client invents fields or relies on undocumented behavior |
| Release docs imply unverified install steps | P5.4 clean-checkout run; P5.5 fresh deployment | README command fails or required secret/proxy setting is absent |

## Release decision

P5.5 is a release gate, not a documentation checkbox. Before tagging v1, confirm all 41 implementation tasks are checked, every [PRD acceptance criterion](prd.md#acceptance-criteria) has evidence, the full [rules.md gate](rules.md#task-completion-gate) passes, the widget is under the gzip budget, and a fresh Compose deployment completes the review loop. Add `LICENSE` and `CONTRIBUTING.md`, publish operational README instructions, and record any remaining limitation in [memory.md](memory.md).

If a gate fails, fix the relevant task and rerun the affected checks before release. Future roadmap items do not block v1 unless the team deliberately changes the [PRD scope](prd.md#v1-mvp-scope).

## Related documents

- [prd.md](prd.md): user flows, scope, and acceptance criteria.
- [architecture.md](architecture.md): components, API, storage, security, and deployment contract.
- [design.md](design.md): widget and dashboard interactions.
- [rules.md](rules.md): engineering conventions and completion gate.
- [task.md](task.md): numbered implementation tasks.
- [memory.md](memory.md): active phase, decisions, and recorded outcomes.
