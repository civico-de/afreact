(function (angular) {
  "use strict";

  angular
    .module("afreactDialogs", ["dialogService", "afreactPartials"])
    .config([
      "$provide",
      function ($provide) {
        $provide.decorator("dialogService", [
          "$delegate",
          "$templateCache",
          "$q",
          "afreactPartialViews",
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
              const partials = CRM.afreactPartials?.dialogs;
              const partial = !!partials && Object.hasOwn(partials, path) && partials[path] === id;
              if (!partial && (!allowed || !Object.hasOwn(allowed, path) || allowed[path] !== id)) {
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
                  const body = (value) => (typeof value === "string" ? value : value && value.data);
                  const dependencies = compiled.dependencies?.(path) ?? [];
                  return $q
                    .all(dependencies.map((key) => templates.get(key)))
                    .then(function (values) {
                      const sources = Object.fromEntries(
                        dependencies.map((key, i) => [key, body(values[i])]),
                      );
                      const shell = partial
                        ? compiled.compiledPartial(path, body(template))
                        : compiled.wrapper(path, body(template), sources);
                      if (!shell) return path;
                      const key = "afreact-dialog:" + path;
                      templates.put(key, shell);
                      return key;
                    });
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
      "afreactPartialViews",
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
