<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use CRM_Afreact_ExtensionUtil as E;

/**
 * Modulepreload links for an entry bundle's static chunk graph.
 */
final class Preloads {

  /**
   * The preload markup for an entry bundle, built once per request.
   */
  public static function markup(string $entry): string {
    $key = self::class . ':' . $entry;
    $preloads = \Civi::$statics[$key] ?? NULL;
    if (!is_string($preloads)) {
      $preloads = self::links($entry);
      \Civi::$statics[$key] = $preloads;
    }
    return $preloads;
  }

  /**
   * Preload links for the chunks the bundle imports statically (including transitive dependencies),
   * cached across requests so the browser fetches the entire static chunk graph in one parallel
   * burst from `<head>` without a 2nd-hop waterfall.
   */
  private static function links(string $entryFile): string {
    $path = E::path($entryFile);
    $mtime = is_file($path) ? filemtime($path) : FALSE;
    if ($mtime === FALSE) {
      throw new \CRM_Core_Exception("{$entryFile} is missing; run bun run build.");
    }
    return Afforms::cached("preloads_{$entryFile}_{$mtime}", static function () use ($entryFile): string {
      $queue = [$entryFile];
      $visited = [$entryFile => TRUE];
      $chunks = [];
      while ($queue !== []) {
        $file = array_shift($queue);
        $source = file_get_contents(E::path($file));
        if ($source === FALSE) {
          if ($file === $entryFile) {
            throw new \CRM_Core_Exception("{$entryFile} is missing; run bun run build.");
          }
          continue;
        }
        $dir = dirname($file);
        preg_match_all('~\bfrom\s*"\./([^"]+\.js)"~', $source, $imports);
        foreach ($imports[1] as $relative) {
          $target = $dir === '.' ? $relative : "{$dir}/{$relative}";
          if (isset($visited[$target])) {
            continue;
          }
          $visited[$target] = TRUE;
          $chunks[] = $target;
          $queue[] = $target;
        }
      }
      $links = '';
      foreach ($chunks as $chunk) {
        $links .= '<link rel="modulepreload" href="' . htmlspecialchars(E::url($chunk)) . '">' . "\n";
      }
      return $links;
    });
  }

}
