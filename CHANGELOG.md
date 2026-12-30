# Changelog

All notable changes to this extension are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.1] - 2026-12-30

### Fixed

- SearchKit keeps field references in nested HAVING conditions when an alias changes and names removed database entities in the save confirmation.
- Incomplete NOT BETWEEN conditions give the same result in the browser and on submission.
- SearchKit menus and long labels fit narrow screens. Commented-out Angular directives no longer prevent a React editor from opening.

## [0.5.0] - 2026-12-06

### Added

- React can render nested form notices that read URL parameters. Conditions around
  editable fields continue to use the original Afform renderer.
- Afforms can combine React search tables with Smart Chart displays. The installed
  Smart Chart extension renders the chart and receives the form's current filters.
- Forms with FormProtection's score-based reCAPTCHA request a fresh token for each
  submission attempt after local validation. FormProtection verifies it on the server.

## [0.4.0] - 2026-12-06

### Added

- Automatic React rendering for supported Afform pages and placements. The build-time
  compiler can render verified AngularJS components alongside supported SearchKit filters
  and tables. Sites keep the original renderer for customized or unsupported layouts.
- CiviMail template selection, advanced recipient options and mailing previews on CiviCRM
  6.20.4. The template picker supports keyboard selection and preserves edits made while
  a template is loading.
- Message Administration uses the shared Monaco editor for subject, HTML and plain text,
  with token insertion, version comparison and a read-only expanded view for locked revisions.
- CiviCRM 6.22 support for conditions written as JSON with tokens: the renderer, the server-side
  checks and the FormBuilder dialog read them, and the dialog writes them where core's builder
  does. Earlier cores keep the data-path form.
- CiviCRM 6.22 support for entity-less search fieldsets named `search.display`, which their
  autocompletes, chain selects, stored values and route parameters use.
- CiviCRM 6.22 support for actions on several entities: the builder offers the joined and
  referenced entities of a search, their tasks in the menu and as row links; the renderer groups
  the menu by entity, runs each task on its own ids out of the row keys and downloads by row key.
- Renaming a column's alias in the SearchKit builder carries it into sorting, `having`, display
  columns, rewrites, sorts and search fields, as core 6.22 does.
- CiviCRM 6.21's similar-contact check: a contact entity with a duplicate rule
  (`contact-dupe-check`) warns about existing contacts as the form is filled in, with links to
  them; each contact of the form is checked once, also in a repeated fieldset, and a form opened
  on a contact does not warn about that contact.

### Fixed

- Pending prefill and save requests preserve edits made in the meantime. FormBuilder and
  SearchKit also guard against duplicate submissions and stale results after switching views.
- A sort on an alias's suffix, such as `n:label`, follows the alias when its column is renamed
  in the SearchKit builder and goes with the column.
- A task whose params PHP sends empty runs with its records and ids, as from CiviCRM 6.21.
- A reference field limited to one contact type offers only form entities of that type in the
  FormBuilder, as from CiviCRM 6.22.
- The SearchKit builder names a flag-only argument in a function column's alias, so
  `EXTRACT(YEAR FROM …)` and `EXTRACT(MONTH FROM …)` of one field no longer collide.
- A token default no longer replaces a value the field got from the prefill or the route, as in
  core 6.21.
- A draft restored on 6.21 no longer adds an empty `fields` value to the form's extra fields.
- Boolean fields, Timestamp operators, `NOT BETWEEN` without bounds, the mailing task's nonce, the
  repeat remove button and a chart's form name follow core.
- A smart group's contact column is checked in every set of a union, as core does.
- The minified bundles are no longer scanned for translatable texts.

## [0.3.3] - 2026-11-24

### Fixed

- Loaded FormBuilder plugin assets before running `BuilderReport::check('afform')` on
  `civicrm/admin/afreact`, so panels declared via `$event->replaces` are recognized on the support
  report.
- Tracked shown filter fields in `SearchFieldset` by index rather than name so duplicate filter
  names under mutually exclusive `af-if` conditions do not leak hidden field defaults or skip
  visibility transitions.
- Invalidated the cached `SearchParamSet.get` entry and cleared active selection when deleting the
  currently open saved search in `ParamSets`.
- Keyed `ChainSelect` option validation on the controlling value so an invalid prefilled value is
  cleared even when the control field resolves to zero options.

## [0.3.2] - 2026-11-24

### Fixed

- Recognized CiviCRM 6.20.1's `<span ng-non-bindable>` wrapper inside `afform_admin`'s edit menu
  so forms with edit menus render in React and are reported as supported on 6.20.1.
- Evaluated `af-if` and `afreact-if` on `<af-tab>` and `<div crm-ui-tab>`, fell back to the first
  visible tab when the active tab hides, restored the initial tab on browser Back, and parsed
  `crm-ui-tab-set` URL fragments with query parameters.
- Guarded property lookups in `conditions.ts` and `rowConditions.ts` with `Object.hasOwn`,
  validated condition operands in the support report, and fixed `expressions.ts` parsing for
  commas, braces, and escaped quotes in string literals.
- Used `splitHash()` in `routeParams()`, preserved query values containing `?` in
  `popupLocation()`, isolated `isOnlyElement()` per popup dialog, caught malformed percent-encoding
  in builder routes and download filenames, prevented off-DOM mounting of hidden filter fields,
  captchas and tabsets, and cleared appended error alerts on `ReactElement` reconnect.
- Fixed `BatchDisplay` save-failure vs row-deletion race, duplicate Enter submissions in
  `NewRecordDialog` and `CaseRoleDialog`, forced-close task resurrection in `MailingDialog`,
  dependent option reloading in `LoadedSelect` and `NewRow`, parent-cycle handling in `buildTree()`
  and `tagTree()`, stale selection clearing on `searchAgain()`, and same-page Shift-click range
  selection.

