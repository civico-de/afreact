<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Compare compiled template inputs with the scripts in their installed Angular module. */
final class CompiledSources {

  /** @param mixed $spec */
  public static function scriptsMatch(mixed $spec): bool {
    $module = Record::string($spec, 'module');
    $extension = Record::string($spec, 'extension');
    $scripts = Record::array($spec, 'scripts');
    if ($module === NULL || $extension === NULL || !$scripts) {
      return FALSE;
    }
    $angular = Afforms::angular();
    $modules = $angular->getModules();
    if (Record::string($modules[$module] ?? NULL, 'ext') !== $extension) {
      return FALSE;
    }
    $loaded = $angular->getResources([$module], 'js', 'path');
    $base = \Civi::resources()->getPath($extension);
    if (!is_string($base) || !self::scriptListMatches($loaded, $base, Record::text($spec, 'scriptListHash'))) {
      return FALSE;
    }
    foreach ($scripts as $file => $hash) {
      $path = CompiledFiles::path($extension, (string) $file);
      if ($path === NULL || !in_array($path, $loaded, TRUE) || hash_file('sha256', $path) !== $hash) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /** @param array<mixed> $paths Ordered effective JavaScript paths returned by Angular. */
  public static function scriptListMatches(array $paths, string $base, string $hash): bool {
    $relative = [];
    $prefix = rtrim($base, '/') . '/';
    foreach ($paths as $path) {
      if (!is_string($path) || !str_starts_with($path, $prefix)) {
        return FALSE;
      }
      $relative[] = substr($path, strlen($prefix));
    }
    return hash('sha256', implode("\n", $relative)) === $hash;
  }

}
