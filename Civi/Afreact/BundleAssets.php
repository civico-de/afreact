<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Collects classic bundle assets in dependency order for displays which load on demand.
 */
final class BundleAssets {

  /**
   * Per snippet type: the list its URLs join and the key that holds them.
   */
  private const URL_KEYS = [
    'scriptUrl' => ['scripts', 'scriptUrl'],
    'scriptFile' => ['scripts', 'scriptFileUrls'],
    'styleUrl' => ['styles', 'styleUrl'],
    'styleFile' => ['styles', 'styleFileUrls'],
  ];

  /**
   * @param list<string> $styles
   * @return array{scripts: list<string>, styles: list<string>}
   */
  public static function of(string $name, array $styles = []): array {
    $bundle = \Civi::service('bundle.' . $name);
    if (!$bundle instanceof \CRM_Core_Resources_Bundle) {
      throw new \CRM_Core_Exception("The bundle.{$name} service is no resource bundle.");
    }
    $snippets = [];
    foreach ($bundle->getAll() as $snippet) {
      $snippets[] = (array) $snippet;
    }
    // The bundle fills type, weight and disabled into every snippet it adds.
    usort($snippets, static fn (array $a, array $b): int => $a['weight'] <=> $b['weight']);
    $assets = [
      'scripts' => [],
      'styles' => $styles,
    ];
    foreach ($snippets as $snippet) {
      $type = is_string($snippet['type']) ? $snippet['type'] : '';
      if ($snippet['disabled']) {
        continue;
      }
      if (!empty($snippet['esm'])) {
        throw new \CRM_Core_Exception("{$name}'s bundle has an ES module the renderer cannot load.");
      }
      if ($type === 'settings') {
        \Civi::resources()->addSetting((array) $snippet['settings']);
        continue;
      }
      [$list, $key] = self::URL_KEYS[$type] ?? throw new \CRM_Core_Exception(
        "{$name}'s bundle has a resource the renderer cannot load: " . json_encode($type),
      );
      array_push($assets[$list], ...array_map(self::url(...), (array) ($snippet[$key] ?? NULL)));
    }
    return $assets;
  }

  private static function url(mixed $url): string {
    if (!is_string($url) || $url === '') {
      throw new \CRM_Core_Exception('The bundle has a resource without a URL.');
    }
    return $url;
  }

}
