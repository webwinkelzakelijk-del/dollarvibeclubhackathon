# Lane L — Showcase ("show off your work"): evidence

All screenshots are from a local dev server (PGlite) at 1440x900 (desktop) and 390x844 (phone).
"Ortega Studio" / Maya Ortega is a **fictional** test account. It was created through the real path
(signup, simulated payment, API key, `POST /api/v1/drafts`, submit, admin approve), so no invented
projects, quotes or availability ever appear on a real brand's room. The seed rooms only show
demo-labelled content taken from the brief (`12-…`, `13-…`, `14-…`).

| File | What it shows |
|---|---|
| `01-work-tab-*` | Profile tab **Work** (replaces the host's "Featured work", same id `work`): "Hear from the owner" waveform player + availability card |
| `02-work-projects-github-*` | Project cards: uploaded cover (re-encoded WebP) or generated SVG cover, "built with" tags, **GitHub cards** (stars, forks, language, last push; cached 1 h in Postgres) |
| `03-demo-embeddable-*`, `04-demo-embeddable-phone-frame-desktop` | **Play the demo inside the room**: sandboxed iframe (`allow-scripts allow-forms allow-popups allow-same-origin`, `referrerpolicy=no-referrer`) in a browser frame / phone frame |
| `05-demo-not-embeddable-*` | Site refuses framing (CSP `frame-ancestors 'none'`, checked server-side): rich preview card + "Open demo ↗" |
| `06-milestones-tab-*` | Profile tab **Milestones**: dated timeline, newest first |
| `07-testimonials-tab-*`, `08-testimonial-form-*` | Profile tab **Testimonials** + the visitor submission form |
| `09-testimonial-sent-pending-desktop` | Visitor submission is stored as *pending* (owner approves before it shows) |
| `09b-testimonial-rate-limited-phone` | Same visitor fingerprint after 3 submissions in an hour: rate limit (429) |
| `10-profile-actions-more-menu-*` | ProfileActions: **Hire** + **Hear from the owner** (currently in the host's "More" menu, see report) |
| `11-hire-sheet-*` | Hire sheet: status, services, rate, response time, "Book a call ↗" |
| `12-seed-tommy-milestone-*` | Seed room: "305K YouTube subscribers — 3 Dec 2026" (from the brief), labelled Demo |
| `13-seed-colateral-work-*` | Seed room: CoLateral's own product as a demo-labelled project |
| `14-seed-empty-testimonials-*` | Seed rooms have no invented quotes: "Be the first to leave a testimonial" |
| `15-map-pills-*` | Map: "Available" pill + speaker icon on Ortega Studio's doorstep (constant screen size via `var(--iz)`) |
| `24-map-3d-engine-desktop`, `25-map-3d-pill-opens-work-tab-desktop` | Same pill in `?engine=3d`; clicking it opens the Work tab |
| `16-…` to `23-…` | `/dashboard/showcase`: projects (drag + ↑/↓ reorder, cover upload, embed status), milestones (+ share to followers via Lane G), testimonial moderation (approve / hide), availability, **audio intro recorded in the browser** (MediaRecorder, fake mic in Playwright), saved take |
| `mcp-calls.txt` | Real MCP session against `/api/mcp` with an API key: `tools/list` shows all six tools; `add_project`, `list_showcase`, `reorder_projects`, `add_milestone`, `add_testimonial`, `set_availability`; rejected: `javascript:` booking URL, `169.254.169.254` demo URL, another member's room |
