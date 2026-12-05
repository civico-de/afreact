<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Afform;
use Civi\Api4\SearchDisplay;

/**
 * The forms production mode hands to React: every non-block form whose raw markup MarkupSupport
 * accepts. Candidates using precompiled components also pass a check of the effective layout.
 */
final class ProductionForms {

  private static bool $resolving = FALSE;

  private static bool $readingMarkup = FALSE;

  /** @var array<string, list<string>> Keyed by the active Angular-cache generation for this request. */
  private static array $verified = [];

  /**
   * Cached in core's Angular cache, which saving a form or flushing caches clears.
   *
   * @return list<string>
   */
  public static function names(): array {
    if (self::$resolving) {
      return [];
    }
    $cache = CompiledElements::cacheGeneration();
    self::$resolving = TRUE;
    try {
      return self::$verified[$cache] ??= self::supportedNames();
    }
    finally {
      self::$resolving = FALSE;
    }
  }

  /** @return list<string> */
  private static function supportedNames(): array {
    $native = self::nativeNames();
    $compiled = CompiledElements::available();
    if ($compiled === []) {
      return $native;
    }
    $candidates = array_diff_key(self::candidates($compiled), array_flip($native));
    if ($candidates === []) {
      return $native;
    }
    $blocks = Afforms::cached('production_block_modules', Afforms::blocks(...));
    $compiler = new LayoutCompiler(Afforms::angular(), $blocks, new LayoutHtml([], requireLiterals: TRUE));
    $support = new CompiledLayout($compiled);
    foreach ($candidates as $name => $module) {
      try {
        $layout = $compiler->compile($module);
      }
      catch (UnavailableLayoutException $e) {
        \Civi::log()->debug('afreact skipped {form}: {reason}', ['form' => $name, 'reason' => $e->getMessage()]);
        continue;
      }
      if (!$support->supported($layout)) {
        continue;
      }
      $native[] = $name;
    }
    return $native;
  }

  /**
   * Raw native forms can be identified while core is still constructing the Angular module list.
   *
   * @return list<string>
   */
  public static function nativeNames(): array {
    if (self::$readingMarkup) {
      return [];
    }
    self::$readingMarkup = TRUE;
    try {
      return array_keys(self::candidates([]));
    }
    finally {
      self::$readingMarkup = FALSE;
    }
  }

  /**
   * @param array<string, mixed> $compiled
   * @return array<string, string> Form names and module names.
   */
  private static function candidates(array $compiled): array {
    $key = 'production_form_candidates_' . implode('_', array_keys($compiled));
    return Afforms::cached($key, static function () use ($compiled): array {
      $includeDisplays = self::displaysWithUnsupportedIncludes();
      $records = Afform::get(checkPermissions: FALSE)
        ->addSelect('name', 'type', 'directive_name', 'module_name', 'layout')
        ->setLayoutFormat('html')
        ->execute();
      $forms = [];
      $blocks = [];
      $modules = [];
      foreach ($records as $form) {
        $html = Record::string($form, 'layout');
        if ($html === NULL) {
          continue;
        }
        if (Record::string($form, 'type') === 'block') {
          $blocks[Afforms::field($form, 'directive_name')] = $html;
          continue;
        }
        $name = Afforms::field($form, 'name');
        $forms[$name] = $html;
        $modules[$name] = Afforms::field($form, 'module_name');
      }
      $markup = new MarkupSupport($includeDisplays, $blocks, $compiled);
      return array_intersect_key($modules, array_filter($forms, $markup->html(...)));
    });
  }

  /**
   * @return array<string, true>
   *   Keys `"<search>.<display>"` for SearchKit displays that require an Angular include template.
   */
  private static function displaysWithUnsupportedIncludes(): array {
    $found = [];
    $displays = SearchDisplay::get(checkPermissions: FALSE)
      ->addSelect('saved_search_id.name', 'name', 'settings', 'type')
      ->execute();
    foreach ($displays as $display) {
      $search = Record::string($display, 'saved_search_id.name');
      $name = Record::string($display, 'name');
      if (
        $search !== NULL
        && $name !== NULL
        && DisplaySupport::hasUnsupportedInclude(Record::array($display, 'settings'), Record::text($display, 'type'))
      ) {
        $found["{$search}.{$name}"] = TRUE;
      }
    }
    return $found;
  }

}
