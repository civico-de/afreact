<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Afform;
use Civi\Api4\SearchDisplay;

/**
 * The `afreact_forms` setting: the forms React renders wherever core places them.
 *
 * FormPage takes over their pages, Placements their tabs and ContactLayout blocks,
 * PlacedSnippets their summary blocks and Dashlets their dashlets. Each runs after core's
 * listeners (placement listeners at 0, hook functions at -100, the dashboard's modules at
 * -2000) and replaces only what core put there.
 */
final class Takeover {

  public const SETTING = 'afreact_forms';

  public const PRODUCTION_SETTING = 'afreact_production';

  /**
   * SearchKit display tags implemented by the React renderer.
   */
  private const SUPPORTED_SEARCH_TAGS = [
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
    'ng-href' => TRUE,
    'ng-src' => TRUE,
    'ng-style' => TRUE,
    'ng-class' => TRUE,
    'crm-monaco' => TRUE,
    'crm-ui-editable' => TRUE,
  ];

  /**
   * Listener priority after core's.
   */
  public const AFTER_CORE = -200;

  /**
   * Core's template for a placed form, and afreact's, which reads the form name from `afreact`.
   */
  public const CORE_INLINE_TEMPLATE = 'afform/InlineAfform.tpl';

  public const INLINE_TEMPLATE = 'afreact/InlineAfform.tpl';

  public static function isProduction(): bool {
    return (bool) \Civi::settings()->get(self::PRODUCTION_SETTING);
  }

  /**
   * @return list<string>
   *   Names of the forms React renders.
   */
  public static function forms(): array {
    if (self::isProduction()) {
      return self::supportedForms();
    }
    $forms = \Civi::settings()->get(self::SETTING);
    return is_array($forms) ? array_values(array_filter($forms, 'is_string')) : [];
  }

