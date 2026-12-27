# PinDrop: v1 interface and interaction design

This design implements the flows in [prd.md](prd.md) and the security and data contract in [architecture.md](architecture.md). PinDrop should feel like a focused developer tool that clients can use without instruction: calm surfaces, direct labels, and technical details available when needed.

## Visual system

Use a system UI font stack (`ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`) in both apps. Use a monospace stack for URLs, selectors, script tags, IDs, and error text. The dashboard uses Tailwind tokens; the widget ships its own equivalent CSS inside the Shadow DOM and does not inherit host-page colors or typography. No external font, image, or icon service is required. Icons are inline SVG with visible labels where an action could be ambiguous.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `surface` | `#FFFFFF` | `#111827` | Cards, popovers, drawer |
| `canvas` | `#F7F8FA` | `#0B1220` | Dashboard page background |
| `text` | `#111827` | `#F9FAFB` | Main content |
| `muted` | `#4B5563` | `#CBD5E1` | Secondary text; maintain WCAG AA contrast |
| `border` | `#D1D5DB` | `#475569` | Dividers and controls |
| `accent` | `#2563EB` | `#60A5FA` | Primary action and focus |
| `open` | `#B45309` | `#FBBF24` | Open status badge |
| `inProgress` | `#1D4ED8` | `#93C5FD` | In Progress badge |
| `resolved` | `#15803D` | `#86EFAC` | Resolved badge |
| `danger` | `#B91C1C` | `#FCA5A5` | Destructive and error text |

Base spacing is 4 px, with common steps of 8, 12, 16, 24, and 32 px. Controls have at least 44 px touch dimensions in the widget; dashboard controls are at least 40 px high. Cards use an 8 px radius, popovers 12 px, and the launcher a pill radius. A 2 px focus ring uses `accent` plus an outer surface halo. Theme follows `prefers-color-scheme` at first visit, with a stored dashboard choice; the widget follows the guest OS preference so it does not depend on the host page theme. Status always includes a text label or accessible name, never color alone.

Dashboard layout: 240 px left navigation on wide screens; compact top navigation under 768 px. Main content max width 1440 px. Lists can horizontally scroll only for metadata columns on narrow screens; primary actions remain visible. Empty states explain the next action. Loading uses skeletons for stable layout. Error states use plain language, retry, and preserve form input.

## Widget UI and states

The widget mounts one fixed-position launcher at the lower right with 16 px edge spacing and safe-area insets. It avoids altering host layout and uses a high but bounded stacking level. Its shadow root contains all visible pieces. A host may already have an overlay at that corner; the launcher can be dragged within the viewport in a later version, while v1 provides a left/right placement option through the script data attribute `data-pindrop-placement="left|right"` (default right).

| State | Visible behavior | Main interaction |
| --- | --- | --- |
| Loading | Small disabled launcher with progress label | Wait for bootstrap; no host-page click interception |
| Ready | Pill labeled **Feedback** with pin count | Open panel or enter Comment Mode |
| Comment Mode | Pill reads **Exit comment mode**; pointer crosshair; translucent outline on hovered usable element | Click target to open composer; `Escape` exits |
| Composer | Anchored popover near click, moved into viewport if needed; message, display name, log preview with clear control | Submit, cancel, or retry; keep unsent text on failure |
| Pins | Numbered badges positioned at anchors; color and accessible status label; approximate anchors have dotted outline | Activate badge to open thread |
| Thread | Drawer from right on desktop, bottom sheet on narrow viewports; original comment, replies, metadata summary, reply field | Reply, close, or return focus to badge |
| Unavailable | Compact launcher message for missing/expired/revoked link or disallowed origin | Explain that the owner must share a new valid link; no feedback data displayed |
| Offline/error | Non-blocking status message with retry action | Preserve composer draft and use last successfully loaded pins only |

Hover highlighting uses an overlay element inside the shadow root positioned from the target bounding box; it must not write classes or styles to the target. Comment Mode does not capture clicks on the widget itself. It intercepts a target click only when a valid review session exists and a usable target is under the pointer. It pauses while the composer is open. The composer allows `1–3000` characters after trimming and a `1–80` character display name; both show counts or validation near the field. The log preview lists up to 10 `console.error` text entries and states that these will be attached. Clearing the list clears only the pending capture; it does not change the page console.

Pin badges show page-local numbers sorted by creation time and ID. `Open`, `In Progress`, and `Resolved` have distinct fill colors and visible status text in the opened thread. Multiple pins near each other may overlap; on hover/focus the active badge rises above adjacent badges, while narrow screens show a count in the launcher and an accessible pin list in the panel. If selector resolution fails, the badge receives an **Approximate location** tooltip and thread note. Deep-link arrival scrolls the target or fallback coordinate into view, briefly pulses the badge with reduced-motion support, and opens its thread. Page mismatch displays the pin's stored page path and an explicit **Open correct page** link.

