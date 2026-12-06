(function (angular) {
  "use strict";

  angular
    .module("afreactPartials", ["afreactPicker", "afreactMonaco"])
    .factory("afreactPartialViews", function () {
      let pending;
      return {
        load: function () {
          const views = this;
          const url = new URL(CRM.afreactPartials.entry, document.baseURI);
          if (!["http:", "https:"].includes(url.protocol))
            return Promise.reject(new Error("Invalid compiled view URL"));
          if (!pending) {
            // oxlint-disable-next-line no-unsanitized/method -- The extension's settings factory resolves this entry URL.
            pending = import(url.href).then(
              function (module) {
                views.current = module;
                return module;
              },
              function (error) {
                pending = undefined;
                throw error;
              },
            );
          }
          return pending;
        },
      };
    })
    .config([
      "$provide",
      function ($provide) {
        $provide.decorator("$templateRequest", [
          "$delegate",
          "afreactPartialViews",
          function (request, views) {
            let preparing = 0;
            function template(path, ignoreRequestError) {
              const original = request(path, ignoreRequestError);
              if (!CRM.afreactPartials?.templates?.includes(path)) return original;
              return original.then(function (html) {
                preparing++;
                return views
                  .load()
                  .then(function (compiled) {
                    return compiled.compiledPartial(path, html) ?? html;
                  })
                  .catch(function (error) {
                    console.error("Could not load the compiled partial", path, error);
                    return html;
                  })
                  .finally(function () {
                    preparing--;
                  });
              });
            }
            Object.defineProperty(template, "totalPendingRequests", {
              get: () => request.totalPendingRequests + preparing,
            });
            return template;
          },
        ]);
      },
    ]);
})(angular);
