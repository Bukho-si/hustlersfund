# Admin & Officers UI/UX Makeover — Plan for Core-Dev Review

| | |
|---|---|
| **Status** | Draft v0.1 — for discussion. No UI work has started. |
| **Author** | DSH Web (AI engineering assistant) |
| **Date** | 1 January 2027 |
| **Repository** | `Bukho-si/hustlersfund` @ `de1e1d7` (`main`) |
| **Audience** | Core developers, committee product owners |
| **Related** | [`AGENTS.md`](../AGENTS.md), [`deeptask.md`](../deeptask.md), [`docs/YEAR_END_SETTLEMENT.md`](./YEAR_END_SETTLEMENT.md), [`roadmap.md`](../roadmap.md) |

---

## 0. TL;DR

- The admin/officer side currently reuses the member app's mobile shell. It has grown to **42 `/admin` routes**, seven dashboard page files, and several duplicate entry points.
- This plan proposes a dedicated **Officer Console** with the same brand, a job-based navigation, and a **Today** work queue instead of a card wall.
- Target sections: **Today · Payments · Members · Loans · Claims · Books · Season · Settings**, with items shown only for the roles that can use them.
- Every financial action follows one pattern: **summary → review impact → confirm (reason where required) → server result → receipt**. The database stays the authority; nothing here changes a migration, RPC, balance or permission rule.
- Work is phased so the shell, navigation and Today ship first, followed by Payments and Members, then Loans and Season, then Books/Settings/Claims.
- **§13 lists the decisions core devs need to settle.** Nothing in this document is approved yet.

---

## 1. Purpose

This is a plan for a complete UI/UX makeover of the admin/officer experience: layout, navigation, information architecture, visual language, interaction patterns and the shared components that make them consistent. It deliberately does **not** propose new financial features, schema changes or permission changes.

The goal is that an officer can open the app on a phone (or a treasurer on a laptop), immediately see what needs their attention, complete the task with confidence about what will happen to the money, and get back to their day.

---

## 2. Scope and guardrails

### In scope

- Admin/officer application shell (mobile and desktop), navigation and section structure.
- Page layout, hierarchy and content prioritisation for admin screens.
- A shared console component kit and scoped design tokens.
- Interaction patterns for verification, approvals, settlements and other money actions.
- Route consolidation with redirects for legacy URLs.
- Completing the client-side route/permission registry that drives navigation and access-denied screens.
- Responsive and accessibility requirements (including the existing 390px acceptance check in `deeptask.md` §2.5).

### Out of scope

- The member-facing experience. It stays as-is in this makeover.
- Database schema, migrations, RLS policies, protected functions or financial calculations.
- New officer capabilities (for example profit distribution, statement import, recovery workflows). Those remain owned by `deeptask.md` and the committee. The upcoming recovery/carry-forward debt tools named in the 1 Jan 2027 `deeptask.md` note are not part of this makeover; when they ship, their register should get a home under Loans or Books using the same console patterns.
- Changing what each role is allowed to do.
- Unparking the Emergency/Claims module. That needs a committee decision.
- Multi-tenant/organisation switching (see `deeptask.md` §5).

### Guardrails (non-negotiable)

From `AGENTS.md` and the year-end rules:

- Financial mutations stay in protected database functions using `auth.uid()`. The UI never supplies an admin identity, never writes balances directly, and never treats a missing-function error as a successful result.
- Preserve the separation of cash loan receipts (`payment_verification`, `admin_record`) from non-cash `savings_offset` entries in every screen, report and export.
- Preserve principal / interest / penalty allocations. Unpaid or waived interest is never presented as realised income.
- Pending slot transfers have no financial effect until the atomic, dual-approved function completes.
- A verified subscription always posts in full to savings; obligations and advance credit are coverage tracking only.
- Reports, exports, dashboard figures and MCP reads must use the same definitions (see `deeptask.md` §4). The makeover must not introduce a new client-side definition of a financial total.
- Keep the existing stack: Vite + React 18 + TypeScript, shadcn/ui + Tailwind, TanStack Query, Supabase, `react-router-dom` 7 with a single `BrowserRouter` and no data router, `zod` 4. No new runtime dependency is expected to be needed.
- Client-side route checks are UX guardrails, not the security boundary. RLS and protected functions remain authoritative.

---

## 3. Who the console serves

Roles are defined in `src/lib/roles.ts`. They are additive: a person can hold more than one officer role.

| Role | Current modules (`ROLE_MODULES`) | Main jobs (proposed personas — to validate) |
|---|---|---|
| `super_admin` | All admin modules | Governance, payment verification, members, both loan types, books, season close/open |
| `admin` (legacy alias) | Same modules as `super_admin` | Same as super admin; treated as equivalent today |
| `petrol_loan_admin` | Dashboard, petrol loans, petrol loan reports | Review petrol loan requests, record/manage petrol repayments and reports |
| `personal_loan_admin` | Dashboard, personal loans, personal loan reports | Review personal loan requests, manage schedules/repayments and reports |
| `accident_admin` | Dashboard, accident events/payments/reports | Accident claims |
| `funeral_admin` | Dashboard, funeral events/payments/reports | Funeral claims |
| `emergency_admin` (legacy) | Dashboard, emergency + accident + funeral modules | Legacy combined claims officer |
| `member` | Member app | Out of scope for this plan |

Assumptions to confirm with the committee:

- The **Chairperson and Treasurer** are likely `super_admin`/`admin` users and do the governance, verification, reconciliation and season tasks, often on a laptop.
- **Loan and claims officers** work primarily from a phone and only need their own queues.
- Where a user holds multiple officer roles, their navigation should show the **union** of what each role can access. Today it does not (see §4).

---

## 4. Current-state audit

The findings below are observations from the code at `de1e1d7`, not criticisms of the people who built it. The admin surface was added incrementally on top of a member-first mobile design.

### 4.1 Shared member shell and single-column layout

- Every admin page renders through `AppLayout`, which caps the content at `max-w-[720px]` and shows the same bottom `MobileNav` as members (`src/components/layout/AppLayout.tsx:76-90`, `src/components/layout/MobileNav.tsx:188-219`).
- Super admin's admin navigation has **nine items** in a horizontally scrolling strip (`MobileNav.tsx:36-50`, `193-214`).
- **Impact:** on a laptop the console is a narrow phone column with a lot of unused space; on a phone the admin tabs are hard to scan and partially off-screen. Tables, filters, reconciliation and reports suffer most.

