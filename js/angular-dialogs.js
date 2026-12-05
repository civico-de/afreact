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
              if (active.has(id)) {
                const existing = active.get(id);
                return existing.path === path && existing.model === model
                  ? existing.done
                  : $q.reject();
              }
              const allowed = CRM.afreactDialogs?.templates;
              if (!allowed || !Object.hasOwn(allowed, path) || allowed[path] !== id) {
                return open.call(service, id, path, model, options);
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
                    path,
                    typeof template === "string" ? template : template && template.data,
                  );
                  if (!shell) return path;
                  const key = "afreact-dialog:" + path;
                  templates.put(key, shell);
                  return key;
                })
                .catch(function (error) {
                  console.error("Could not prepare the compiled dialog", error);
                  return path;
                });
              const current = { path, model };
              function release() {
                if (active.get(id) === current) active.delete(id);
              }
              const onClose = options?.close;
              const dialogOptions = {
                ...options,
                close(event, ui) {
                  // jQuery UI removes the dialog before Angular settles its promise on the next digest.
                  release();
                  onClose?.(event, ui);
                },
              };
              current.done = prepared
                .then(function (template) {
                  return open.call(service, id, template, model, dialogOptions);
                })
                .finally(release);
              active.set(id, current);
              return current.done;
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
