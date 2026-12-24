# Next Journey · reviewed release

Reference: the user's interactive review of baseline `34e2e65`, its 30 scene IDs, and the two subsequent feedback messages. The later direction to use the latest data date overrides the proposal's completed-day rule. Figures use live snapshot totals, not the figures shown in review illustrations.

| # | Decision | What to verify on the shipped interface | Main implementation |
|---|---|---|---|
| 01 | Revised | Keep original headline and all three supporting phrases; Market / Roles / My Jobs on desktop and mobile. Search or browse from the hero; coverage includes the current total. Visits belong on About. | index.html, workspace.js/css, app.js, about.js |
| 02 | Revised | Original Market Breadth heading; initialize at the newest bucket even while incomplete or zero. Switch between the day and inclusive 7/30-day windows; day selection and playback still work. | market-width.js/css, index.html |
| 03 | Revised | Preserve the figure title. Desktop opens with bubbles and a short ranking; phone with the ranking. Both can switch views. | top30-layout.js, index.html |
| 04 | Accepted | Numeric institution ranking, sortable columns, compact phone rows that expand to reveal metrics. Jump to roles for the selected institution. | top30-layout.js |
| 05 | Revised | Citywalk keeps all three regional close-ups; map and ranking share selection. Use known mapped active CN roles for shares, disclose multi-city counting, and drill into the matching set. | cn-city-map.js/css, app.js, list-query.js |
| 06 | Revised | Distinguish sample browsing from signed-in access; existing guest sample, aggregates and permission gates remain. The preview is not a complete jobs list. | workspace.js, auth-guest.js |
| 07 | Retain | Preserve the existing roles toolbar and desktop hover / keyboard capsule; no wholesale replacement. Add only the contextual actions separately approved below. | index.html, list-view.js, workspace.js |
| 08 | Accepted | On a phone edit a provisional filter sheet, preview match counts, cancel or apply. Resetting transient filters does not remove permanent exclusions; density is a device choice. | workspace.js/css |
| 09 | Accepted | Save search is available next to results after typing a valid query, including zero results. Its actual hit target opens the save dialog. | workspace.js/css |
| 10 | Accepted | Hero and list tips explain whole words, explicit prefixes, Boolean/field syntax and exact phrases. Selecting an example fills the input without silently submitting. Preserve pasted-title dash semantics. | workspace.js, list-query.js |
| 11 | Accepted | A zero result offers clear-query-only separately from resetting the whole filter combination. | workspace.js, app.js |
| 12 | Revised | Persistent English title rules are literal whole words unless given an explicit trailing wildcard. Chinese uses contiguous text; firm and title exclusions are labeled separately and reversible. Match in list/query worker, fallback, counts and saved-search evaluations. | list-query.js, app.js, workspace.js/css, locale.js |
| 13 | Accepted | Selecting a firm puts details and follow at the results entry, not just back at the market charts. | workspace.js/css |
| 14 | Accepted | Reuse the same live firm panel, independent age distribution and existing age drill-down; closing restores the panel rather than copying its state. | workspace.js, app.js |
| 15 | Accepted | Mobile more button or swipe opens the action sheet, with original listing, available history, favorite and a confirmation before hiding the firm. | app.js, list-view.js, workspace.css |
| 16 | Deferred | No proposed title-click redesign: original posting links, desktop JD affordance and mobile inline description remain. No automatic analysis trigger. | Retained reader; app.js/list-view.js |
| 17 | Revised | History preserves the existing matching and individual original links; sort records by recorded date, distinguish current entry, and expose history on phones. | list-view.js, app.js |
| 18 | Accepted | My Jobs opens the saved-role list. Filter/search it, access the original listing and its actions; zero favorites has a route back to roles. | workspace.js/css |
| 19 | Revised | Preserve the original six numbered stages and what resets a stage. Stage changes are separate from follow-up fields; the desktop and phone modal is reachable. | job-applications.js/css, workspace.js |
| 20 | Revised | Existing alerts remain new, active and in-site. Independently opt into history or closed roles, still constrained by saved filters, exclusions and employer mode; acknowledge unseen items without duplicating them. No email/push. | workspace.js |
| 21 | Accepted | Separate all matches from unseen alert matches, indicate the stored employer mode, and supply an explicit switch for a conflicting mode. | workspace.js |
| 22 | Accepted | Follow-up tasks carry their own stage, note, due date and completion state; they do not change the job's application history. | workspace.js |
| 23 | Accepted | Create an outside application from follow-ups, save it with explicit origin and return to the list; exclude it from the on-site journey. | workspace.js |
| 24 | Accepted | Start a linked follow-up from a job, preserve its original job ID, and return to the reader if canceled. | workspace.js |
| 25 | Accepted | Mobile summary distinguishes current interview/offer counts from cumulative milestones; full journey remains available. Desktop keeps the full chart. | workspace.js, job-applications.js |
| 26 | Accepted | Account settings offer My Jobs, language, theme and support links without displacing the mobile recruitment-mode selector. | workspace.js/css, account.js |
| 27 | Accepted | Retain the existing sign-in providers and authorization checks. Restore a requested personal destination after successful sign-in; cancel must clear that intent. | auth-guest.js, auth-login.js, login.html |
| 28 | Revised | Retain the three “We don’t” items, remove the redundant feed-schedule sentence, explain scope, and show the last recorded site visit total on About without recording a second home visit. | about.html/css/js, locale.js |
| 29 | Accepted | Navigable privacy sections explain synchronization, visibility and public-feedback boundaries in both languages. | privacy.html, about.css/js, locale.js |
| 30 | Accepted | Public feedback opens from navigation or the existing deep link. Retain replies, likes and unread state; remove the floating feedback entry. | guestbook.js, workspace.js, about.html |

