# A precompiled fallback for afreact

**Design and experiments for CiviCRM 6.20.4.** Use afreact’s native components wherever they cover the required behavior. A build-time compiler can fill a gap when the behavior lives in an existing AngularJS component and reproducing its controller in React would duplicate substantial logic.

## Choosing the renderer

1. Use the existing native component or extension integration when it supports the effective layout. Fix a defect in that implementation directly.
2. For an unsupported component, use a precompiled implementation when it matches the installed source and its behavior has been verified. For example, an otherwise native Afform could embed a compiled activity feed while afreact continues to own the surrounding form.
3. When neither implementation covers the component and its dependencies, keep the established AngularJS integration or classic page. A child that relies on its parent’s AngularJS scope may need the whole page to stay in AngularJS. The builders already have a policy for these cases. [Builder fallback decision](adr/0007-fallback-per-page-and-angular-islands.md)

Choose before mounting, while there is still one owner for form state. A failed save stays with that owner and uses its normal error handling. Switching renderers after submission could repeat a write or discard edits.

## Source and coverage

The inventory covers Afform, SearchKit and their editors, dashboards, CiviMail, CiviCase, import, and other bundled AngularJS screens. Compiler work starts with a specific gap in native coverage. Route registration, controllers, directives, services, CSS and third-party integrations are part of the target.

In the 6.20.4 Git tag, the first-party `ang/` directories contain 105 stored Afform layouts, 319 other HTML templates, 237 JavaScript files and 61 module manifests. This count excludes mock modules, tests and fixture directories. Among the 319 templates, 209 use `ng-if`, 196 use `ng-model`, 142 use `ng-repeat` and 136 use `ng-click`. A template can use several. These are counts of source files and attributes. A single template may represent anything from a loading indicator to a substantial part of an editor.

Static files give only the first part of the inventory. Core discovers modules through `Civi\Angular\Manager`, extensions can register modules at runtime, and callbacks supply additional partials. Core also installs JavaScript dependencies through Composer. For example, the runtime inventory of a 6.20.4 Standalone preview, including its enabled extensions, contained 146 modules. Of those, 92 registered a partials callback. Installations with different extensions have different inventories.

A coverage report should identify each reachable route or placement, its modules, templates, controller dependencies, and any feature that prevents native rendering. Include a scenario with each bundled extension enabled before claiming coverage of the distribution. Keep third-party dependencies and generated layouts visible in that report. Test fixtures can exercise the compiler but should not inflate product coverage.

## What runs when

| Input | Compilation point | Browser receives |
| --- | --- | --- |
| Versioned templates and component definitions shipped in an extension | Build or release CI | A React module and the supported controller adapters it imports |
| A form edited in FormBuilder, a composed block, or markup altered on an installation | After CiviCRM resolves the effective layout, on the server | A cached, validated tree of rendering operations interpreted by small React components |
| Record values, permission-dependent actions, translations and per-user settings | Request or interaction through the existing CiviCRM APIs | The data and permissions belonging to the current session |

The static compiler should parse HTML and AngularJS expressions on the build machine, retain source locations, and emit React calls with ordinary event handlers. Compare the effective layout against the build artifact before choosing it. For site-authored markup, keep executable functions out of the generated tree. Cache only the structural part that can safely be shared. Include changes to blocks, hooks, templates and the compiler version in invalidation, and account for locale and permissions wherever they affect structure. Administrators should be able to save forms on a CiviCRM installation without a JavaScript build toolchain.

## Controller and service behavior

Read the module registration, exports and declared dependencies along with the template. Interpolation, conditionals, keyed lists, events and one-time values can compile to React operations. A reusable adapter can supply CiviCRM’s API and translation functions. Controllers with mutable state need a tested way to notify React after user events and asynchronous completion. Treat cancellation, destruction, focus, validation and two-way bindings as observable behavior.

Transclusion, inherited controllers, link functions, digest watchers, routing, dialogs, file uploads, and jQuery plugins need individual contracts or native equivalents. Record an unsupported feature against its source and screen. Keep the existing renderer for that whole screen until the full path works. A partial render that drops a control or changes a submission cannot count as coverage.

## Evidence and decision

A local Chromium experiment precompiled the unchanged activity feed template into a 3,232-byte JavaScript module and ran its original controller with simulated services. It exercised seven filters, mobile selection, pagination, a contact link, focus after loading, an empty state and retry. The same compiler handled core’s SearchKit search button, including its loading state and one-time label. The browser bundle contained React, React DOM, Scheduler and generated application code. HTML and expression parsers remained on the build machine. The experiment is separate from afreact’s shipped renderer.