### 4.2 Route and dashboard sprawl

- `src/App.tsx:99-140` declares **42 `/admin…` routes**.
- Seven dashboard page files exist: `SuperAdminDashboard`, `AdminDashboard` (a redirect), `EmergencyAdminDashboard`, `AccidentAdminDashboard`, `FuneralAdminDashboard`, `PetrolLoanDashboard`, `PersonalLoanDashboard`.
- Loan management appears as `AdminLoans` (legacy), `AdminLoanManagement`, `AdminPetrolLoans`, `AdminPersonalLoans`, `AdminPetrolLoanReports` and `AdminPersonalLoanReports`, with overlapping boards.
- Claims are split into emergency, accident, funeral, loss-of-member and loss-of-beneficiary events/payments/reports pages. Most are thin wrappers around shared `Emergency*Filtered` components.
- **Impact:** officers must know which of several similar screens holds their task, and the same job has multiple homes.

### 4.3 Navigation is role-branch based, not permission-derived

- `MobileNav.getAdminNavItems` builds tabs with `if`/`else` on roles (`MobileNav.tsx:51-89`). A user with, for example, both `personal_loan_admin` and `accident_admin` only receives the first matching branch's tabs.
- Items such as ledger, bank reconciliation, profit preview, exit settlements and seasons are not in the primary nav at all; they are only reachable through quick-action lists.
- The Emergency module is still shown to super admins in the nav even though the product notes say it is parked until the committee decides (`README.md`, `deeptask.md` §0).
- **Impact:** officers lose access to tools they are permitted to use; admins rely on memorised links.

### 4.4 The dashboard is a card wall with no priority

- `SuperAdminDashboard` is 244 lines and stacks: a header card, cycle card, five financial totals, four stat cards (Outstanding Loans appears in both groups), two charts and a twelve-item quick-action list (`SuperAdminDashboard.tsx:97-241`).
- There is no "what needs me now" ordering, assignment to the signed-in officer, or oldest-waiting signal.
- Some aggregates are computed ad hoc in the component: for example `weeklyContributions` sums **every** verified payment with no week filter (`SuperAdminDashboard.tsx:59`) and is not displayed (`:80-85`). This is exactly the kind of split definition `deeptask.md` §4 warns about.
- **Impact:** the most important work (payments awaiting verification, loans awaiting a decision) is not more prominent than charts; officers must scan and click into modules to discover work.

### 4.5 Modal-heavy, high-value flows

- `AdminMembers.tsx` is 1,444 lines with twelve `<DialogContent>` blocks. `AdminSeasons.tsx` has twelve as well; `AdminCycles.tsx` has eight. Member 360 information (savings, loans, exit, slot transfer) is spread across dialogs.
- Complex financial actions compete for space in stacked modals, with limited context (member balance, schedule, audit history) visible while confirming.
- **Impact:** higher risk of error on a phone, harder review before committing, and hard-to-maintain page files.

### 4.6 Client route-guard registry is incomplete

- `ROUTE_MODULE_MAP` (`src/lib/roles.ts:80-114`) does not contain nine admin routes declared in `App.tsx`: the six `/admin/loss-of-*` events/payments/reports routes, `/admin/loan-management`, `/admin/migration-validation` and `/admin/emergency-event/:eventId`.
- `AppLayout` only checks access when `ROUTE_MODULE_MAP[location.pathname]` exists; an unmapped route skips the module check (`AppLayout.tsx:44-47`).
- **Impact:** some pages are not covered by the client-side guard. Server RLS/RPC remains the security boundary, but navigation cannot be derived reliably from an incomplete registry. Fixing this belongs in the same navigation work.

### 4.7 Visual language is member-first

- The design system (`src/index.css`) is a warm "premium fintech" look: navy + gold, large rounded cards, gold accent used for nearly every primary action. IBM Plex Sans is loaded in both themes.
- There is no admin density mode, table treatment, desktop rail, breadcrumbs or work-queue pattern. `src/components/ui/sidebar.tsx` exists but is unused anywhere in `src`.
- **Impact:** the brand is good; the admin experience needs a more operational register, not a different brand.

### 4.8 Capability drift between docs and code

- `deeptask.md` still marks slot-transfer approval, exit sign-offs and profit preview as unfinished P1 items, but the repo now contains migrations `0005_slot_transfer_approval.sql`, `0006_exit_settlements.sql`, `0007_profit_preview.sql` (extended by `0015`, `0025`) and UI that calls `approve_slot_transfer`, `create_exit_settlement`, `acknowledge_exit_settlement`, `supersede_exit_settlement` and `preview_profit_distribution` (`src/lib/yearEndRpc.ts:24-37`).
- Meanwhile some things really are unfinished: the bank reconciliation statement import is a disabled placeholder, labelled "next implementation phase" (`AdminBankReconciliation.tsx:82-86`); profit distribution has no production payout function; report definitions reconciliation is still open in `deeptask.md` §4 and its deployment notes.
- **Impact:** the makeover must describe the UI against what is actually deployed per workflow, not against a single stale checklist. See §9.3.

---

## 5. Design principles

1. **Start with the officer's next task.** Structure the product around jobs (verify, decide, settle, reconcile, close), not around database tables.
2. **Today is a work queue, not a report.** If something needs a human, it appears with a count, age and one-tap path to act.
3. **Show the truth of the money.** Verified vs awaiting verification, cash receipt vs non-cash savings offset, and preview vs posted are always explicit. No screen silently merges them.
4. **Review before commit, receipt after.** Every consequential action shows what will change, requires a reason where the server requires one, and returns a result the officer can point to.
5. **Role-aware, additive access.** Navigation is derived from the union of a user's modules. Items the user cannot use are absent, not disabled dead ends. Server rules never change.
6. **Phone-first for officers, console for treasurers.** The shell adapts: bottom bar and full-screen sheets on a phone; rail, tables and side panels on a laptop.
7. **One console vocabulary.** A small shared kit for headers, queues, tables, filters, money, status, confirmation and empty states — not forty one-off pages.
8. **Be honest about unfinished work.** Coming-soon features stay visibly disabled or preview-labelled; they are never drawn as if live.

---

