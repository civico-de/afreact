<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Compare the registered core controllers with the inputs used to compile a dialog. */
final class DialogSources {

  /** @return array<mixed> */
  public static function registry(string $file): array {
    $json = is_readable($file) ? file_get_contents($file) : FALSE;
    $value = is_string($json) ? json_decode($json, TRUE) : NULL;
    return is_array($value) ? $value : [];
  }

  /** @param mixed $spec */
  public static function template(mixed $spec): ?string {
    $module = Record::string($spec, 'module');
    $extension = Record::string($spec, 'extension');
    $scripts = Record::array($spec, 'scripts');
    if ($module === NULL || $extension === NULL || !$scripts) {
      return NULL;
    }
    $angular = Afforms::angular();
    $modules = $angular->getModules();
    if (Record::string($modules[$module] ?? NULL, 'ext') !== $extension) {
      return NULL;
    }
    $loaded = $angular->getResources([$module], 'js', 'path');
    foreach ($scripts as $file => $hash) {
      $path = CompiledFiles::path($extension, (string) $file);
      if ($path === NULL || !in_array($path, $loaded, TRUE) || hash_file('sha256', $path) !== $hash) {
        return NULL;
      }
    }
    return Record::string($spec, 'template');
  }

}
