<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Afform;
use Civi\Api4\SearchDisplay;

/**
 * The forms production mode hands to React: every non-block form whose raw markup MarkupSupport
 * accepts. Reads Afform HTML layouts directly (without initializing Angular Manager, which would
 * re-enter hook_civicrm_angularModules -> Dashlets::forms -> Takeover::forms) plus one
 * SearchDisplay query.
 */
final class ProductionForms {

  private static bool $resolving = FALSE;

  /**
   * Cached in core's Angular cache, which saving a form or flushing caches clears.
   *
   * @return list<string>
   */
  public static function names(): array {
    if (self::$resolving) {
      return [];
    }
    return Afforms::cached('production_supported_forms', static function (): array {
      self::$resolving = TRUE;
      try {
        $includeDisplays = self::displaysWithIncludeColumns();
        $records = Afform::get(checkPermissions: FALSE)
          ->addSelect('name', 'type', 'directive_name', 'layout')
          ->setLayoutFormat('html')
          ->execute();
        $forms = [];
        $blocks = [];
        foreach ($records as $form) {
          $html = Record::string($form, 'layout');
          if ($html === NULL) {
            continue;
          }
          if (Record::string($form, 'type') === 'block') {
            $blocks[Afforms::field($form, 'directive_name')] = $html;
            continue;
          }
          $forms[Afforms::field($form, 'name')] = $html;
        }
        $markup = new MarkupSupport($includeDisplays, $blocks);
        return array_keys(array_filter($forms, $markup->html(...)));
      }
      finally {
        self::$resolving = FALSE;
      }
    });
  }

  /**
   * @return array<string, true>
   *   Keys `"<search>.<display>"` for SearchKit displays that contain an Angular `include` column.
   */
  private static function displaysWithIncludeColumns(): array {
    $found = [];
    $displays = SearchDisplay::get(checkPermissions: FALSE)
      ->addSelect('saved_search_id.name', 'name', 'settings')
      ->execute();
    foreach ($displays as $display) {
      $search = Record::string($display, 'saved_search_id.name');
      $name = Record::string($display, 'name');
      if ($search !== NULL && $name !== NULL && DisplaySupport::hasIncludeColumn(Record::array($display, 'settings'))) {
        $found["{$search}.{$name}"] = TRUE;
      }
    }
    return $found;
  }

}
