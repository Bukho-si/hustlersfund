# Admin UX/UI Makeover Plan

**Scope:** Super Admin, Petrol Loan Admin, Emergency Admin (incl. Accident & Funeral).
**Goal:** clear, organised workflows + a calm, professional, trustworthy look. Not a visual restyle — a **flow + system rebuild**.

---

## 1. Why it feels amateurish (diagnosis)

Two problems, both fixable:

### 1.1 Visual noise (from the domcraft audit)
- **Radius chaos** — 12 different corner radii; should be 2.
- **Font sprawl** — ~9 text sizes competing.
- **Nested cards** — a card inside a card.
- **"Everything in a bordered box"** — every number gets its own card + icon chip, so nothing has hierarchy.
- **Inconsistent buttons** — tiny ghost buttons, full accent buttons and outline chips side by side.
- **Icon-box clutter** — `fintech-icon-box` sprinkled everywhere with arbitrary tints.

Root cause: **no single design system**, so every screen invented its own look.

### 1.2 Flow noise (the bigger issue)
- Super Admin has **28 modules**, all **flat** in the navigation — no grouping, no "do this, then this".
- Screens exist, but the **workflow** isn't visible: a petrol admin shouldn't need to know where "disburse" lives versus "record repayment".
- Every role lands on the same generic dashboard, so the "what needs my attention right now" answer is hidden.

---

## 2. Design principles

1. **One screen, one job.** A screen does one workflow step and tells you the next.
2. **Hierarchy over decoration.** "Needs attention" > "reference data". If everything is highlighted, nothing is.
3. **Calm financial trust.** Navy + gold, one accent, hairline borders, lots of whitespace. No gradients, no glow.
4. **Consistent components.** The same table, the same stat, the same action button everywhere.
5. **Role-scoped flows.** Each admin sees only *their* workflows, in order, with a clear next action.

---

## 3. Design system (the non-negotiables)

### Color
| Token | Value | Use |
|---|---|---|
| `background` | slate-50 (light) / navy-950 (dark) | page |
| `surface` | white / navy-900 | card, table |
| `border` | slate-200 / navy-800 | hairline, **not** heavy boxes |
| `primary` | navy `#0f172a` | headers, emphasis |
| `accent` (CTA) | gold `#eab308` | **one** primary action per screen |
| `success` / `warning` / `danger` / `info` | semantic only | status, never decoration |

Rule: **one gold CTA per screen.** Everything else is secondary/ghost.

### Type
- Face: **IBM Plex Sans** (already swapped in).
- Scale: **3–4 steps only** — `text-sm` (body/tables), `text-base` (titles), `text-lg` (page title). No `text-[10px]`/`text-[11px]` micro-text.

### Radius
- **2 values:** `rounded-lg` (cards) + `rounded-md` (inputs/buttons). Kill `rounded-full`, `rounded-2xl`, `rounded-3xl` variety.

### Spacing
- **4px grid**, fixed section rhythm. Standard page padding, card padding `p-5`/`p-4`, `gap-3`/`gap-4` only.

### Elevation
- Hairline border + subtle shadow on the active card only. No glow (`shadow-gold`) except the single CTA.

---

## 4. Component primitives (rebuild once, use everywhere)

1. **`PageHeader`** — title + description + **one** primary action + optional secondary.
2. **`DataTable`** — sortable, paginated, row actions in a kebab, status badges, empty state.
3. **`StatCard`** — label + value + delta, no icon box unless it's a status.
4. **`FilterBar`** — search + date range + status filter, consistent placement.
5. **`EmptyState`** — icon + one line + one action.
6. **`StatusBadge`** — semantic colors, consistent shapes.
7. **`WorkflowStepper`** — shows the current step of a multi-step flow (e.g. loan: request → review → disburse → repay → close).
8. **`ConfirmDialog` / `ActionSheet`** — one consistent confirm pattern (replaces the scattered AlertDialogs).

---

## 5. Information architecture (role-scoped)

### 5.1 Super Admin — grouped into 6 workspaces
| Workspace | Modules (flows) |
|---|---|
| **Overview** | dashboard |
| **Members** | members, verify (approve/opt-in/slots/exits/transfers) |
| **Contributions** | cycles, seasons, register, arrears, freeze |
| **Loans** | petrol_loans, personal_loans |
| **Emergency** | emergency/accident/funeral events + payments + reports |
| **Money & Reports** | reports, ledger, bank_reconciliation, profit_preview, exit_settlements, loan reports |
| **Governance** | roles, settings, contribution_settings |

### 5.2 Petrol Loan Admin — one workspace
**Petrol Loans** → request queue → review → disburse → repayments → settle → reports.

### 5.3 Emergency Admin — one workspace per type
**Emergency / Accident / Funeral** → active event → assign dues → collect → verify → payout → close → report.

### Navigation
- Replace the flat 28-item nav with a **grouped sidebar** (Super Admin) or a **single linear flow** (specialist admins).
- The specialist admin's home **is their queue** ("3 loan requests awaiting review", "1 event open").

---

## 6. Admin workflows (the "great, organised flow")

### 6.1 Member lifecycle (Super Admin)
`Invite/Approve → Set slots → Season opt-in → Weekly contributions → Arrears → (Exit | Slot transfer)`

### 6.2 Season & contributions (Super Admin)
`Open season → members opt in → weekly cycles → verify payments → register/arrears → freeze → close (review + blockers) → archive → new season`

### 6.3 Loan flow (Petrol & Personal Admin)
`Request → Review (approve/reject) → Disburse → Repayments (record/verify) → Penalty → Settle | Hand-to-recovery | Carry-forward | Write-off`

### 6.4 Emergency flow (Emergency Admin)
`Create event → Assign dues → Members pay → Verify → Payout → Close → Report`

### 6.5 Money (Super Admin)
`Verify (cash-in) → Bank reconciliation → Pots/Ledger → Profit preview → Payout/Exit settlements`

Every workflow gets a **"next action"** surfaced on the dashboard, not buried in a menu.

---

## 7. Gold-standard screens (build first, then replicate)

1. **Super Admin Dashboard** — "today" view: pending verifications, loan requests, open events, arrears, profit pool. Each is a row → jump to that workflow.
2. **Members** — one authoritative `DataTable` (search/filter/paginate/actions/status).
3. **Loans (Personal)** — the loan workflow model with a visible `WorkflowStepper` and stage-based actions.
4. **Emergency (one type)** — the event→payout flow model.

These four define the patterns; the other ~24 screens adopt them.

---

## 8. Verification (definition of done)

- **domcraft audit** score improves and the "noise" rules (radius chaos, font sprawl, nested cards) go to 0.
- Every screen checked at **desktop + 390px mobile**, **light + dark**.
- **proofstage E2E** covers one full workflow per role (member lifecycle, loan flow, emergency flow) so regressions are caught.
- No financial rule changes — this is presentation only.

---

## 9. Delivery order

1. **Design system** — tokens + component primitives (no screens yet).
2. **4 gold-standard screens** — review and sign off.
3. **Roll out** — apply the patterns to the remaining admin screens, grouped by workspace.
4. **Verify** — domcraft + phone/desktop + dark/light + E2E.

---

## 10. Open questions for the team

1. **Reference dashboard** — pick one to anchor to (Stripe / Mercury / Linear / Supabase). We'll match its density and hierarchy.
2. **Density** — dense (more rows, Stripe-like) or airy (more whitespace)?
3. **Specialist admins** — should a petrol/emergency admin see *only* their flow (no shared nav), or a slim nav with their flow highlighted?