### CiviMail save dialog

The prototype compiled the 6.20.4 message-template dialog and ran the original parent controller, dialog controller and message-template service. A Chromium comparison used AngularJS 1.8.2 as the reference. Both versions ran with the same in-memory API and HTML dialog host. Six scenarios matched: update the selected template, save a new one, open with no selection, cancel, receive a delayed lookup, and enter a title with surrounding spaces. The checks compared the submitted parameters and the template ID assigned to the mailing. The delayed-lookup test waited for the response before saving. The integrated browser test also saves a template from a CiviMail draft, reopens it for update and cancels. Its admin session exercises the normal persistence path. The prototype comparison covers the delayed lookup. The whitespace case exposed a requirement for the text-input adapter: preserve the typed text while trimming the model value used for the API call. [CiviMail dialog](https://github.com/civicrm/civicrm-core/blob/6.20.4/ext/civi_mail/ang/crmMailing/SaveMsgTemplateDialogCtrl.html)

### Upstream controller changes

A separate controller-only test loaded the export mapping dialog from 6.20.0 and 6.20.4 with the same synthetic mapping names. The template is identical in both tags. Checking an existing name in 6.20.0 throws an exception. With the 6.20.4 controller the same check rejects a case-insensitive duplicate and accepts a distinct name. Calling the tagged controllers directly isolated the effect of this upstream change. The export browser test opens the field picker, saves a mapping, reopens it and checks duplicate-name validation. [6.20.0 controller](https://github.com/civicrm/civicrm-core/blob/6.20.0/ang/exportui/exportui.js) · [6.20.4 controller](https://github.com/civicrm/civicrm-core/blob/6.20.4/ang/exportui/exportui.js)

### Bundled directives

Across the first-party JavaScript files above, static analysis recognized 87 directive registrations. Scanning the corresponding factory syntax found object properties named `link` in 63 registrations, `require` in 33 and `transclude` in 12. The search includes nested objects and the categories overlap. This inventory identifies candidates for inspection. Establishing what each directive does requires tracing its registration and callers.

### Reusing Select2 directives

A second prototype extracted CiviMail’s message-template picker and SearchKit’s Mailing Type input from 6.20.4. One React component mounted both original directive link functions, passed in the compiled model and options bindings, and destroyed each widget on unmount. Select2 and jQuery still render the dropdown. The host supplies the enclosing scope, translated labels, synthetic API and the resolved CiviMail input name and ID. [CiviMail picker](https://github.com/civicrm/civicrm-core/blob/6.20.4/ext/civi_mail/ang/crmMailing/Templates.js) · [SearchKit Mailing Type input](https://github.com/civicrm/civicrm-core/blob/6.20.4/ext/search_kit/ang/crmSearchTasks/crmSearchTaskMailing.html)

In Chromium, mouse and keyboard selections produced the same model values in both renderers. Selecting a CiviMail template loaded the expected subject, text and HTML through the original controller. Both pickers followed external model changes and reopened after unmount. With a search held open across teardown, the AngularJS reference delivered a late callback to a destroyed Select2 dropdown and raised an exception. The React adapter ties callback delivery to the requesting widget or controller. The replacement dropdown and mailing model survived late search and template-load responses.

This supports a shared adapter for these two single-select inputs. Multi-value models, validation, replacing the list of options, and routes containing several interacting controls require separate tests. The first integrated fallback is the Berlin Districts activity feed. Its normal Afform route and dashboard dashlet mount the compiled element. The integration tests exercise both placements, filters, and eligibility when the effective source changes. Seven CiviCRM 6.20.4 templates use the existing AngularJS dialog service: the CiviMail template saver, recipient sample, mailing-component preview, HTML, plain-text and combined content previews, and the export mapping saver. React renders each compiled body. The installed controller supplies the preview data or handles the save. The Select2 picker remains experimental. [Renderer architecture](architecture.md#precompiled-fallback-components)

The building blocks already exist. parse5 supplies an HTML parser, and Babel demonstrates emitting production React calls. A migration tool such as ng2react generates new component source ahead of time. A bridge such as angular2react keeps AngularJS running. Neither provides CiviCRM’s module discovery, effective layouts or controller contracts. [parse5](https://parse5.js.org/) · [Babel JSX transform](https://babeljs.io/docs/babel-plugin-transform-react-jsx) · [ng2react](https://ng2react.readthedocs.io/en/latest/) · [angular2react](https://github.com/coatue-oss/angular2react)