The widget makes no guest status changes in v1. Owner replies and status updates appear after refresh or the next manual reload of pins; real-time sockets are outside v1. UI copy avoids implying instant collaboration.

## Dashboard screens

### Auth and shell

- **First-run registration:** Installation name/brand header, owner email, password, password requirements, and submit. Once the bootstrap user exists, this route shows a registration-closed message and login link. Concurrent registration is resolved server-side.
- **Login:** Email and password, visible field errors, generic invalid-credentials message, and recovery guidance to the self-host operator. Password-reset email is outside v1.
- **Shell:** Projects navigation, current project context, theme control, account menu, and logout. Session-expired redirects to login and preserves the intended dashboard route when safe.

### Projects list and project detail

- **Projects list:** Search by local text filter, cards or compact rows with name, staging URL, allowed-origin count, server-provided open-pin count, last widget seen, and archived state. Primary action is **New project**. Empty state explains the staging-origin requirement.
- **Project form:** Name, canonical site URL, and editable exact-origin chips. Validate HTTPS in production; allow localhost HTTP in development. Explain that allowed origins restrict guest widget requests. Archive requires an explicit confirmation and disables guest writes; unarchive is available to the owner.
- **Project detail:** Setup status, public key, site URL, allowed origins, **Copy script tag** button, **Create review link**, and review-link list showing label, creation, expiry, and revocation. Setup status reads **Widget connected** only after `lastWidgetSeenAt` exists.
- **Script copy modal:** Syntax-highlighted script tag, copy confirmation, placement instructions, sample CSP directives for `script-src` and `connect-src`, and a note that the tag must be present on every reviewable page. Show `data-pindrop-placement` as an optional attribute.
- **Review-link creation:** Label and expiry (1–30 days, default 14). After creation, show the full URL and copy action once; warn that the raw token cannot be retrieved later. Revocation has a confirmation dialog. Existing link rows never display a token.

### Feedback Kanban and List

The default is a responsive List view with a Kanban toggle. Both show the same server-filtered data and the same three statuses. Filters: status, page path, device class, and clear-all. The page-path filter accepts a path prefix such as `/pricing`; it does not accept a full URL. A result count and loading state reflect active filters. Pagination uses the API cursor; Kanban may show **Load more** per filtered status view, while List uses a single **Load more** action. Status changes have an explicit menu; drag-and-drop is outside v1 so keyboard and touch users have identical controls.

List rows show status, shortened first-message preview, page path, guest name, device, reply count, and created date. Kanban cards show the same essentials. Selecting a row/card opens the Pin detail side panel without losing filters or scroll position. Empty filter results offer **Clear filters**.

### Pin detail panel

The panel shows the first comment and all replies in chronological order, author name/kind, timestamps, a plain-text reply composer, and an owner-only status selector. Technical metadata appears in a disclosure section: page URL, CSS selector, normalized offsets, viewport, browser, device, user agent, and captured error lines. Long values wrap or scroll inside their field; copy controls never expose a token. A badge notes an empty selector or approximate anchor. **Open on site** creates a fresh 14-day review token via the owner API and opens the deep link in a new tab; the UI names the expiry and offers a copy action. If a popup is blocked, show a copyable link. This action is intentionally explicit because it creates a new bearer review link.

## Accessibility and responsive behavior

- Use semantic buttons and form labels. Launcher, pin badges, close controls, status menus, and errors have meaningful accessible names and live-region announcements where state changes matter.
- Keyboard sequence: launcher → Comment Mode or pin list → pin → thread → reply. `Escape` first closes the topmost popover/drawer and returns focus to its trigger; when no overlay is open it exits Comment Mode. Opening a modal or composer traps focus until closed. The widget must not trap focus while idle.
- Provide a keyboard route to place feedback: in Comment Mode, `Tab` can focus eligible page elements and `Enter` selects the focused element's center as the anchor. A **Comment on page** fallback anchors to the viewport center when no eligible element can be focused.
- Respect `prefers-reduced-motion`; no essential information depends on animation. Hit targets are at least 44 × 44 CSS px in the widget. Text and interactive controls meet WCAG 2.2 AA contrast targets.
- At 320 CSS px, the composer and drawer fit within the viewport with safe-area padding; use vertical scrolling inside overlays and prevent the host page from being permanently scroll-locked. On touch, tapping Comment Mode then an element opens the composer; no hover is required.
- Dashboard has visible focus, form error association, route titles, skip link, and responsive navigation. Automated checks complement the manual keyboard and mobile smoke checks in [rules.md](rules.md).

## Related documents

- [prd.md](prd.md): users, flows, scope, and acceptance criteria.
- [architecture.md](architecture.md): API, storage, anchoring, and security.
- [rules.md](rules.md): code and verification conventions.
- [task.md](task.md): implementation order.
- [build-plan.md](build-plan.md): milestones and verification evidence.
- [memory.md](memory.md): durable project decisions.
