<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Angular\Manager;

/** Core partials used by read-only SearchKit controls beside a compiled component. */
final class SearchTemplates {

  public static function field(string $type): bool {
    return self::match(Afforms::angular(), 'org.civicrm.afform', 'af', ['afField', "fields/{$type}"]);
  }

  /** @param array<mixed> $settings */
  public static function table(array $settings): bool {
    $table = ['crmSearchDisplayTable', 'crmSearchDisplayTableBody', 'crmSearchDisplayTableLoading'];
    if (!empty($settings['collapsible'])) {
      $table[] = 'crmSearchDisplayTaskHeader';
      $table[] = 'crmSearchDisplayToggleCollapse';
    }
    $angular = Afforms::angular();
    return (
      self::match($angular, 'org.civicrm.search_kit', 'crmSearchDisplayTable', $table)
      && self::match($angular, 'org.civicrm.search_kit', 'crmSearchDisplay', [
        'Pager',
        'ResultCount',
        'colType/field',
        'searchDisplayError',
      ])
    );
  }

  /** @param list<string> $partials */
  private static function match(Manager $angular, string $extension, string $module, array $partials): bool {
    $effective = $angular->getPartials($module);
    foreach ($partials as $name) {
      $path = CompiledFiles::path($extension, "ang/{$module}/{$name}.html");
      if ($path === NULL || file_get_contents($path) !== Record::string($effective, "~/{$module}/{$name}.html")) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
