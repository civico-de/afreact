(function (angular) {
  "use strict";

  angular
    .module("afreactDialogs", ["dialogService"])
    .factory("afreactDialogViews", function () {
      let pending;
      return {
        load: function () {
          const views = this;
          // The extension resource URL includes CiviCRM's cache code and may use a configured asset host.
          const entry = new URL(CRM.afreactDialogs.entry, document.baseURI);
          if (!["http:", "https:"].includes(entry.protocol))
            return Promise.reject(new Error("Invalid dialog resource URL"));
          return (
            pending ||
            // oxlint-disable-next-line no-unsanitized/method -- The PHP settings factory resolves this extension-owned module.
            (pending = import(entry.href).then(
              function (module) {
                views.current = module;
                return module;
              },
              function (error) {
                pending = undefined;
                throw error;
              },
            ))
          );
        },
      };
    })
    .config([
      "$provide",
      function ($provide) {
        $provide.decorator("dialogService", [
          "$delegate",
          "$templateCache",
          "$q",
          "afreactDialogViews",
          function (service, templates, $q, views) {
            const open = service.open;
            const active = new Map();
            service.open = function (id, path, model, options) {
              const allowed = CRM.afreactDialogs.templates;
              if (!Object.hasOwn(allowed, id) || allowed[id] !== path) {
                return open.call(service, id, path, model, options);
              }
              if (active.has(id)) {
                const existing = active.get(id);
                return existing.model === model ? existing.done : $q.reject();
              }
              const prepared = $q
                .when()
                .then(() => $q.all([views.load(), templates.get(path)]))
                .then(function (resolved) {
                  const compiled = resolved[0];
                  const template = resolved[1];
                  if (
                    typeof compiled.mount !== "function" ||
                    typeof compiled.wrapper !== "function"
                  ) {
                    throw new Error("Unrecognized compiled dialog module");
                  }
                  const shell = compiled.wrapper(
                    id,
                    typeof template === "string" ? template : template && template.data,
                  );
                  if (!shell) return path;
                  const key = "afreact-dialog:" + id;
                  templates.put(key, shell);
                  return key;
                })
                .catch(function (error) {
                  console.error("Could not prepare the compiled dialog", error);
                  return path;
                });
              const done = prepared
                .then(function (template) {
                  return open.call(service, id, template, model, options);
                })
                .finally(function () {
                  active.delete(id);
                });
              active.set(id, { model: model, done: done });
              return done;
            };
            return service;
          },
        ]);
      },
    ])
    .directive("afreactDialog", [
      "afreactDialogViews",
      function (views) {
        return {
          restrict: "A",
          link: function (scope, element, attributes) {
            views.current.mount(attributes.afreactDialog, scope, element[0]);
          },
        };
      },
    ]);
})(angular);
