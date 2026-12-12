<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Angular attributes understood by the native layout renderer. */
final class LayoutAttributes {

  /**
   * AngularJS attributes that require the Angular runtime.
   */
  private const ANGULAR_DIRECTIVE = '/\b(?:ng-(?:model|repeat|show|hide|switch|include|controller|init|change|submit|options|form|src|style|class)|crm-monaco|crm-ui-editable)\b/i';

  /** @param array<mixed>|\DOMElement $node */
  public static function supported(string $tag, string|int $attribute, mixed $value, array|\DOMElement $node): bool {
    // Check parsed directives, including data-ng-* and class directives. A failed match stays on Angular.
    if (
      is_string($attribute)
      && preg_match(self::ANGULAR_DIRECTIVE, $attribute) !== 0
      || $attribute === 'class'
      && is_string($value)
      && preg_match(self::ANGULAR_DIRECTIVE, $value) !== 0
    ) {
      return FALSE;
    }
    return match ($attribute) {
      'ng-if' => self::supportsCondition($tag, $value) || RouteNotice::supported($node),
      'ng-href' => self::supportsLink($tag, $value),
      default => TRUE,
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
