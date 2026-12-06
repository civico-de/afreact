<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use CRM_Afreact_ExtensionUtil as E;

/** Compiled controls embedded in existing Angular pages. */
final class CompiledPartials {

  private const SCRIPTS = ['js/angular-partials.js', 'js/angular-picker.js', 'js/angular-monaco.js'];

  /** @param array<mixed> $modules */
  public static function register(array &$modules): bool {
    if (self::entry() === NULL) {
      return FALSE;
    }
    foreach ([...self::SCRIPTS, 'js/angular-dialogs.js'] as $file) {
      if (!is_readable(E::path($file))) {
        return FALSE;
      }
    }
    $modules['afreactPartials'] = [
      'ext' => E::LONG_NAME,
      'js' => self::SCRIPTS,
      'requires' => [],
      'basePages' => [],
      'settingsFactory' => [self::class, 'settings'],
    ];
    return TRUE;
  }

  public static function entry(): ?string {
    $entry = 'dist/afreact-dialogs.js';
    if (!is_file(E::path($entry))) {
      return NULL;
    }
    $url = \Civi::resources()->getUrl(E::LONG_NAME, $entry, TRUE);
    return is_string($url) && $url !== '' ? $url : NULL;
  }

  /** @return array<mixed> */
  private static function registry(): array {
    return Record::readJsonFile(E::path('resources/partials.json'));
  }

  /** @return array{entry: ?string, templates: list<array-key>, dialogs: array<array-key, string>} */
  public static function settings(): array {
    $entry = self::entry();
    $specs = $entry !== NULL && Takeover::isProduction() ? self::registry() : [];
    $accepted = array_filter($specs, self::supported(...));
    $dialogs = array_filter(array_map(static fn ($spec) => Record::string($spec, 'dialogId'), $accepted));
    return ['entry' => $entry, 'templates' => array_keys(array_diff_key($accepted, $dialogs)), 'dialogs' => $dialogs];
  }

  private static function supported(mixed $spec): bool {
    if (!CompiledSources::scriptsMatch($spec)) {
      return FALSE;
    }
    foreach (Record::array($spec, 'dependencies') as $dependency) {
      if (!CompiledSources::scriptsMatch($dependency)) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
