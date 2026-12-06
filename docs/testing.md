# Tests

Unit tests (Vitest, jsdom) run with `bun run test`; the PHP gates and the headless
PHPUnit suite with `ck ci` inside the container (README, "Checks"). A unit
test that times out keeps running its `userEvent` steps against the next test's
page through `screen`, so read only the first failure after a timeout. The
browser tests below run with Playwright against the dev stack, logged in as
`admin`:

```sh
CIVICRM_BASE_URL=http://afreact.localhost bun run test:e2e
```

Specs that compare React with core's builders open core's routes; they turn
`afreact_builders` off for their run (`coreBuilders()` in the harness) and
restore the stack's value afterwards. A run cut short leaves it off; the
profile's value comes back with
`cv api4 Setting.set +v 'afreact_builders=["search_kit","afform"]'`.

## Coverage of the browser tests

`E2E_COVERAGE=1` records each page's V8 coverage of the bundle
(`tests/browser/coverage.ts`); `coverage-report.ts` maps it onto `src/` through
the source maps of a build with `AFREACT_SOURCEMAP=1` and prints statements,
branches and functions per area. After a Vitest run with
`--coverage.reporter=json` it adds the lines either suite runs. The stack must
serve the bundle built in this checkout.

```sh
AFREACT_SOURCEMAP=1 bun run build
CIVICRM_BASE_URL=http://afreact.localhost E2E_COVERAGE=1 bun run test:e2e
bun run coverage --coverage.reporter=json   # optional
bun tests/browser/coverage-report.ts        # writes coverage/e2e/coverage-final.json
```

Work in progress. The first full run (2026-10-20) measured these lines, with
some specs failing under coverage, so they are a lower bound:

| Area | Browser statements | Browser branches | Vitest lines | Both, lines |
|---|---|---|---|---|
| `src/search/` | 80.9 % | 71.6 % | 97.9 % | 99.3 % |
| `src/admin/search/` | 64.4 % | 55.9 % | 78.9 % | 85.7 % |
| `src/afform/` | 78.6 % | 65.2 % | 98.4 % | 99.2 % |
| `src/admin/afform/` | 79.1 % | 66.8 % | 76.4 % | 89.3 % |

A page's coverage is saved and restarted before each `goto` and `reload`, so
the long sweeps `sweep` and `palette-sweep` pass under coverage. Open:
`display-sweep` crashes the tab under coverage when it opens a display tab in
core's builder; the cause is not found yet.

## Browser specs

