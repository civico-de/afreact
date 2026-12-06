<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Angular attributes understood by the native layout renderer. */
final class LayoutAttributes {

  /**
   * AngularJS attributes that require the Angular runtime.
   */
  private const ANGULAR_ATTRIBUTES = [
    'ng-model' => TRUE,
    'ng-repeat' => TRUE,
    'ng-show' => TRUE,
    'ng-hide' => TRUE,
    'ng-switch' => TRUE,
    'ng-include' => TRUE,
    'ng-controller' => TRUE,
    'ng-init' => TRUE,
    'ng-change' => TRUE,
    'ng-submit' => TRUE,
    'ng-options' => TRUE,
    'ng-form' => TRUE,
    'ng-src' => TRUE,
    'ng-style' => TRUE,
    'ng-class' => TRUE,
    'crm-monaco' => TRUE,
    'crm-ui-editable' => TRUE,
  ];

  /** @param array<mixed>|\DOMElement $node */
  public static function supported(string $tag, string|int $attribute, mixed $value, array|\DOMElement $node): bool {
    return match ($attribute) {
      'ng-if' => self::supportsCondition($tag, $value) || RouteNotice::supported($node),
      'ng-href' => self::supportsLink($tag, $value),
      default => !isset(self::ANGULAR_ATTRIBUTES[$attribute]),
    };
  }

  private static function supportsCondition(string $tag, mixed $value): bool {
    if (!is_string($value)) {
      return FALSE;
    }
    return $tag === 'af-tab'
      ? isset(TabPermissions::CONDITIONS[$value])
      : trim($value) === MarkupSupport::SUBMIT_BUTTON_IF;
  }

  /** Literal links and the crmUrl() calls used by AdminUI, as expressions.ts evaluates them. */
  private static function supportsLink(string $tag, mixed $href): bool {
    if ($tag !== 'a' || !is_string($href)) {
      return FALSE;
    }
    if (preg_match('~^https?://[^\s{}<>"\x27]+$~iD', $href) === 1) {
      return TRUE;
    }
    // Literal paths and query arguments only. Other expression shapes belong to Angular.
    $path = '(?:"civicrm/[a-zA-Z0-9_/?&=.%+-]+"|\'civicrm/[a-zA-Z0-9_/?&=.%+-]+\')';
    $value = '(?:"[a-zA-Z0-9_.-]*"|\'[a-zA-Z0-9_.-]*\'|-?[0-9]+)';
    $pair = '[a-zA-Z_][a-zA-Z0-9_]*\s*:\s*' . $value;
    $params = '\{\s*' . $pair . '(?:\s*,\s*' . $pair . ')*\s*\}';
    return (
      preg_match(
        '~^\s*\{\{\s*(?:::)?\s*crmUrl\(\s*' . $path . '(?:\s*,\s*' . $params . ')?\s*\)\s*\}\}\s*$~D',
        $href,
      ) === 1
    );
  }

}