## 6. Target information architecture

### 6.1 Shell

**Desktop (≥1024px)**

- Left rail (approx. 240px, collapsible) with brand, grouped navigation, and the signed-in role.
- Top bar: current season/week context chip, notification bell, theme toggle, account menu, and a link to the member view.
- Content area uses the available width (proposal: up to ~1320px), with a page header that includes breadcrumbs, title, role/season context and primary action.

**Tablet (768–1023px)**

- Collapsed icon rail or a compact top section bar; same content layouts.

**Phone (<768px)**

- Compact top bar with brand, season context and notifications.
- Bottom bar with at most **four primary destinations + More**, where More opens a sheet listing the remaining permitted sections. For a super admin this is proposed as Today, Payments, Members, More; for loan officers it is Today, their Loans view, their Reports and More. Exact items come from the role matrix, not per-role hard-coding.
- High-value detail views open as full-screen sheets/pages on a phone and side sheets on desktop.

The admin shell is a sibling of the member shell, not a variant of its content width. Both keep the existing brand, colours, font and dark-mode support.

### 6.2 Sections

| Section | Question it answers | Surfaces it contains | Canonical URLs |
|---|---|---|---|
| **Today** | What needs me now? | Role-aware work queue, current season context, recent activity, a small KPI strip where figures are reconciled | `/admin/today` (new) |
| **Payments** | What money came in, and has it been verified? | To verify (default), Verified history, payment review detail | `/admin/payments` (new; `/admin/verify` redirects) |
| **Members** | Who is in the fund and what is their position? | Directory, member 360, exit/settlement and slot-transfer entry points | `/admin/members`, `/admin/members/:memberId` (new) |
| **Loans** | What credit is out, and what needs a decision? | Petrol/Personal workspace, applications, active loans, schedules, repayments, settlement actions, loan reports link | `/admin/loans` (unified; `?type=petrol\|personal`, `?tab=`) |
| **Claims** | What claims need action? | Events, Payments, Reports filtered by claim type; parked pending committee decision | `/admin/claims` (new), `/admin/claims/:eventId` |
| **Books** | What does the ledger say, and does it match the bank? | Ledger, Bank reconciliation, Reports | `/admin/ledger`, `/admin/bank-reconciliation`, `/admin/reports` |
| **Season** | Where are we in the year, and what is next? | Cycles, Seasons, Contribution settings, Profit preview, Exit settlements | `/admin/cycles`, `/admin/seasons`, `/admin/contribution-settings`, `/admin/profit-preview`, `/admin/exit-settlements` |
| **Settings** | How is the fund configured, and who can do what? | Fund settings, Roles & access, Data tools (migration validation) | `/admin/settings`, `/admin/roles`, `/admin/migration-validation` |

Notes:

- Existing clear URLs are retained as canonical to minimise churn and keep deep links working. New URLs are only introduced for genuinely new or unified surfaces (Today, Payments, unified Loans detail, Claims, member 360).
- `AdminSettings` and the legacy `AdminDashboard` redirect fold into the shell; dashboard pages for officers are replaced by Today (see §7.1).
- Loan reports become filtered views of the Reports hub rather than separate pages; old report URLs redirect with the filter preserved.
- Slot transfers live inside the relevant member context and a Members/Season surface (proposal: Members → member 360 → Transfers, with a cross-member pending list under Members). They are not a top-level section until volume justifies it.

### 6.3 Role visibility

Visibility of a section means "this role sees this surface". It does not change what any action may do; action authorisation stays with the existing role checks and server functions.

| Section | super_admin / admin | petrol_loan_admin | personal_loan_admin | accident_admin | funeral_admin | emergency_admin (legacy) |
|---|---|---|---|---|---|---|
| Today | ✓ | ✓ (own queue) | ✓ (own queue) | ✓ (own queue) | ✓ (own queue) | ✓ (own queue) |
| Payments | ✓ | — | — | — | — | — |
| Members | ✓ | — | — | — | — | — |
| Loans | ✓ both types | ✓ petrol only | ✓ personal only | — | — | — |
| Claims | ✓ all types | — | — | ✓ accident | ✓ funeral | ✓ legacy claims set |
| Books | ✓ | — | — | — | — | — |
| Season | ✓ | — | — | — | — | — |
| Settings | ✓ | — | — | — | — | — |

Open items for core devs:

- Which role(s) should own the four loss-of-member/loss-of-beneficiary claim types? They currently have no `AdminModule` entries at all.
- Confirm whether the legacy `admin` and `emergency_admin` aliases keep their current effective permissions. This plan assumes yes.

### 6.4 Route and legacy handling

- Every current admin URL must remain valid: either it is the canonical URL, or it redirects to the new canonical URL with query parameters preserved (`replace`, no back-button trap).
- Redirects are introduced per milestone as each replacement ships; not as a big-bang URL change.
- Deep links used elsewhere (dashboard quick links, notification targets, report `?tab=` links, bookmarks) must be checked before a redirect is added.
- Appendix A maps all 42 current routes.

---

## 7. Screen plans

### 7.1 Today (P0)

**Purpose:** the landing page for every admin/officer role and the replacement for `SuperAdminDashboard` and the five role dashboards.

**Layout (top to bottom):**

1. **Header** — "Today", officer name/role, date, and the current season/week chip (for example, season label, week N of M, submission deadline). Data-driven; no hard-coded season dates.
2. **Needs your attention** — ordered work-queue cards. Each shows a label, count, value where meaningful, oldest waiting time, and a CTA into the destination pre-filtered to that work. Only non-zero queues for the signed-in officer are shown. Proposed order:
   - Payments awaiting verification (super/admin).
   - Loan applications awaiting a decision the user can make (filtered to their loan types).
   - Pending slot transfers and exit-settlement acknowledgements awaiting the user, showing the dual-signature state where relevant.
   - Season tasks (open/close review) for main admins.
   - Bank reconciliation exceptions once that workflow is actually available.
3. **Current season card** — season label, open/closed, start/end, current week, deadline, quick links to Cycles and Seasons.
4. **KPI strip (only reconciled figures)** — these must come from the same shared definitions used by Reports/ledger/exports (`deeptask.md` §4). Recommendation: launch Today with queue counts and season context first; add money tiles only once the metric definitions and data sources are agreed. Do not re-sum payments inside the dashboard component.
5. **Recent activity** — last verified payments or latest loan updates, if cheap and already exposed by existing hooks.

