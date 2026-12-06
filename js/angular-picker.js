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
            // ck-allow-api3 -- CiviMail's getlist searches exact IDs and applies the site's wildcard and paging settings.
            getList: (params) => CRM.api3("MessageTemplate", "getlist", params),
          });
        },
      };
    },
  ]);
})(angular);
