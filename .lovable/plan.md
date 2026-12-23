# Member home: my week at a glance

## Current findings

The phone-sized member view has a greeting and one weekly payment card, followed by a large empty area. Four concrete problems make it feel unfinished:

- The dashboard chooses the newest open contribution week, not the week containing today. With the 2027 season open, it currently shows “Week Nov 1–7” before the season has even started.
- The deadline is displayed in the browser’s timezone, showing 21:59 instead of the club’s Wednesday 23:59 South African deadline.
- Before joining, the wallet displays all 40 future weeks as separate “Not joined” rows.
- Seven bottom-navigation destinations overflow horizontally; “Activity” is clipped on a phone.

## Recommended direction

Make Home a calm, action-first screen that answers three questions immediately:

1. What do I need to pay or do now?
2. Has my latest payment been received and verified?
3. How is my season progressing?

Keep detailed loans, transactions and the full register in their dedicated sections. Do not turn Home into another financial report.

```text
Hi, Bukhosi                         2 slots

THIS WEEK'S CONTRIBUTION            DUE
R300.00
Due Wednesday, 3 February at 23:59 SAST

R150 × 2 slots                 View breakdown
[ Submit payment ]

2027 SEASON
Week 1 of 40                      1–8 February
[progress indicator]
Savings R0.00        Paid ahead R0.00

RECENT ACTIVITY
No verified payments this season
[ View my statement ]

Home    Wallet       Pay       Loans       More
```

## 1. Replace the generic card with one clear status card

Use one dominant navy card with a large amount, a visible status and one primary yellow action. Remove the waving emoji and repeated boxes inside boxes.

The card must change with the member’s real situation:

- **Not joined:** “Your 2027 season starts here”, the start date, season length, slot selector, live weekly total and “Join 2027 season”. No payment amount or Submit Payment button is presented as due.
- **Joined, before kick-off:** “You’re in for 2027”, confirmed slots and weekly total, plus a countdown to the first contribution week.
- **Payment due:** large slot-based total, current week dates, Wednesday 23:59 SAST deadline and “Submit payment”.
- **Submitted:** “Waiting for verification”, submitted amount and date, and “View payment”. Do not show the member as paid yet.
- **Verified:** green “You’re up to date”, verified amount and date, and the next contribution week.
- **Paid ahead:** weeks or amount covered by advance credit, clearly described as coverage already included in savings.
- **Arrears:** outstanding amount and number of open weeks, with “Catch up” and a short breakdown.

Joining fees, multiple slots and other charges remain itemised in an expandable breakdown. No financial calculation or payment rule changes are part of this visual redesign.

## 2. Add a compact season summary

Below the main action, show one lightweight season panel:

- Season name and current week number, such as “Week 8 of 40”.
- A progress indicator based on elapsed contribution weeks, not money paid.
- Current-season verified savings and paid-ahead coverage.
- A link to the member’s statement.

Before the season starts, show the confirmed season dates instead of a false week number. Never include 2026 savings in the 2027 progress display.

## 3. Add useful recent activity

Show at most three recent member events: a verified contribution, a payment awaiting verification, a loan repayment or an official notice. Use plain descriptions and dates, with “View statement” or “View all activity”.

When nothing has happened in the new season, use one short empty state rather than leaving a large blank screen.

## 4. Simplify the wallet and navigation

- Keep the wallet’s savings summary, season enrolment and outstanding-loan sections.
- Replace the 40 “Not joined” rows with one explanation and the Join Season action.
- After enrolment, summarise the register as paid, due and upcoming counts; show the next few weeks and provide “View full register”.
- Reduce the bottom navigation to five destinations: **Home, Wallet, Pay, Loans and More**.
- Put Statement, Emergency, Activity and Profile in an accessible More sheet. Highlight the current section and keep every destination reachable without horizontal scrolling.

## 5. Apply a consistent visual hierarchy

Retain Plus Jakarta Sans, the soft neutral background, rounded white cards, navy and yellow brand tokens. Use stronger typography and spacing rather than more decoration:

- One dominant status card per screen.
- Large tabular numerals for money.
- Small, readable status badges using semantic success, warning and destructive tokens.
- Fewer competing icons and borders; no hard-coded colour utilities.
- Comfortable touch targets, visible keyboard focus and sufficient contrast in light and dark modes.

## Technical details

- Make current-week selection date- and season-aware. Only a week containing today can be “current”; future and closed weeks must not appear as payable current dues.
- Format contribution deadlines explicitly in `Africa/Johannesburg` and include the year where dates could be ambiguous.
- Reuse the existing season, enrolment, payment, wallet and register records. No schema change is required for this redesign.
- Build a shared member-status presentation model so Home, Wallet and Payment Submit agree on enrolment, slots, due amount and payment state.
- Preserve the 2026 read-only archive, carried loan balances and all existing financial rules.

## Verification

Use browser fixtures or isolated test data, never real member payment mutations, to check:

1. Not joined and joined-before-February states show no false current due.
2. Two slots at R150 display R300, and delayed profile/settings loading cannot revert to one slot.
3. Due, submitted, verified, paid-ahead and arrears states have the correct wording and action.
4. Every deadline displays Wednesday 23:59 SAST.
5. Pre-join wallets do not render 40 repetitive rows.
6. Navigation fits at 390×844 and the current 672×928 viewport, and remains usable at desktop width.
7. Existing tests and the app check pass; add focused regression tests for current-week selection and slot-based display amounts.

## Delivery order

1. Correct current-week, timezone and pre-season states.
2. Build the new Home status card, season summary and recent activity.
3. Simplify Wallet and the member navigation.
4. Run the state, phone-layout and regression checks before publishing.
