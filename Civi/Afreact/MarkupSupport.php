<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a form's raw markup runs without Angular: no Angular-only directive, tag or display
 * (DisplaySupport).
 */
final class MarkupSupport {

  /**
   * The one ng-if React evaluates itself.
   */
  public const SUBMIT_BUTTON_IF = 'afform.showSubmitButton';

  /**
   * The admin list menu, a conditional tab and the directives that need the Angular runtime.
   */
  private const ANGULAR_ONLY = [
    '/<af-admin-list-menu\b/i',
    '/<af-tab\b[^>]*\bng-if\s*=/i',
    '/\b(?:ng-(?:model|repeat|show|hide|switch|include|controller|init|change|submit|options|form|href|src|style|class)|crm-monaco|crm-ui-editable)\b/i',
  ];

  /**
   * A failed match, such as an exhausted backtrack limit, counts against the markup: the form
   * stays on Angular.
   *
   * @param array<string, true> $includeDisplays
   *   Keys `"<search>.<display>"` of displays with an Angular `include` column.
   */
  public static function html(string $html, array $includeDisplays = []): bool {
    foreach (self::ANGULAR_ONLY as $pattern) {
      if (preg_match($pattern, $html) !== 0) {
        return FALSE;
      }
    }
    return self::conditionsSupported($html) && DisplaySupport::html($html, $includeDisplays);
  }

  private static function conditionsSupported(string $html): bool {
    if (preg_match_all('/\bng-if\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $html, $matches, PREG_SET_ORDER) === FALSE) {
      return FALSE;
    }
    foreach ($matches as $match) {
      // One of the two quote groups holds the expression, the other is empty.
      if (trim(($match[1] ?? '') . ($match[2] ?? '')) !== self::SUBMIT_BUTTON_IF) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
