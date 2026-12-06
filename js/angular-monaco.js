(function (angular) {
  "use strict";
  angular.module("afreactMonaco", []).directive("afreactMsgadmMonaco", [
    "afreactPartialViews",
    function (views) {
      return {
        restrict: "A",
        require: "ngModel",
        link(scope, element, attrs, model) {
          let alive = true;
          let editor;
          const options = () => scope.$eval(attrs.afreactMsgadmMonaco) || {};
          const canEdit = () =>
            !(attrs.ngDisabled ? scope.$eval(attrs.ngDisabled) : options().readOnly);
          const props = () => ({
            value: String(model.$viewValue ?? ""),
            editable: canEdit(),
            options: options(),
            original: scope.$eval(attrs.afreactEditorOriginal) || "",
            label: CRM.ts("afreact")(attrs.afreactEditorLabel),
            vs: CRM.crmMonaco?.paths.vs,
          });
          const render = () => editor?.update(props());
          model.$render = render;
          scope.$watchCollection(options, render);
          if (attrs.ngDisabled) scope.$watch(attrs.ngDisabled, render);
          if (attrs.afreactEditorOriginal) scope.$watch(attrs.afreactEditorOriginal, render);
          if (attrs.afreactTokenEvent)
            scope.$on(attrs.afreactTokenEvent, (_, token) => {
              if (canEdit()) editor?.insert(token);
            });
          scope.$on("$destroy", () => {
            alive = false;
            editor?.destroy();
          });
          views
            .load()
            .then((module) => {
              if (!alive) return;
              editor = module.mountMonaco(element[0], (value) => {
                if (alive && canEdit()) {
                  model.$setViewValue(value);
                  scope.$evalAsync();
                }
              });
              render();
            })
            .catch((error) => {
              if (alive) {
                element.attr("role", "alert");
                element.text(error.message || String(error));
              }
            });
        },
      };
    },
  ]);
})(angular);
