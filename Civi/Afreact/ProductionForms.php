<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Angular\Manager;
use Civi\Api4\Afform;
use Civi\Api4\SearchDisplay;

/**
 * The forms production mode hands to React: every non-block form whose raw markup MarkupSupport
 * accepts. Read from raw partials and one SearchDisplay query, without compiling each form.
 */
final class ProductionForms {

  /**
   * Cached in core's Angular cache, which saving a form or flushing caches clears.
   *
   * @return list<string>
   */
  public static function names(): array {
    return Afforms::cached('production_supported_forms', static function (): array {
      $angular = Afforms::angular();
      $includeDisplays = self::displaysWithIncludeColumns();
      $records = Afform::get(checkPermissions: FALSE)
        ->addWhere('type', '!=', 'block')
        ->addSelect('name', 'module_name')
        ->execute();
      $supported = [];
      foreach ($records as $form) {
        $name = Afforms::field($form, 'name');
        $html = self::html($angular, Afforms::field($form, 'module_name'));
        if ($html !== NULL && MarkupSupport::html($html, $includeDisplays)) {
          $supported[] = $name;
        }
      }
      return $supported;
    });
  }

  /**
   * The form's own markup, or NULL when its module has none to read.
   */
  private static function html(Manager $angular, string $module): ?string {
    try {
      $partials = $angular->getRawPartials($module);
    }
    catch (\Throwable) {
      return NULL;
    }
    return Record::string($partials, "~/{$module}/{$module}.aff.html");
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