## Reproduce

- CI's **Full homepage startup regression** exercises canonical dates/data, guest and member modes, calendar geometry, keyboard/touch and actual shipped DOM in Chromium and WebKit. `scripts/test_personal_workspace_browser.cjs` uses synthetic accounts for the saved/alerts/application/sign-in journeys (1440 EN light, 390 ZH dark, 320 EN light); set `PERSONAL_BROWSER=webkit` for WebKit.
- `scripts/test_market_width_browser.mjs` exercises the market chart across densities, zeroes, sparse values and colors; `scripts/test_homepage_interaction.mjs` checks the real source index and chart-to-list counts, as well as the public pages. `scripts/check-workspace.cjs` covers 320, 390, 820 and 1440 widths.
- `scripts/test_list_query.mjs` checks search and persistent title exclusion boundaries; `test_list_interaction.mjs` and `test_company_insight.mjs` use the production query module. `test_public_asset_routes.mjs` and `test_public_assets.mjs` protect publication boundaries.
- Tests simulate account/session transitions, never sign in to a real identity provider, and never post public feedback to production. Screenshots in CI are fixtures. No scraping, closure heuristics, or data publication rights change in this release.

### Alert acknowledgement and delayed snapshots (#20)

“Mark all seen” acknowledges stable job IDs in the matching set for that alert, not every job whose first-seen date precedes the time of the click. A role delivered in the next snapshot can therefore be unread even when its first-seen date is older than another role already acknowledged. The existing new-only activation cutoff and active/closed choices still apply. Widening a scope retains its existing acknowledgements; disabling or removing the alert retires its receipts. The former time-only acknowledgement cannot identify exactly which roles were seen; the interface explains why some previously seen matches may appear once.

Receipts use bounded private workspace records through the existing account sync, not a new server table or external notification. Concurrent devices combine receipts. If an acknowledgement cannot be stored, the UI reports it and leaves the entire operation unread. The account sync tests cover late arrivals, separate scopes, replacement IDs, concurrent devices, deletion and a 16,776-role snapshot. The browser test checks a late arrival across a fresh index and reload.
