<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Which SearchKit displays React renders: its own display types, without Angular `include` columns.
 */
final class DisplaySupport {

  /**
   * SearchKit display tags implemented by the React renderer.
   */
  public const TAGS = [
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

  /**
   * @param array<string, true> $includeDisplays
   */
  public static function html(string $html, array $includeDisplays): bool {
    if (preg_match_all('/<(crm-search-display-[a-z0-9-]+)\b([^>]*)>/i', $html, $matches, PREG_SET_ORDER) === FALSE) {
      return FALSE;
    }
    foreach ($matches as $match) {
      $key = self::displayKey($match[2]);
      if (!isset(self::TAGS[strtolower($match[1])]) || $key !== NULL && isset($includeDisplays[$key])) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /**
   * `"<search>.<display>"` of a display tag's attributes, or NULL when it names no display.
   */
  private static function displayKey(string $attributes): ?string {
    preg_match('/\bsearch-name\s*=\s*["\']([^"\']+)["\']/i', $attributes, $search);
    preg_match('/\bdisplay-name\s*=\s*["\']([^"\']+)["\']/i', $attributes, $display);
    return isset($search[1], $display[1]) ? "{$search[1]}.{$display[1]}" : NULL;
  }

}