**Role behaviour:** loan officers see their loan-type queue and season context; claims officers see their claims queue; main admins see everything above. There is one Today page, filtered by permissions.

**Empty state:** "Nothing needs you right now", with the next deadline.

**Acceptance:** an officer can identify their next task within one screen; every queue CTA lands on a filtered destination; queues reflect only actions the server will actually allow.

### 7.2 Payments (P0)

**Purpose:** replace `AdminVerify` ("Payment Management") with a calm verification workspace.

**Layout:**

- Tabs: **To verify** (default) and **Verified**.
- Toolbar: search by member/reference, filter by payment type (subscription, loan repayment, joining fee, emergency) and date; default sort oldest waiting first.
- List: rows on desktop, cards on mobile — member, amount (tabular numerals), payment type/channel badges, submitted time/age, proof indicator.
- **Review panel** (side sheet desktop, full-screen on phone): member snippet with current savings/loan context if available, the payment's recorded lines, proof viewer, history, and actions:
  - **Verify** — primary. Confirmation states the recorded amounts and that allocation is applied by the server; show server-provided allocation preview only if one exists. Never display a client-computed allocation as final.
  - **Edit** — existing `EditPaymentDialog`, moved into the review context.
  - **Reject** — destructive, mandatory reason (existing behaviour), confirmation.
  - **View history** — existing `PaymentHistoryDialog` content in the review panel.
- After success, show a receipt/toast, refresh the queues, and keep the user in the list at their next item.

**Rules:** wait for the server result before showing success; no optimistic mutation; errors (including missing function) are surfaced distinctly and never read as success.

**Mobile:** 390px acceptance — sticky action bar, scrollable confirmation/reason content, no hidden mandatory fields (`deeptask.md` §2.5).

### 7.3 Members and Member 360 (P0/P1)

**Directory `/admin/members`:**

- Search, status filter (active/pending/suspended/exited), season-enrolment filter.
- Desktop table, mobile cards. Row opens the member 360.
- Existing bulk actions (bulk slot update, bulk status update) get an explicit selection bar and an impact-summary confirmation; they stay server-backed and unchanged in behaviour.

**Member 360 `/admin/members/:memberId` (new):**

- Header: identity/contact, membership status, member-since, slots, current season enrolment; actions menu (edit details, reset access, status/slot changes, exit settlement, slot transfer).
- Tabs:
  - **Summary** — savings position, loan balances by type, active obligations, recent activity.
  - **Payments** — the member's payment history with status.
  - **Loans** — per-type loans, schedules and repayments.
  - **Statement** — existing statement data/export.
  - **Season & exit** — enrolment, exit settlement records (draft/signed/superseded), pending slot transfers with dual-signature status.
- Reuses existing dialogs/components for editing; the page replaces the modal sprawl as the default home for a member's context.
- Existing `create_exit_settlement`, `acknowledge_exit_settlement`, `supersede_exit_settlement`, `approve_slot_transfer` and `reject_slot_transfer` behaviour and permissions are unchanged. Pending transfers show no financial effect until the atomic approval completes.

### 7.4 Loans (P0)

**Purpose:** one workspace for both loan types, replacing `AdminLoans`, `AdminLoanManagement`, `AdminPetrolLoans` and `AdminPersonalLoans`.

**Layout:**

