# Simplify the member experience

## What is causing the clutter

The current member redesign repeats information instead of focusing each screen on one job:

- Home shows the full season card, then another season summary, then a recent-activity card.
- The header separately repeats membership status and slot information already relevant to the payment card.
- Wallet repeats the full season enrolment card shown on Home.
- Submit Payment separates method, amount and proof into multiple bordered cards. Its no-week/not-joined notices can appear above the form while the form repeats the same explanation.
- Several screens repeat the weekly rate, slot count, total and season dates in different boxes.

## Design rule

**One screen, one job; one card, one main action.**

- Home: join the season or pay the current contribution.
- Wallet: savings, debt and transaction details.
- Pay: choose method, enter amount and add proof.
- Statement and Activity: history. They do not need another summary on Home.

Keep the prominent yellow Pay navigation button. Remove content rather than rearranging the same content into new cards.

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

Show one short confirmation in the same card: “You’re joined”, the confirmed slots and weekly total, and the start date. No additional summary card.

### During a contribution week

```text
Hi, Bukhosi

THIS WEEK                    DUE
R300

R150 × 2 slots
Due Wednesday at 23:59 SAST

[ Pay R300 ]
```

- Keep an optional simple breakdown for joining fees or other charges.
- Submitted and verified states use the same card with one short status message and one action.
- Arrears appear as one line inside this card, not another warning box.
- Remove Recent Activity and separate savings/paid-ahead boxes from Home; they remain available in Wallet, Statement and Activity.

## 2. Make Wallet a financial summary, not another Home

- Remove the full season enrolment form from Wallet.
- Use at most one compact season row, such as “2027 Season · Joined”, linking back to Home when action is required.
- Keep the savings summary, outstanding contributions, loans and transactions.
- Keep the shortened register introduced in the previous change; do not restore the 40 repetitive pre-join rows.
- Remove any repeated season dates, slot selector and weekly-total panel from Wallet.

## 3. Turn Submit Payment into one continuous form

Replace the separate Payment Method, Amount Breakdown and Proof of Payment cards with one form surface and simple section spacing.

1. **Payment method:** two compact EFT/Cash choices, not two large radio cards.
2. **Amount:** quick amount choices where applicable, one amount field and one total.
3. **Proof:** one compact upload area.
4. **Action:** one bright yellow Submit Payment button.

Do not show the amount both in a large total row and again in the submit button. Keep the total in the summary and label the button simply “Submit payment”.

When a member has not joined or no contribution week is open, show one clear message with one action and hide the irrelevant subscription form. Loan repayment remains available where the existing rules allow it.

Change the not-joined action to return to Home, where season enrolment now lives. Preserve all amount calculations, upload rules, validation, submission locking and server-side payment gates.

## 4. Keep the visual treatment quiet

- Retain the navy hero and yellow action tokens, with readable contrast in both themes.
- Use fewer icons, badges, borders, labels and nested boxes.
- Use plain language and short sentences.
- Keep the five-item navigation with the raised yellow Pay action unchanged.
- Prefer whitespace and typography over additional cards or decorative elements.

## Technical details

- Keep the corrected date-aware current-week query, South African deadline formatting and shared season/enrolment data hook.
- Remove queries and imports that exist only for the Home recent-activity and duplicate season-summary sections.
- Reuse the existing member-status presentation rules; this is a presentation simplification, not a financial-rule change.
- No schema changes, payment mutations or real-member enrolments are needed.

## Verification

- At 390×844 and 672×928, Home contains one main card and no repeated season summary.
- “2027 Season”, its start date, slots and weekly total appear only once per screen.
- Wallet contains no second enrolment form or 40-row not-joined register.
- Submit Payment presents one continuous form; blocked states do not repeat the same explanation.
- Due, submitted, verified, arrears and pre-season states still select the correct action.
- Two slots at R150 still produce R300; deadlines remain Wednesday 23:59 SAST.
- Check light and dark themes, run the full tests and retain focused member-state regression coverage.

## Delivery order

1. Strip Home to one primary card and remove duplicate queries/content.
2. Remove the full enrolment form from Wallet and link season actions to Home.
3. Consolidate Submit Payment into one form with one blocked-state message.
4. Verify both phone widths, both themes and all existing financial presentation tests.
