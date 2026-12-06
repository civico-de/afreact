(function (angular) {
  "use strict";
  angular.module("afreactPicker", []).directive("afreactMailingPicker", [
    "afreactPartialViews",
    function (views) {
      return {
        restrict: "A",
        require: ["ngModel", "^crmUiIdScope"],
        link(scope, element, attrs, controllers) {
          views.current.mountPicker(scope, element[0], {
            model: controllers[0],
            fieldId: (key) => controllers[1].get(key),
            permission: attrs.pickerPermission,
            title: attrs.pickerTitle,
            icon: attrs.pickerIcon,
            buttonClass: attrs.pickerButtonClass,
            getList: (params) => CRM.api3("MessageTemplate", "getlist", params),
          });
        },
      };
    },
  ]);
})(angular);