| Spec | Checks |
|---|---|
| `tests/browser/parity.spec.ts` | the same scenarios against both renderers: empty submit is rejected client-side, create with a joined email submitted by Enter, prefill and update from the URL, equal saved records, equal table rows after sorting and paging |
| `tests/browser/compare.spec.ts` | cold and warm load metrics for every React layout source and Angular (printed as a table), a cold request waterfall, and what a checkout template's island fetches |
| `tests/browser/pages.spec.ts` | cold and warm ready times of every tour page on both renderers (printed as a table and written to `test-results/pages.md`) |
| `tests/browser/sources.spec.ts` | every layout source renders the demo page to the same DOM; `page` and `bundle` never call `getForm`; the edit menus offer an admin the links core's runtime offers |
| `tests/browser/visual.spec.ts` | the React page matches the Angular page part by part in position, size and main styles; differences by design are listed with a reason |
| `tests/browser/design.spec.ts` | React's form layer (`css/afreact-form.css`) and Admin UI (SearchKit editor active sidebar tab and overflow, FormBuilder canvas bar, container gear menu and dialog nav-tabs) in each Riverlea stream, served in place of the site's: blocks keep their gap, a repeat item's controls sit narrow on its last row of inputs, inputs share one width, a range's bounds stand on two filter slots with the dash centred between them, and a number range fits a phone, filter fields stand side by side, fieldsets are blocks and repeat items panels on shared columns that fit a phone; axe finds nothing on those blocks, on the undo of a removed item, on a blocked submit's field errors, or on the Admin UI chrome and dialogs, in light and dark mode |
| `tests/browser/rules.spec.ts` | the rules form on both renderers: expressions, `af-if` (and the values it drops), `af-required`, `af-disabled`, a token default |
| `tests/browser/route-notice.spec.ts` | On a normal form page and its Angular reference, route flags, empty values and repeated keys produce the same text and conditional visibility. |
| `tests/browser/row-rules.spec.ts` | `afreact-if`, `afreact-required` and `afreact-disabled` on React: two phone rows show, require and disable their fields by their own type and save what they show |
| `tests/browser/membership.spec.ts` | the membership sign-up on both renderers: a conditional employer and relationship, a reduced fee whose reason appears and turns required, an email, an address, a note and a newsletter subscription save the same records |
| `tests/browser/members.spec.ts` | the members page on both renderers: the same rows, muted expired memberships, a fee column rewritten by condition, a radio filter, and a count table outside the fieldset whose own filter only React applies |
| `tests/browser/details.spec.ts` | the finer points of a form on both renderers: HTML in labels and help, a live token in a content block, hash values, a display-only date, a text area's character count, a required checkbox list, a container's style, the primary flag in repeated joins and an extra field in the submission |
| `tests/browser/fields.spec.ts` | every field type of the fields demo saves the same record on both renderers, and the search ranges send `SearchDisplay.run` the same filters |
| `tests/browser/tabs.spec.ts` | a tab set with fields in two tabs, a Toggle and a display whose row count is the tab's badge, on both renderers |
| `tests/browser/submission.spec.ts` | after a submission on both renderers: the confirmation message with a token, the redirect with tokens, a form closed for submissions |
| `tests/browser/joins.spec.ts` | the joins form on both renderers: a Home and a Work email block with Home hidden by `af-if`, the location each saves to on create, and the record each shows and updates from the URL; Angular's deviation is core's (see upstream-bugs.md) |
| `tests/browser/repeat-extras.spec.ts` | an extra field in a repeated fieldset on both renderers: each item shows, submits and stores its own value in React, and in Angular from core 6.21; older Angular shares one form-level value (see upstream-bugs.md) |
| `tests/browser/similar-contacts.spec.ts` | core 6.21 and later: a contact with a duplicate rule warns on both renderers when a known name is typed, linking the contact; a form opened on a contact warns in Angular about that contact, not in React |
| `tests/browser/table.spec.ts` | SearchKit tables on both renderers: equal cells, links, classes, toolbar, counts and totals on the demo fixtures and the core forms the React table renders without a note; row menus, the menu keyboard path, collapsible rows, a `crm-popup` link and the reload after a popup form; columns that keep their place while paging and fit a resized window without a ResizeObserver error |
| `tests/browser/displays.spec.ts` | list, grid and tree displays on both renderers: equal items, columns, labels, classes, grid tracks and pager on the demo fixtures; tree branches opening alike, and on React their `aria-expanded` state and the keyboard path |
| `tests/browser/editable.spec.ts` | in-place editing on both renderers: a text cell saved with Enter and an option list saved with the Save button store the same values; the column picker hides and shows the same columns; on React, opening by keyboard, focus back on Escape and a failed save that keeps the editor open |
| `tests/browser/fullrow.spec.ts` | full-row editing (`editableRow.full`) on both renderers: one click opens every editable cell, the control column saves them in one go, Escape drops the changes |
| `tests/browser/newrow.spec.ts` | the Add row of `editableRow.create` creates the option through `SearchDisplay.inlineEdit` as core's row does |
| `tests/browser/actions.spec.ts` | bulk actions on both renderers: select, download, update, disable and delete rows, then equal tables and records |
| `tests/browser/case.spec.ts`, `caseRole.spec.ts`, `grant.spec.ts`, `mailing.spec.ts`, `relationship.spec.ts`, `tags.spec.ts` | the open case, assign case role, add grant, mailing, relationship and tag tasks on both renderers store the same case, relationship, grant, mailing, group and tag rows; the grant spec adds the grant type a fresh install lacks; the role spec builds its case search and form through the API and removes them after |
| `tests/browser/tag-merge.spec.ts`, `translation.spec.ts` | core master only, skipped where the task (or, for translation, a second language) is missing: the merge tags task on a tag search built through the API keeps the same renamed tag with the same taggings on both renderers; the add translation task on core's message template listing offers the same locales and opens the editor at the same URL |
| `tests/browser/batch.spec.ts` | core's contribution batch entry on both renderers: a batch with a target total, two rows with contact, amounts, fee and financial type, then the import; the stored contributions are equal, and Angular's float total asks "Totals Mismatch" (see upstream-bugs.md) |
| `tests/browser/chart.spec.ts` | a chart_kit pie of contacts per type on both renderers, built through the API and removed after: the same title, legend and slices, unfiltered and after a filter in the URL hash, which the open page takes as a live change; each search names the form; the dev stack enables chart_kit in its profile, `.docker/profiles/dev/profile.json` |
| `tests/browser/smart-chart.spec.ts` | With Smart Chart enabled, a native table and two provider charts share Afform filters. The test checks automatic and button-triggered searches, empty results, recovery from a failed request and chart disposal. |
| `tests/browser/reorder.spec.ts` | drag to reorder on the demo options table: keyboard moves with announcements in React, pointer moves on both renderers, the stored weights and the order after a reload |
| `tests/browser/navtree.spec.ts` | drag in the hierarchical demo table of navigation entries on both renderers: a row moved with its sub-rows among its siblings by keyboard and pointer, the stored weights, the refused drops with their announcements |
| `tests/browser/checkout.spec.ts` | the checkout block of core's donation form shows the pay-later option's description on both renderers; on the afreactcheckout fixture's donation form, each option's Angular template ends the same on both renderers with the same `checkout_params` in `Afform.submit`: card fields that hold the submit until filled, a wallet button that replaces the submit button while chosen and submits once the form is valid, a widget mounted from the response; on React, the checkout modules load only once a templated option is chosen, and a bundle that fails to load leaves an alert naming the option |
| `tests/browser/treedrag.spec.ts` | drag in the demo tree of navigation entries: keyboard steps through every line and first place with announcements and store the weight and parent; a pointer drop after an item of another branch stores the same weight and parent as Angular does |
| `tests/browser/filters.spec.ts` | search filters on both renderers: the same filters and rows from the defaults, the URL, stored values and a saved filter set, with one page request and no excluded row shown on first load; typed filters and a reload; the first-row time of each renderer |
| `tests/browser/takeover.spec.ts` | a listed form rendered by React on its page, a contact summary tab and block, the contact actions popup, a case summary block and an event tab observes the same as the form left to Angular; saving the case summary block does not submit the case form |
| `tests/browser/dashboard.spec.ts` | on core's dashboard a listed Afform dashlet renders with React next to an unlisted one in Angular, without the listed form's Angular module; refresh and fullscreen render it again; unlisted, both are Angular |
| `tests/browser/placement-picker.spec.ts` | the render page's picker for a placed form starts on the user's own contact, passes a contact chosen in core's autocomplete to the form on the render route, shows the form without a record when cleared, and adds no axe finding in light or dark mode beyond those of core's autocomplete and of core's settings form in the same theme |
| `tests/browser/support.spec.ts` | the support report checks every form but blocks, links both renderers, lists what the rendered form flags, and its button writes every form without a finding into the setting, whose `post_change` rebuilds the routes; the builders section names the dev stack's island display type and its two modules, and nothing else; the FormBuilder section names the fixtures' four modules (afCheckout requires the checkout fixture's two), no part left to the classic builder and no changed template (civi_case's own addition does not count) |
| `tests/browser/builders.spec.ts` | the React builder's own route links each screen to the classic builder from the debug panel; with a builder taken over, core's route opens React and the classic route core's builder |
| `tests/browser/kit.spec.ts` | a module of the `afreactdemo` fixture built on the kit, beside an afreact form, on a page without afreact's bundle and as an element in a snippet loaded into a page: core's import map maps each `afreact/` module with the cache code, the page fetches one React chunk under one URL, the field picker, a date condition with core's relative date filters, an option condition whose count matches the API's, the dialog's Escape and focus return; axe finds nothing in light and dark mode that core's settings form does not share |
| `tests/browser/search-list.spec.ts` | the React SearchKit listing filters, exports, deletes and imports a saved search, and creates and deletes a search segment |
| `tests/browser/search-editor.spec.ts` | the React search editor creates, previews and saves a search, builds conditions and joins, asks before leaving unsaved changes; every search on the site and a search with join, conditions, group by and smart group save as core's editor saves them |
| `tests/browser/search-display.spec.ts` | the React display editors: table columns, a DB entity with its refresh job, data entry columns and totals, a chart as core's editor saves it, a grouped list; a plugin editor element with its display element in the preview and on the display page, a plugin's builder panel that follows the search, blocks saving and puts its notes into the save confirmation, an extension decorating core's builder that keeps saving in the classic builder, and an Angular island; no display on the site has settings React names as unknown, and a display that has some names them, links the classic builder and saves them back |
| `tests/browser/search-restricted.spec.ts` | as a user with only `manage own search_kit`, both builders list the same searches with the same main button and row menu, offer the same display types (no DB entity), no ACL bypass and no SQL in Query Info; as one with only `access CiviCRM`, both display pages show the same rows and no edit link |
| `tests/browser/search-display-page.spec.ts` | the display page shows a named display with hash filters, title and edit link, and the default display when the URL names none |
| `tests/browser/formbuilder-list.spec.ts` | the React FormBuilder listing shows the rows and placement column of core's, and its New menus the same choices, with the form choices sorted (see upstream-bugs.md) |
| `tests/browser/formbuilder-editor.spec.ts` | the React FormBuilder editor: undo and redo select the palette tab each state was made in, the token menu appends a token to a field label, a field moved by keyboard is announced at its place and keeps the focus, saving an edited title leaves the layout as stored, and a block holding a join stays a block where core's editor inlines it (see upstream-bugs.md) |
| `tests/browser/formbuilder-plugins.spec.ts` | the FormBuilder plugin contract with the afreactisland fixture: an element's settings, an input type on the canvas, a behavior and an entity's options edited through their plugin elements and saved; a builder panel that blocks saving and puts its notes into the confirmation; a module decorating core's editor sends saving to the classic builder |
| `tests/browser/formbuilder-submissions.spec.ts` | the React submissions page shows the title, columns and rows of core's for a form with two submissions, links core's page for the same form in the debug panel, and shows an error when the address names no form or an unknown one |
| `tests/browser/debug.spec.ts` | without the viewer's switch a builder shows no debug button and no classic link; the support page's switch brings the button, whose panel links the classic builder, names the route and other extensions' modules and closes with Escape onto the button; the panel names the Angular island a display editor runs, and a form's layout source, its displays' SQL and the form under Angular; axe finds nothing in the panel beyond the theme contrast core's settings form shares, in light and dark mode |
| `tests/browser/compiled-dialogs.spec.ts` | On 6.20.4, saves and reopens a mailing template and an export mapping, compares the advanced recipient options with the classic dialog and exercises the recipient and content previews. |
| `tests/browser/compiled-picker.spec.ts` | Selects a template in the mailing editor and checks the draft content and save workflow. |
| `tests/browser/message-monaco.spec.ts` | Edits a synthetic message in the inline and expanded source editors and checks token insertion, read-only preview and diff. |
| `tests/browser/param-sets.spec.ts` | the saved search picker shows the choices, buttons and set details of core's, and saving a set writes the same record; picking, clearing, updating and deleting a set in React; axe on the picker and its dialog |
| `tests/browser/recaptcha.spec.ts` | `crm-recaptcha2` on both renderers with Google's script replaced by a stand-in and every other Google request aborted: the same widget key and theme, the same server refusal without a response, Angular's `extra.recaptcha2`, and in React formprotection's `extra.recaptcha` beside it, in a submission the test stops before the server would ask Google |
| `tests/browser/display-sweep.spec.ts` | every search with displays, opened in core's builder and in React's with each display tab visited, sends the same save; the save is caught and dropped. `SWEEP_SEARCHES=id1,id2` limits it to those searches |
| `tests/browser/a11y.spec.ts` | axe in light and dark mode finds nothing on the React demo and rules forms, the demo tables (menu and subsearch open), the editable table with its column picker, a filtered search form, the SearchKit listing, editor and display editor, and the FormBuilder listing, editor, entity tab and tab set that the Angular ones pass; nothing on the support report that core's settings form does not share |
| `tests/browser/form-sweep.spec.ts` | every form, block and search form, opened in React's builder and saved with only its description changed, sends the stored record back with nothing but core's own fill-ins (`src/admin/afform/roundTrip.ts`) and shows no notice; the save is caught and dropped. `SWEEP_FORMS=name1,name2` limits it to those forms |
| `tests/browser/sweep.spec.ts` | every form but blocks on both renderers: the same headings, help, fields (label, input, required, disabled, value), buttons, table headers and first-page rows, and no axe finding that only React has; forms the support report finds nothing unsupported in must pass, the others are reported |

