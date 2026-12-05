<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * SearchKit display elements and the include templates their React renderers support.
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

  private const CELL_INCLUDES = ['~/afAdmin/afListPlacementColumn.html', '~/crmMsgadm/tagsColumn.html'];

  /** @param array<mixed> $settings A SearchDisplay's settings. */
  public static function hasUnsupportedInclude(array $settings, string $displayType): bool {
    $paths = in_array($displayType, ['table', 'list', 'grid', 'tree'], TRUE) ? self::CELL_INCLUDES : [];
    foreach (Record::array($settings, 'columns') as $column) {
      if (Record::string($column, 'type') === 'include' && !in_array(Record::string($column, 'path'), $paths, TRUE)) {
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
