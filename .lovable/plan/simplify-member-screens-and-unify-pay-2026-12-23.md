# Simplify member screens and unify Pay

## What needs to change

The member redesign currently repeats information instead of focusing each screen on one job:

- Home shows the full season card, another season summary and a recent-activity card.
- Wallet repeats the full season enrolment form.
- Submit Payment separates method, amount and proof into several bordered cards, and blocked states can repeat the same explanation.
- Pay currently supports weekly subscriptions and loan repayments. Joining fees are automatically bundled into weekly payments, and emergency payments are recorded by officials rather than submitted by members.

## Design rule

**One screen, one job; one card, one main action.**

- Home: join the season or pay the current contribution.
- Pay: choose what to pay, enter an amount and provide proof.
- Wallet: savings, debt and transaction details.
- Statement and Activity: history, without another repeated summary on Home.

Keep the prominent yellow Pay navigation button. Remove repeated content rather than rearranging it into new cards.

## 1. Reduce Home to a greeting and one main card

Remove the avatar, “My Hustlers Fund” label, status/slot badge row, Refresh button, separate season-summary card and Recent Activity card. Keep the Admin link only for officials.

### Before joining

```text
Hi, Bukhosi

2027 SEASON
Starts 1 February · 40 weeks

Slots                    −  1  +

R150 per week

[ Join season ]
```

This is the only season block on the page. Do not follow it with another season name, start date, enrolment badge, savings boxes or empty activity message.

### Joined, before the season starts

Show one short confirmation in the same card: “You’re joined”, confirmed slots and weekly total, and the start date. No additional summary card.

### During a contribution week

```text
Hi, Bukhosi

THIS WEEK                    DUE
R300

R150 × 2 slots
Due Wednesday at 23:59 SAST

[ Pay R300 ]
```

- Keep one optional breakdown for joining fees or other charges.
- Submitted and verified states reuse this card with one short status message and one action.
- Arrears appear as one line inside this card, not another warning box.
- Savings, paid-ahead details and recent activity remain in Wallet, Statement and Activity.

## 2. Make Wallet a financial summary, not another Home

- Remove the full season enrolment form from Wallet.
- Use at most one compact season row, such as “2027 Season · Joined”, linking back to Home when action is required.
- Keep savings, outstanding contributions, loans, the shortened register and transactions.
- Do not restore the 40 repetitive pre-join rows or repeat the season slot selector and weekly-total panel.

## 3. Create one bank-style Pay flow

Use one continuous form with short sections rather than separate cards.

### Step 1: What are you paying for?

Show four compact choices, using URL parameters only to preselect a choice:

- **Weekly subscription** — available when the member has joined the active season, a contribution week is open, contributions are not frozen and no blocking payment already exists for that week.
- **Joining fee** — available when the member has a remaining joining-fee balance and the existing payment window rules allow it.
- **Loan** — available when the member has an approved/disbursed loan with an outstanding balance. If several exist, the member chooses the loan from live records.
- **Emergency** — available when an active emergency event has assigned the member an unpaid or partially paid due. If several exist, the member chooses the event.

Only actionable categories are enabled. If a category is unavailable, show one short reason; do not render its irrelevant form. Other available payment categories remain usable.

Each submission covers one category so its proof, verification and accounting remain unambiguous.

### Step 2: Enter an amount

Use one prominent bank-style rand input for every category. It starts with a smart suggestion but remains editable:

- Weekly subscription: suggested slot-based week amount; existing partial, arrears and advance-payment rules remain supported.
- Joining fee: suggested remaining balance; custom amount must not exceed the remaining balance.
- Loan: preserve Interest Only, Part Payment and Full Payment choices; custom part payments use the selected loan’s live outstanding balance.
- Emergency: suggested remaining event contribution; support a custom partial payment up to the remaining due, consistent with the existing emergency partial-payment rule.

Show useful shortcuts such as “This week R300” or “Remaining R500” only when they add value. Display one total, including any cash/ATM fee once, and label the button simply “Submit payment” rather than repeating the amount.

### Step 3: Method, proof and review

- Two compact EFT/Cash choices rather than large radio cards.
- One compact proof-upload area with the existing file rules.
- One short review line identifying exactly what will be paid, such as “Emergency · Funeral for… · R200”.
- One bright yellow Submit Payment action with the existing submission lock and duplicate protection.

## 4. Keep every payment category financially separate

A unified screen must not merge the fund’s pots.

- Weekly subscriptions continue to post to savings only after verification.
- Joining-fee amounts remain joining-fee records, not weekly savings.
- Loan repayments retain their selected loan and principal/interest/penalty allocations.
- Emergency submissions link to a specific emergency due and remain pending until an official verifies them. Verification updates the emergency payment history and remaining due atomically; submission alone has no financial effect.
- Cash/ATM fees remain separate from every contribution category.

Add a nullable emergency-due reference on the payment record so member-submitted emergency payments can be verified without ambiguity. Extend the existing server-side verification path rather than letting the browser update dues, wallets or fund balances.

Route unified submissions through a protected server function that derives the member from `auth.uid()` and validates category availability, record ownership, current balances, amount limits, open weeks and duplicates. Existing URL loan amounts must no longer be trusted: URLs may carry identifiers, while current loan and emergency amounts come from the database.

No historical payment is rewritten, and the closed 2026 season remains untouched.

## Technical details

- Retain the corrected date-aware current-week query, South African deadline formatting and shared season/enrolment hook.
- Remove Home queries and imports used only for the duplicate season summary and recent-activity sections.
- Reuse the current payment and loan entry links, changing them to preselect the unified Pay category and record identifier.
- Add only the emergency-due payment association needed for this workflow; no broad ledger redesign is required.
- Preserve proof security, verification permissions, submission locking, idempotency and server-managed financial triggers.
- Keep emergency activation and amount settings official-controlled; the member chooses only among their actual outstanding dues.

## Verification

Use isolated fixtures and mocked browser data, never real member financial mutations:

1. Home has one main card and no repeated season summary at 390×844 and 672×928.
2. Wallet has no second enrolment form or 40-row not-joined register.
3. Each Pay category appears only when actionable, with a clear unavailable state otherwise.
4. Custom amounts work for weekly, joining-fee, loan-part and emergency-partial payments; zero, negative, excessive and manipulated amounts are rejected.
5. Multiple loans and emergency dues require an explicit selection and use live balances, not URL-supplied amounts.
6. Duplicate weekly submissions remain blocked, and repeated clicks cannot create duplicate payments.
7. Unverified submissions do not change savings, loans, emergency dues or fund balances; verification allocates each category once to the correct pot.
8. Two slots at R150 still suggest R300, and deadlines remain Wednesday 23:59 SAST.
9. Light and dark themes remain readable, the yellow Pay action stays prominent, and the full test suite passes.

## Delivery order

1. Strip Home and Wallet to their single, non-repeating purposes.
2. Add and test the protected unified-payment validation and emergency-due association.
3. Build the compact category-based Pay form and reconnect existing entry links.
4. Verify all categories, custom amounts, access rules, phone layouts and both themes before publishing.
