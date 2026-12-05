<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Angular\Manager;

/**
 * An enabled Angular module can name a precompiled, standalone element in afreactFallback.
 * A site override to its template, scripts or dependencies leaves that module with AngularJS.
 */
final class CompiledElements {

  /** @var array<string, array<string, array{element: string, entry: string, ext: string, module: string}>> */
  private static array $available = [];

  /**
   * @return array<string, array{element: string, entry: string, ext: string, module: string}>
   */
  public static function available(): array {
    $cache = self::cacheGeneration();
    if (!isset(self::$available[$cache])) {
      // Angular module discovery may build a route, which asks for the supported forms again.
      self::$available[$cache] = [];
      try {
        self::$available[$cache] = self::discover(Afforms::angular());
      }
      catch (\Throwable $e) {
        unset(self::$available[$cache]);
        throw $e;
      }
    }
    return self::$available[$cache];
  }

  /**
   * @return array<string, array{element: string, entry: string, ext: string, module: string}>
   */
  public static function discover(Manager $angular): array {
    $found = [];
    $modules = $angular->getModules();
    $exports = [];
    foreach ($modules as $module) {
      foreach (Record::array($module, 'exports') as $tag => $kind) {
        if (!is_string($kind) || !str_contains($kind, 'E')) {
          continue;
        }
        $exports[] = (string) $tag;
      }
    }
    $counts = array_count_values($exports);
    foreach ($modules as $name => $module) {
      $spec = CompiledManifest::read($module, $counts);
      if ($spec === NULL || !$spec->matches($angular, (string) $name)) {
        continue;
      }
      $found[$spec->tag] = [
        'module' => (string) $name,
        'element' => $spec->element,
        'entry' => $spec->entry,
        'ext' => $spec->extension,
      ];
    }
    $targets = array_count_values(array_column($found, 'element'));
    return array_filter($found, static fn (array $spec): bool => $targets[$spec['element']] === 1);
  }

  /** FormBuilder clears Angular's cache on save, even when the asset URL cache code is unchanged. */
  public static function cacheGeneration(): string {
    return Afforms::cached('compiled_generation', static fn (): string => bin2hex(random_bytes(8)));
  }

  /** The page imports the compiled entry only when the corresponding element mounts. */
  public static function addAssets(): void {
    $elements = [];
    $angular = Afforms::angular();
    $resources = \Civi::resources();
    foreach (self::available() as $tag => $spec) {
      $elements[$tag] = [
        'element' => $spec['element'],
        'moduleUrl' => $resources->getUrl($spec['ext'], $spec['entry'], TRUE),
      ];
      foreach ($angular->getResources([$spec['module']], 'css', 'relUrl') as $style) {
        $resources->addStyleFile(Afforms::field($style, 'ext'), Afforms::field($style, 'file'));
      }
      $resources->addSetting(['strings::' . $spec['ext'] => $angular->getTranslatedStrings($spec['module'])]);
    }
    if ($elements) {
      $resources->addVars('afreact', ['compiledElements' => $elements]);
    }
  }

}