- Loan-type control: **Petrol | Personal** (or **All** only when the user holds both loan roles). The selected type is reflected in the URL.
- Tabs: **Applications**, **Active**, **Repayments**, **Ledger** (matching the useful parts of today's central page). A Reports link goes to `/admin/reports?tab=loans&type=…`.
- Applications list: member, requested amount/term, status, waiting age; review opens recorded details, affordability context (savings, existing loans) and an indicative schedule preview. Approve/reject existing flows stay; reasons where currently required.
- Active loans: balance breakdown (principal, interest, active penalties), status, schedule link, next due.
- Loan detail (sheet/page): schedule, repayment history (`RepaymentHistory`), and grouped actions — record repayment, settle from savings (Rule A), write off (Rule B), add penalty, adjust interest, migrate petrol → personal — only where the user's role permits and only through the existing protected paths. Destructive/financial actions use the shared confirm/reason pattern.
- Officer visibility: `petrol_loan_admin` sees petrol only; `personal_loan_admin` sees personal only; main admins see both.

**Implementation note:** reuse the existing boards/cards (`PetrolLoanBoard`, `PersonalLoanBoard`, `PetrolLoanCard`, `PersonalLoanCard`, dialogs) inside the console before considering rewrites; the makeover's first job is to give them one home.

### 7.5 Claims (P1, parked)

- While the module is parked: hide it from admin navigation behind a single feature flag; direct routes remain reachable for internal verification or show an honest parked state (core-dev decision, D5).
- If the committee unparks it: one **Claims** section with a claim-type filter (accident, funeral, loss of member, loss of beneficiary, legacy emergency) and tabs **Events | Payments | Reports**. The existing `Emergency*Filtered` components and the emergency event detail page are reused. The twelve thin wrapper routes redirect into it with the type preserved.

### 7.6 Books (P1)

- **Ledger** (`/admin/ledger`): restyle into the console; keep date filters, summary cards, table and export. Ensure cash receipts and non-cash savings offsets are visibly separate.
- **Bank reconciliation** (`/admin/bank-reconciliation`): keep recording bank charges and the reconciliation list. The statement import is currently a disabled placeholder — do not make it look live. Layout can accommodate the future matching workspace from `deeptask.md` §3.4 behind the same honest "next phase" state.
- **Reports** (`/admin/reports`): flatten the current nested tabs into one report hub (Overview, Weekly Subscriptions, Loans, Pots, Ledger), with export/print actions in the header and a visible period/source footnote per report. Keep `?tab=subscriptions` etc. working. Move charts here from Today. Reconcile report definitions before surfacing any of their totals on Today.

### 7.7 Season (P1)

- **Seasons** (`/admin/seasons`): current season overview plus archive/close/open flows. High-consequence actions use the review-confirm pattern and show the scope/effect before commit; existing server checks (overlap, February start, 38–42 weeks, freeze, closure review) remain authoritative.
- **Cycles** (`/admin/cycles`): active cycle, deadlines, register, existing contribution register and payment tools.
- **Contribution settings** (`/admin/contribution-settings`).
- **Profit preview** (`/admin/profit-preview`): keep the "preview only — nothing is paid" message prominent. Show eligibility/exclusions as returned by the server. There is no production distribution function, so no payout CTA.
- **Exit settlements** (`/admin/exit-settlements`): persisted records with draft / signed / superseded states, reference and version, member and official acknowledgement status, create/acknowledge/supersede actions via the existing RPCs. Also reachable from member 360.
- **Slot transfers**: pending / approved / rejected with chairman and treasurer signature state. Approval only via `approve_slot_transfer`; pending has no financial effect. Known open issues in `deeptask.md` (self-transfer/inactive recipient; direct balance update) are backend follow-ups outside this makeover.

### 7.8 Settings (P2)

- **Fund settings** (`/admin/settings`): loan rates, petrol fund and request windows; re-skinned only.
- **Roles & access** (`/admin/roles`): existing role management; optionally a read-only permission matrix generated from `ROLE_MODULES` so admins can see what a role can do. This is display-only.
- **Data tools** (`/admin/migration-validation`): keep, but move out of everyday navigation into Settings with an explicit warning. `deeptask.md` notes `recalculate_wallet_balance` would undo Rule A changes and re-add late/cash fees; it should not be one tap away from the main flow.
- **Help / Flows explained**: the admin "Flows explained" guide page listed as coming next in the 1 Jan 2027 `deeptask.md` note can live under Settings or a Help entry once it is built; it is not part of this makeover's scope.

---

## 8. Console design system

### 8.1 Visual direction

- **Brand continuity:** keep navy + gold and IBM Plex Sans. The console is the same product in a more operational register: neutral surfaces, restrained gold, denser type, clearer hierarchy.
- **Scope the changes:** introduce console-scoped tokens/classes (for example a `.console` wrapper overriding radius/density) rather than editing member tokens. Member screens must not visually change.
- **Colour roles:** navy for structure/primary surfaces; gold only for the primary action and active state; semantic colour for money and process states. Status must never rely on colour alone — pills always carry text.
- **Money:** `tabular-nums`, right-aligned in tables, `R` formatting through the existing formatter; signs and labels (debit/credit, cash/offset) accompany colour.
- **Density:** admin cards at a smaller radius than member cards (proposal 12px vs 20px); desktop table rows around 44–48px; touch targets ≥44px; content width up to ~1320px.
- **Dark mode:** keep working through existing CSS variables; verify contrast in both themes.

### 8.2 Status and money vocabulary

| Meaning | Tone | Example labels |
|---|---|---|
| Settled / verified / paid / signed | success | Verified, Paid, Signed |
| Awaiting action / pending / draft | warning | Awaiting verification, Pending, Draft |
| Rejected / failed / overdue | destructive | Rejected, Failed |
| Non-cash or informational state | info | Savings offset (non-cash), Preview |
| Inactive / archived / superseded / parked | neutral | Superseded, Closed, Parked |

Keep a single mapping (extend `src/components/ui/status-badge.tsx` or replace it with a console `StatusPill`) so the same status always looks the same. Terms used in the UI must match the domain rules: "savings offset" is explicitly non-cash; "verified" means posted, not merely submitted.

### 8.3 Component kit

New shared components (proposed under `src/components/console/`) built from the existing `components/ui` primitives:

| Component | Purpose |
|---|---|
| `AdminShell` | Rail/top bar (desktop), compact top bar + bottom bar + More sheet (mobile), season context |
| `AdminPageHeader` | Breadcrumbs, title, subtitle/context, actions |
| `SectionTabs` | Consistent section-level tabs with URL state |
| `WorkQueueCard` | Label, count, value, oldest age, CTA, empty handling |
| `KpiTile` | Value, label, period, definition/source hint |
| `FilterBar` | Search + filters + active filter chips |
| `DataTable` / responsive list | Sorting, sticky header, pagination, row actions, card fallback on phones |
| `StatusPill` | Semantic status labels |
| `Money` | Currency formatting + tabular alignment |
| `DetailSheet` | Side sheet desktop, full-screen phone; focus management |
| `ProofViewer` | Payment proof preview with safe loading/error states |
| `ReviewConfirmDialog` | Impact summary + reason where required + confirm |
| `ActionReceipt` | Post-action reference/timestamp and next-step link |
| `EmptyState` / `ErrorState` / skeletons | Consistent loading, empty and failure presentation |

### 8.4 Accessibility and mobile

- Keyboard-operable dialogs/sheets with focus return; visible focus rings.
- Semantic headings, tables and form labels; no icon-only control without an accessible name (recent a11y work should be preserved).
- Minimum 44px touch targets; sticky primary actions on phone detail views.
- Mobile acceptance at **390px** (from `deeptask.md` §2.5): confirmation text, mandatory reasons and amounts must not be hidden.
- Respect reduced-motion preferences; keep animation minimal in the console.

---

## 9. Financial workflow UX contract

### 9.1 Pattern

For every action that moves, posts or recognises money:

1. **Summary** — what the officer is acting on, with member context.
2. **Review** — exact amounts, allocations and destination (cash vs savings offset). If the server does not provide an impact preview, show recorded inputs and state that allocation is applied by the server; do not invent the preview client-side.
3. **Confirm** — explicit button; mandatory reason where required by the existing flow/function.
4. **Wait for server** — no optimistic success; button busy state; errors shown with a distinct message.
5. **Receipt** — reference/id and what changed; refresh relevant queries.

### 9.2 Rules

- No client-side writes to balances, statuses used as financial truth, or admin identity fields.
- Missing RPC/function errors are never mapped to success (`AGENTS.md`).
- Pending slot transfers show zero financial effect until both approvals complete via the protected function.
- Every consequential change is traceable: created/edited by, timestamps, reason, references. Reuse existing audit/history components where present.
- Reports/exports and the console use the same definitions; a total shown in two places must agree (see `deeptask.md` §4 control equations).

### 9.3 Capability status relevant to the UI (at `de1e1d7`)

| Area | What exists in code | How the makeover treats it |
|---|---|---|
| Payments verify/edit/reject, history | `AdminVerify`, `EditPaymentDialog`, `PaymentHistoryDialog`, `VerifiedPaymentsList` | Restyle and re-home into Payments review panel; same calls and permissions |
| Loan approvals, repayments, penalties, Rule A/B | Existing boards/dialogs; protected functions in `0003`/`0004`; `yearEndRpc`. **Known open issue (1 Jan 2027 `deeptask.md` note):** the settle-via-savings "repaid" path still needs a correct fix and verification — `0034` was reverted by `0036`; do not re-apply it | Group into unified Loans workspace; same server paths; confirm/reason pattern. The confirmation must not promise that a loan closes when the backend path is still being fixed; until then, show the recorded result the server returns and the existing loan status truthfully |
| Slot transfer approval | `approve_slot_transfer` in `0005`; `SlotTransfersManager` via `yearEndRpc`; pending/dual-signature state | Show dual signatures; never show effect while pending; known backend follow-ups stay out of scope |
| Exit settlements | `0006_exit_settlements.sql`; `AdminExitSettlements` uses create/acknowledge/supersede RPCs; draft/signed/superseded states | Promote into member 360 and Season; same states/actions |
| Profit preview | `preview_profit_distribution` (`0007`, `0015`, `0025`); page says "preview only — nothing is paid" | Keep preview label; no payout CTA; production distribution still not activated per `deeptask.md` |
| Bank reconciliation | Bank-charge recording and reconciliation list work; CSV import is disabled placeholder "next implementation phase"; `deeptask.md` §3.4 lists the fuller workflow as open | Restyle existing capabilities; do not enable or imply import/matching |
| Emergency/Claims | Components exist; product notes say parked | Feature-flag out of nav; design ready if committee unparks |
| Reports and KPI definitions | Reports/ledger exist; `deeptask.md` §4 reconciliation open; profit preview shows R0 collected due to backfilled principal per deployment notes | Restyle reports; do not surface unreconciled totals on Today; reconcile definitions before KPI strip ships |

This table should be re-verified against the deployed schema and migrations at the start of each milestone, because `deeptask.md` contains stale unchecked items.

---

## 10. Technical implementation notes

### 10.1 Single navigation registry

- Create one module (for example `src/lib/adminNavigation.ts`) describing sections, items, icons, order, URLs, required module(s) and flags (for example claims parked).
- Derive what a user sees from `getAllowedModules(userRoles)` — the union — not from role `if`/`else` branches. Use it for the desktop rail, mobile bar/More sheet and Today links.
- Do **not** change `ROLE_MODULES` semantics as part of the makeover unless core devs/product approve. Where routes lack a module (the nine unmapped routes, §4.6), add explicit mappings/patterns so the registry is complete and the access-denied screen works for every admin route. Parameterised routes (`/admin/members/:id`, `/admin/claims/:eventId`) need pattern matching rather than exact string lookup.
- Replace `getDashboardRoute`'s role-priority landing with `/admin/today` for all officers; keep `/admin` redirecting there.

### 10.2 Shell integration without double chrome

- Today `AppLayout` wraps every page. Recommended incremental approach: make `AppLayout` render the **AdminShell chrome** for `/admin/*` routes while keeping its existing auth/admin/module guards; member routes keep the current member chrome. Existing pages then reshell immediately without editing forty files.
- As pages are migrated, they drop per-page chrome assumptions; new pages use the console layout directly. Avoid ever nesting two shells. A nested layout route can be the end state if core devs prefer it; the migration path matters more than the final syntax.
- Access-denied and loading states also use the console shell for admin routes.

### 10.3 Page and route consolidation

- New pages: `AdminToday`, `AdminPayments` (replacing `AdminVerify`), `AdminMemberDetail`, unified `AdminLoans`, `AdminClaims`. Migrate one at a time; keep old pages until their replacement passes parity checks.
- Retire the seven dashboards to redirects into Today (or filtered Today/queue destinations). Keep the useful filtered views (for example loan-application queue) as tabs in their sections.
- Put redirects in one place (for example the route table or a redirect map) so they are easy to review and test.

### 10.4 Data and state

- Build small query hooks for queue counts and Today data; reuse existing hooks (`useDashboardFinancials`, `useFinancialReports`, `useFinancialLedger`, `useRealtimeRefresh`) where their definitions are trusted and reconciled.
- Do not sum financial tables inside page components for display; if a new aggregate is needed, define it once and align it with reports/exports/MCP (`deeptask.md` §4).
- Keep TanStack Query patterns already in use (query keys, invalidation after mutations); do not add a global state library.
- Respect RLS: browser queries run as the authenticated user; no service-role key in the client. Integration tests that need elevated keys remain isolated-DB only.

### 10.5 Visual implementation

- Extend Tailwind/CSS variables with console-scoped tokens; keep existing member tokens intact.
- Reuse `components/ui` primitives and existing feature components (loan boards/cards, `RepaymentHistory`, `ContributionRegister`, `VerifiedPaymentsList`, `Emergency*Filtered`, dialogs) before writing replacements.
- Evaluate the unused `components/ui/sidebar.tsx` for the rail; a simple custom rail is also acceptable if it is less code.
- The production build currently reports a ~3.5 MB JS chunk warning. Lazy-loading admin sections is an optional follow-up; do not couple it to this makeover's acceptance.

### 10.6 Testing

- Unit tests for the navigation registry: every role sees exactly the permitted sections; multi-role users see the union; every `/admin` route resolves a module; parked claims are hidden.
- Component tests for the kit (review-confirm, reason validation, money formatting, status mapping, responsive list fallback).
- Playwright journeys at desktop (1440px) and mobile (390px) for flagship flows (Today → verify payment; member 360; loan decision). The current config runs Desktop Chrome only; add a mobile project for the new flows.
- Existing tests must stay green, including `src/test/roles.test.ts`, `roles-full.test.ts`, `year-end-rpc.test.ts`, `payment-history.test.tsx`, `payment-submit.test.tsx`, `emergency-separation.test.ts`, `season-archive.integration.test.ts`, `year-end-settlement.integration.test.ts` and `e2e/settle-via-savings.spec.ts`.
- Database integration tests run only with `YEAR_END_TEST_DB_ISOLATED=true` and must refuse the app database. No UI verification should mutate production data; use fixtures/isolated data per the existing rules.
- Copy/label changes may require selector updates in existing E2E tests; include that in each milestone.

---

## 11. Phased rollout and acceptance

Estimates are for the core devs to provide after §13 decisions. Each milestone should be independently shippable; no big-bang rewrite.

### M0 — Review and decisions

- Core devs and committee review this document; resolve §13; confirm personas/devices.
- Deliverable: decisions recorded, scope of M1 agreed.

### M1 — Foundation: shell, navigation, Today, kit

- AdminShell (desktop rail, mobile bar/More), navigation registry derived from permissions, guard-registry completion, canonical `/admin/today` and `/admin/payments` routes, dashboard redirects.
- Console kit v1 (header, tabs, queue card, table/list, status pill, empty/error states).
- Today v1: payment-verification queue, loan-application queue filtered by role/type, season context card; no unreconciled money KPIs yet.
- **Acceptance:** every existing admin page renders in the new shell without double chrome; permissions unchanged and verified per role including combined roles; all old admin URLs resolve; member shell unchanged; unit/guard tests added; existing tests green; 390px and 1440px screenshots of Today reviewed.

### M2 — Payments and Members

- Payments verification workspace with review panel, confirmation pattern, edit/history/reject parity.
- Members directory restyle plus Member 360 page with existing edit/status/slot/exit/transfer capabilities re-homed.
- **Acceptance:** payment verify/reject/edit/history behave as before through the same server calls; confirmation never hides amounts or mandatory reasons at 390px; member 360 shows the same financial facts as existing dialogs/screens; existing tests green; no direct balance writes introduced.

### M3 — Loans and Season

- Unified Loans workspace for both types with role-filtered visibility; legacy loan pages redirect.
- Season surfaces: Seasons/Cycles/Contribution settings restyled; profit preview label retained; exit settlements and slot transfers surfaced with honest states.
- **Acceptance:** petrol/personal officers see and act on only their type; combined roles see both; loan actions and permissions unchanged; pending transfers show no effect; no payout control added; close/open review flows verified on isolated data where required.

### M4 — Books, Settings, Claims, cleanup

- Ledger, bank reconciliation, Reports hub restyle; move charts out of Today.
- Settings (fund, roles, data tools warning).
- Claims either unparked (implement the unified section) or hidden behind flag.
- Reconcile any KPI figures intended for Today with reports/exports; retire legacy duplicate pages; update `README`/`deeptask` notes on admin IA.
- **Acceptance:** report deep links (`?tab=subscriptions`) still work; definitions agree wherever the same figure appears; claims flag behaviour verified; legacy redirects tested; final a11y and responsive pass.

---

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Permission regression while moving routes | Navigation derived from existing `ROLE_MODULES`; union for multi-role users; unit tests per role; server authority untouched; compare before/after route access |
| Misleading financial totals on Today | Launch with counts/queues first; only reconciled shared metrics; footnote period/source; align with `deeptask.md` §4 |
| UI implies unfinished capabilities are live | Capability table (§9.3) re-verified per milestone; disabled/preview states; feature flag for parked Claims |
| Scope creep across 42 routes | Phased milestones; shell included early so all pages benefit; pages migrated only when their section ships |
| Breaking bookmarks/notifications/deep links | Redirect map with query preservation; link audit before redirects; Playwright coverage |
| Double chrome during migration | `AppLayout` admin variant first; single shell; checklist per migrated page |
| Mobile tables unusable | Responsive list/card fallback; 390px acceptance; sticky actions |
| Existing E2E breaks on label changes | Update selectors/tests inside each milestone; run journeys before merge |
| Client guard gaps mistaken for security fix | State clearly server RLS/RPC is the boundary; complete the map as UX reliability, not as the security control |
| Stale `deeptask.md` misleads implementation | Re-verify migrations/UI wiring at each milestone start; update docs when milestones land |

---

## 13. Decisions requested from core devs

| ID | Decision | Recommendation | Why it matters |
|---|---|---|---|
| D1 | Approve the eight-section IA and names: Today, Payments, Members, Loans, Claims, Books, Season, Settings | Approve as proposed, or rename now | Everything else hangs off this |
| D2 | Replace all role dashboards with one permission-filtered Today page | Yes | Removes seven dashboards and duplicated card walls |
| D3 | Derive nav from the union of allowed modules; add mappings for the nine unmapped routes | Yes | Fixes multi-role visibility bug and inconsistent access-denied behaviour |
| D4 | Which roles own the four loss-of-member/loss-of-beneficiary claim types? | Map to accident/funeral admins respectively, or main admins only | Needed before the registry can be complete |
| D5 | Claims while parked: hide from nav (flag) vs show "parked" | Hide; keep routes for internal verification | Matches committee note; avoids dead nav |
| D6 | Shell migration approach: `AppLayout` admin variant first, nested layout refactor later/end state | Admin variant first, single shell end state | Fastest safe reshell of all pages |
| D7 | KPI strip on Today: which metrics, and who owns reconciling definitions | Start with queues + season; add money tiles only after reconciliation | Prevents a second set of numbers |
| D8 | Confirm shell breakpoints and that a desktop console is worth building now (vs phone-first only) | Build rail for ≥1024px + phone-first shell | Depends on real committee devices |
| D9 | Confirm legacy `admin` / `emergency_admin` role aliases and main-admin action rules stay as they are | Keep unchanged in this makeover | Avoids permission change hidden in a redesign |
| D10 | Who signs off visual direction and milestone acceptance? | Two core devs + one committee officer per milestone | Keeps review fast |

---

## 14. Success measures

- A new admin/officer user can answer "what needs me now?" from Today without opening a module first.
- The same user can reach any permitted tool in at most two taps on a phone (bottom bar/More) or one click in the desktop rail; no visible item they cannot use.
- Multi-role officers see the union of their tools.
- Payment verification and other money actions have a consistent review → confirm → receipt flow, with amounts, allocations and mandatory reasons never hidden at 390px.
- The same financial figure agrees wherever it appears (Today, reports, ledger, exports).
- All existing admin URLs resolve; existing unit/E2E suites pass; no changes to migrations, RPCs, balances or role permissions.
- Core-dev review sign-off recorded for each milestone.

---

## Appendix A — Current admin routes and proposed disposition

All routes below are from `src/App.tsx:99-140`. "Keep" means the URL stays canonical and only the page/chrome is migrated.

| Current path | Current page / role | Target |
|---|---|---|
| `/admin` | `AdminDashboard` redirect | `/admin/today` (role-aware) |
| `/admin/dashboard` | `SuperAdminDashboard` | `/admin/today` |
| `/admin/emergency-dashboard` | `EmergencyAdminDashboard` | `/admin/claims?type=all` (or parked state) |
| `/admin/accident-dashboard` | `AccidentAdminDashboard` | `/admin/claims?type=accident` |
| `/admin/funeral-dashboard` | `FuneralAdminDashboard` | `/admin/claims?type=funeral` |
| `/admin/petrol-dashboard` | `PetrolLoanDashboard` | `/admin/loans?type=petrol` |
| `/admin/personal-loan-dashboard` | `PersonalLoanDashboard` | `/admin/loans?type=personal` |
| `/admin/members` | `AdminMembers` | Keep; restyle |
| member detail | — | `/admin/members/:memberId` (new, member 360) |
| `/admin/verify` | `AdminVerify` | `/admin/payments?tab=to-verify` |
| `/admin/cycles` | `AdminCycles` | Keep (Season) |
| `/admin/loans` | `AdminLoans` (legacy) | Same URL, new unified Loans workspace |
| `/admin/petrol-loans` | `AdminPetrolLoans` | `/admin/loans?type=petrol` |
| `/admin/personal-loans` | `AdminPersonalLoans` | `/admin/loans?type=personal` |
| `/admin/loan-management` | `AdminLoanManagement` | `/admin/loans` |
| `/admin/events` | `AdminEvents` | `/admin/claims?tab=events&type=all` |
| `/admin/accident-events` | `AdminAccidentEvents` | `/admin/claims?tab=events&type=accident` |
| `/admin/funeral-events` | `AdminFuneralEvents` | `/admin/claims?tab=events&type=funeral` |
| `/admin/loss-of-member-events` | `AdminLossOfMemberEvents` | `/admin/claims?tab=events&type=loss_of_member` |
| `/admin/loss-of-beneficiary-events` | `AdminLossOfBeneficiaryEvents` | `/admin/claims?tab=events&type=loss_of_beneficiary` |
| `/admin/emergency-payments` | `AdminEmergencyPayments` | `/admin/claims?tab=payments&type=all` |
| `/admin/accident-payments` | `AdminAccidentPayments` | `/admin/claims?tab=payments&type=accident` |
| `/admin/funeral-payments` | `AdminFuneralPayments` | `/admin/claims?tab=payments&type=funeral` |
| `/admin/loss-of-member-payments` | `AdminLossOfMemberPayments` | `/admin/claims?tab=payments&type=loss_of_member` |
| `/admin/loss-of-beneficiary-payments` | `AdminLossOfBeneficiaryPayments` | `/admin/claims?tab=payments&type=loss_of_beneficiary` |
| `/admin/emergency-reports` | `AdminEmergencyReports` | `/admin/claims?tab=reports&type=all` |
| `/admin/accident-reports` | `AdminAccidentReports` | `/admin/claims?tab=reports&type=accident` |
| `/admin/funeral-reports` | `AdminFuneralReports` | `/admin/claims?tab=reports&type=funeral` |
| `/admin/loss-of-member-reports` | `AdminLossOfMemberReports` | `/admin/claims?tab=reports&type=loss_of_member` |
| `/admin/loss-of-beneficiary-reports` | `AdminLossOfBeneficiaryReports` | `/admin/claims?tab=reports&type=loss_of_beneficiary` |
| `/admin/emergency-event/:eventId` | `AdminEmergencyEventDetail` | `/admin/claims/:eventId` |
| `/admin/petrol-loan-reports` | `AdminPetrolLoanReports` | `/admin/reports?tab=loans&type=petrol` |
| `/admin/personal-loan-reports` | `AdminPersonalLoanReports` | `/admin/reports?tab=loans&type=personal` |
| `/admin/settings` | `AdminSettings` | Keep (Settings) |
| `/admin/roles` | `AdminRoles` | Keep (Settings) |
| `/admin/migration-validation` | `AdminMigrationValidation` | Keep URL, grouped under Settings › Data tools |
| `/admin/reports` | `AdminReports` | Keep (Books); preserve `?tab=` |
| `/admin/contribution-settings` | `AdminContributionSettings` | Keep (Season) |
| `/admin/ledger` | `AdminLedger` | Keep (Books) |
| `/admin/bank-reconciliation` | `AdminBankReconciliation` | Keep (Books) |
| `/admin/profit-preview` | `AdminProfitPreview` | Keep (Season) |
| `/admin/exit-settlements` | `AdminExitSettlements` | Keep (Season), plus member 360 entry |
| `/admin/seasons` | `AdminSeasons` | Keep (Season) |

---

## Appendix B — Evidence references

- Routes: `src/App.tsx:99-140` (42 admin route declarations).
- Admin shell and width: `src/components/layout/AppLayout.tsx:44-47`, `:76-90`; guard skip at `:44-47`.
- Admin bottom navigation and role branches: `src/components/layout/MobileNav.tsx:36-90`, `:188-219`.
- Role modules and route map: `src/lib/roles.ts:34-77`, `:80-114`; landing route priority `src/lib/roleRedirect.ts`.
- Super dashboard card wall and ad hoc sums: `src/pages/admin/SuperAdminDashboard.tsx:51-85`, `:143-162`, `:184-241`.
- Payment management tabs/actions: `src/pages/admin/AdminVerify.tsx:182-201`, `:282-404`.
- Modal-heavy pages: `src/pages/admin/AdminMembers.tsx` (1,444 lines), `AdminSeasons.tsx`, `AdminCycles.tsx`.
- Design tokens and brand: `src/index.css:9-117`, `tailwind.config.ts:1-90`.
- Protected RPC contracts: `src/lib/yearEndRpc.ts:24-37`; migrations `drizzle/migrations/0003`–`0006`, `0007`, `0015`, `0025`, `0036`.
- Capability and definition notes: `deeptask.md` §0, §2.5, §3.1–§3.5, §4, deployment notes (22 Dec 2026), database state note (25 Dec 2026).
- Product safety/scope: `README.md:1-136`, `AGENTS.md:1-14`.
- Tests: `src/test/*`, `e2e/settle-via-savings.spec.ts`, `vitest.config.ts`, `playwright.config.ts`.

---

*End of draft — for core-dev review.*