  /**
   * Every non-block form whose markup does not require Angular-only directives or templates.
   *
   * Uses raw partials + one SearchDisplay query (avoiding per-form ChangeSet/phpQuery compilation)
   * and caches the result in core's Angular cache, which saving a form or flushing caches clears.
   *
   * @return list<string>
   */
  public static function supportedForms(): array {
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
        $module = Afforms::field($form, 'module_name');
        try {
          $partials = $angular->getRawPartials($module);
        }
        catch (\Throwable) {
          continue;
        }
        $html = is_array($partials) ? $partials["~/{$module}/{$module}.aff.html"] ?? NULL : NULL;
        if (!is_string($html)) {
          continue;
        }
        if (self::htmlSupported($html, $includeDisplays)) {
          $supported[] = $name;
        }
      }
      return $supported;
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
      $settings = $display['settings'] ?? NULL;
      if (!is_array($settings) || !isset($settings['columns']) || !is_array($settings['columns'])) {
        continue;
      }
      foreach ($settings['columns'] as $column) {
        if (is_array($column) && ($column['type'] ?? NULL) === 'include') {
          $search = Record::string($display, 'saved_search_id.name');
          $name = Record::string($display, 'name');
          if ($search !== NULL && $name !== NULL) {
            $found["{$search}.{$name}"] = TRUE;
          }
          break;
        }
      }
    }
    return $found;
  }

  /**
   * Fast static check of an Afform's raw HTML for Angular-only directives, tags, or include columns.
   *
   * @param array<string, true> $includeDisplays
   */
  public static function htmlSupported(string $html, array $includeDisplays = []): bool {
    if (preg_match('/<af-admin-list-menu\b/i', $html) === 1) {
      return FALSE;
    }
    if (
      preg_match(
        '/\b(?:ng-(?:model|repeat|show|hide|switch|include|controller|init|change|submit|options|form|href|src|style|class)|crm-monaco|crm-ui-editable)\b/i',
        $html,
      ) === 1
    ) {
      return FALSE;
    }
    if (preg_match('/<af-tab\b[^>]*\bng-if\s*=/i', $html) === 1) {
      return FALSE;
    }
    if (preg_match_all('/\bng-if\s*=\s*(?:"([^"]*)"|\'([^\']*)\')/i', $html, $ifMatches, PREG_SET_ORDER)) {
      foreach ($ifMatches as $match) {
        $expr = trim($match[1] !== '' ? $match[1] : $match[2] ?? '');
        if ($expr !== 'afform.showSubmitButton') {
          return FALSE;
        }
      }
    }
    if (preg_match_all('/<(crm-search-display-[a-z0-9-]+)\b([^>]*)>/i', $html, $displayMatches, PREG_SET_ORDER)) {
      foreach ($displayMatches as $match) {
        $tag = strtolower($match[1]);
        if (!isset(self::SUPPORTED_SEARCH_TAGS[$tag])) {
          return FALSE;
        }
        $attrs = $match[2];
        if (
          preg_match('/\bsearch-name\s*=\s*["\']([^"\']+)["\']/i', $attrs, $s) === 1
          && preg_match('/\bdisplay-name\s*=\s*["\']([^"\']+)["\']/i', $attrs, $d) === 1
          && isset($includeDisplays["{$s[1]}.{$d[1]}"])
        ) {
          return FALSE;
        }
      }
    }
    return TRUE;
  }

  /**
   * @param array<mixed> $nodes
   */
  public static function layoutSupported(array $nodes): bool {
    foreach ($nodes as $node) {
      if (!is_array($node)) {
        continue;
      }
      $tag = isset($node['#tag']) && is_string($node['#tag']) ? $node['#tag'] : '';
      if ($tag === 'af-admin-list-menu') {
        return FALSE;
      }
      if (str_starts_with($tag, 'crm-search-display-') && !isset(self::SUPPORTED_SEARCH_TAGS[$tag])) {
        return FALSE;
      }
      if (str_starts_with($tag, 'crm-search-display-')) {
        $settings = $node['settings'] ?? NULL;
        if (is_array($settings) && isset($settings['columns']) && is_array($settings['columns'])) {
          foreach ($settings['columns'] as $column) {
            if (is_array($column) && ($column['type'] ?? NULL) === 'include') {
              return FALSE;
            }
          }
        }
      }
      foreach ($node as $attr => $value) {
        if (!is_string($attr) || str_starts_with($attr, '#')) {
          continue;
        }
        if (isset(self::ANGULAR_ATTRIBUTES[$attr])) {
          return FALSE;
        }
        if ($attr === 'ng-if') {
          if ($tag === 'af-tab' || $value !== 'afform.showSubmitButton') {
            return FALSE;
          }
        }
      }
      if (isset($node['#children']) && is_array($node['#children']) && !self::layoutSupported($node['#children'])) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /**
   * Options of the setting: every form but blocks, which core only places inside other forms.
   *
   * @return array<string, string>
   */
  public static function formOptions(): array {
    $options = [];
    $forms = Afform::get(checkPermissions: FALSE)
      ->addWhere('type', '!=', 'block')
      ->addSelect('name', 'title')
      ->addOrderBy('title')
      ->execute();
    foreach ($forms as $form) {
      $name = Afforms::field($form, 'name');
      $title = Record::string($form, 'title') ?? '';
      $options[$name] = $title === '' ? $name : "{$title} ({$name})";
    }
    return $options;
  }

  /**
   * @return array<string, string>
   *   Angular module name => form name, for the listed forms.
   */
  public static function modules(): array {
    $forms = self::forms();
    if ($forms === []) {
      return [];
    }
    $modules = [];
    $records = Afform::get(checkPermissions: FALSE)
      ->addWhere('name', 'IN', $forms)
      ->addSelect('name', 'module_name')
      ->execute();
    foreach ($records as $form) {
      $modules[Afforms::field($form, 'module_name')] = Afforms::field($form, 'name');
    }
    return $modules;
  }

  /**
   * Rebuilds the routes at once, as core's settings forms do; a cleared table would be rebuilt
   * by every request that finds it empty, racing the pages served meanwhile.
   */
  public static function rebuildMenu(): void {
    \CRM_Core_Menu::clear();
    \CRM_Core_Menu::rebuild();
  }

}