`sweep.spec.ts` renders each form empty, without URL arguments, and with
empty placement options where the support report checks it with them. It
submits nothing. `SWEEP_FORMS=name1,name2` limits it to those forms. Per form,
`test-results/sweep.md` and `sweep.json` give the status (identical, differs,
"Not supported" note, error), the differences, the notes, the axe findings and
what the form would read from the URL; cell and field values appear only as
their length. Displays that differ by a documented deviation are listed in
`DEVIATING_DISPLAYS` and pinned by a spec of their own.

`compare.spec.ts` switches `debug_enabled` off for the measurement, so all
pages load as in production, and restores the previous value afterwards.
`COMPARE_ROUNDS` sets the number of rounds (default 5). `pages.spec.ts` does
the same for the tour's pages, with `PAGES_ROUNDS`.

## Demo video

```sh
CIVICRM_BASE_URL=http://afreact.localhost bun run video   # needs ffmpeg
```

`tests/browser/demo.video.ts` records the same session on both renderers:
cold browser cache on a warm server, typing a contact, saving it, sorting
and paging the table. The contact is deleted afterwards. Both recordings end
up side by side in `video/angular-vs-react.mp4`, and the label in each
half shows when that page was ready. The suite does not run it.

```sh
CIVICRM_BASE_URL=http://afreact.localhost bun run video:tour
```

`tests/browser/tour.video.ts` records a longer tour: a bulk action, editing
in place, the column picker, drag to reorder, collapsible rows, tabs, list,
grid and tree displays, range filters, several of core's own search pages
and a form with a slider and a rich text editor. Each scene has a fixed
slot, so both halves of `video/tour-angular-vs-react.mp4` show the same
scene at the same time; the label names the scene and how long the page
took. The tour creates its groups, options and contact and removes them.

