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
  public static function needsAngular(\DOMElement $element, array $includeDisplays): bool {
    if (!isset(self::TAGS[$element->tagName])) {
      return FALSE;
    }
    $search = $element->getAttribute('search-name');
    $display = $element->getAttribute('display-name');
    return $search !== '' && $display !== '' && isset($includeDisplays["{$search}.{$display}"]);
  }

}
