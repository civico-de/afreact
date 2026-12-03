<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a form's raw markup runs without Angular: no Angular-only directive, tag or display.
 */
final class MarkupSupport {

  /**
   * SearchKit display tags implemented by the React renderer.
   */
  public const SEARCH_TAGS = [
    'crm-search-display-table' => TRUE,
    'crm-search-display-list' => TRUE,
    'crm-search-display-grid' => TRUE,
    'crm-search-display-tree' => TRUE,
    'crm-search-display-batch' => TRUE,
    'crm-search-display-chart-kit' => TRUE,
    'crm-search-display-autocomplete' => TRUE,
    'crm-search-display-entity' => TRUE,
  ];

  /**
   * The admin list menu, a conditional tab and the directives that need the Angular runtime.
   */
  private const ANGULAR_ONLY = '/<af-admin-list-menu\b|<af-tab\b[^>]*\bng-if\s*=|\b(?:ng-(?:model|repeat|show|hide|switch|include|controller|init|change|submit|options|form|href|src|style|class)|crm-monaco|crm-ui-editable)\b/i';

  /**
   * The one ng-if React evaluates itself.
   */
  public const SUBMIT_BUTTON_IF = 'afform.showSubmitButton';

  /**
   * @param array<string, true> $includeDisplays
   *   Keys `"<search>.<display>"` of displays with an Angular `include` column.
   */
  public static function html(string $html, array $includeDisplays = []): bool {
    return (
      preg_match(self::ANGULAR_ONLY, $html) !== 1
      && self::conditionsSupported($html)
      && self::displaysSupported($html, $includeDisplays)
    );
  }

  /**
   * @param array<mixed> $settings
   *   A SearchDisplay's settings.
   */
  public static function hasIncludeColumn(array $settings): bool {
    foreach (Record::array($settings, 'columns') as $column) {
      if (Record::string($column, 'type') === 'include') {
        return TRUE;
      }
    }
    return FALSE;
  }

  private static function conditionsSupported(string $html): bool {
    preg_match_all('/\bng-if\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $html, $matches, PREG_SET_ORDER);
    foreach ($matches as $match) {
      // One of the two quote groups holds the expression, the other is empty.
      if (trim(($match[1] ?? '') . ($match[2] ?? '')) !== self::SUBMIT_BUTTON_IF) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /**
   * @param array<string, true> $includeDisplays
   */
  private static function displaysSupported(string $html, array $includeDisplays): bool {
    preg_match_all('/<(crm-search-display-[a-z0-9-]+)\b([^>]*)>/i', $html, $matches, PREG_SET_ORDER);
    foreach ($matches as $match) {
      if (!isset(self::SEARCH_TAGS[strtolower($match[1])]) || isset($includeDisplays[self::displayKey($match[2])])) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /**
   * `"<search>.<display>"` of a display tag's attributes, or '' when it names no display.
   */
  private static function displayKey(string $attributes): string {
    preg_match('/\bsearch-name\s*=\s*["\']([^"\']+)["\']/i', $attributes, $search);
    preg_match('/\bdisplay-name\s*=\s*["\']([^"\']+)["\']/i', $attributes, $display);
    return isset($search[1], $display[1]) ? "{$search[1]}.{$display[1]}" : '';
  }

}