## [0.3.1] - 2026-11-24

### Fixed

- Guarded `Afform.submit` with a synchronous ref to prevent duplicate submissions or payments on
  rapid double-submits, and stopped `CheckoutBlock` from marking untouched forms dirty on mount.
- Prevented stale search results and cross-entity pagination races in dynamic `EntityRef`
  comboboxes, and allowed decimals on `Float`/`Money` number inputs, numeric boolean values on
  `Select`/`Radio`, numeric country IDs in checkout state pickers, and string/number ID matches
  when filtering conditional options.
- Cleaned up `RichTextEditor` instances that finish initializing after unmount, cleared restored
  file names when removing a file during upload retry, and matched autofill prefill records by
  row index.
- Blocked dropping new fieldsets inside existing fieldsets in FormBuilder, showed conditional
  required/disabled menu items for `afreact-required`/`afreact-disabled`, quoted empty and
  digit-prefixed object keys, guarded the Markup tab against stale refresh responses, escaped
  entity names in reference checks, and cleaned up drag body classes on unmount.
- Keyed SearchKit display editors and previews per display so state and ChartKit initialization
  do not leak across tabs, added ChartKit's `dataLabelDecimalPlaces` and
  `dataLabelMoneyFormatString` to known settings, synced `LocationInput` address drafts on
  external changes, handled errors in subsearch selection, checked RHS join/column references on
  removal, validated import record objects, and updated `fieldIndex` when removing function
  arguments.

## [0.3.0] - 2026-11-24

### Added

- `afreact-if`, `afreact-required` and `afreact-disabled`: conditions on a field of the element's
  own repeat row, or comparing two fields, checked in the browser and on submit. The FormBuilder
  editor offers "this row" and "Compare with a field" and writes them only where a rule needs
  them.

### Changed

- The manual lives in `docs/handbook/`. CiviCRM shows it with handbook 0.5.0 or newer.
- Back-office forms show each fieldset as a block and each repeat item as a panel, and fields
  side by side stand on shared columns in every section.

### Fixed

- Texts core translates in the SearchKit and FormBuilder catalogs show translated on every
  screen, such as a search display's result count on a form, and bulk-action progress messages are
  extracted into the bundle's string list.
- Plural messages such as "%count tags removed." show translated on a core that translates
  them for its own screens (civicrm/civicrm-core#38172).
- A form with row conditions no longer fails after an afreact upgrade until the caches are
  cleared, and `afreact-required` on extra fields inside repeated fieldsets reads each item's
  extras.
- Confirmation messages are no longer double-escaped on CiviCRM 6.20.1 and later.
- `civicrm/afreact/render` neutralizes AngularJS interpolation delimiters in `options`, and
  non-admin routes (`civicrm/admin/afform/submissions`, `civicrm/search`) no longer expose
  FormBuilder/SearchKit admin module settings.
- ContactLayout blocks load the React bundle when no other taken-over form is on the page.
- Required file fields clear their inline error text once a file is picked, the FormBuilder leave
  guard warns on unapplied Markup edits, and back-office CSS handles nested repeat panels and
  themes without Riverlea variables.

## [0.2.0] - 2026-11-18

### Added

- React editors for SearchKit and FormBuilder, with the SearchKit listing (segments, tags,
  import and export) and a chart display editor. A setting lets them replace core's editors;
  core's editors stay reachable, and display settings the React editor does not know are saved
  back unchanged.
- Other extensions' Angular display editors and checkout templates run as embedded islands, and
  the support report gains a section on what the React editors cannot take over.
- The kit: React, TanStack Query and afreact's components for other extensions' modules through
  core's import map.
- Charts render with core's chart display, the formprotection captcha renders on React forms, and
  images and HTML from the rich content editor are drawn in layouts.
- Tokens of joined records are filled and offered in the editor on CiviCRM 6.21 and later.
- A per-viewer debug mode shows the links to core's screens.
- `civi.afreact.assets` dispatches `Civi\Afreact\AssetsEvent`, which documents its `builder`,
  `panels` and `replaces` properties for listeners and static analysis.

### Changed

- Licensed under AGPL-3.0-or-later.
- Requires CiviCRM 6.20, the latest release, and PHP 8.2 or later; each release supports the latest CiviCRM release only.
- React forms are laid out alike in every Riverlea stream, and tables keep their columns in place
  while the next page loads.

### Fixed

- Many fixes to search filters and their URL state, conditional fields, autofill, drafts,
  selection and inline editing, smart groups built from grouped or combined searches, and bulk
  task results.

## [0.1.0] - 2026-10-07

### Added

- First release: FormBuilder forms and SearchKit displays render with React instead of Angular,
  while form and search definitions, APIs and permission checks stay those of core.
- Forms with blocks, joins, repeats, live rules, drafts and the checkout block; table, list, grid
  and tree displays with filters, in-place editing, drag ordering and bulk actions.
- Forms switch to React one by one through a setting; a support report lists every form and what
  the renderer cannot draw in it, and a form notes any part it cannot draw instead of dropping it.
- Markup and classes follow core's Angular templates, so the CiviCRM theme styles both alike.

[Unreleased]: https://github.com/civico-de/afreact/compare/v0.5.1...HEAD
[0.5.1]: https://github.com/civico-de/afreact/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/civico-de/afreact/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/civico-de/afreact/compare/v0.3.3...v0.4.0
[0.3.3]: https://github.com/civico-de/afreact/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/civico-de/afreact/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/civico-de/afreact/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/civico-de/afreact/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/civico-de/afreact/releases/tag/v0.2.0
[0.1.0]: https://github.com/civico-de/afreact/releases/tag/v0.1.0
