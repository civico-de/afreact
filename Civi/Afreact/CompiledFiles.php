<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Compares the provider's recorded inputs and output with installed files and effective script order. */
final class CompiledFiles {

  /** @param array<mixed> $digests */
  public function __construct(
    private readonly string $ext,
    private readonly array $digests,
  ) {}

  public static function path(string $ext, string $relative): ?string {
    if (
      preg_match('#^(?:[\w.-]+/)*[\w.-]+$#D', $relative) !== 1
      || array_intersect(['.', '..'], explode('/', $relative)) !== []
    ) {
      return NULL;
    }
    $path = \Civi::resources()->getPath($ext, $relative);
    return is_string($path) && is_readable($path) ? $path : NULL;
  }

  /**
   * @param array<mixed> $scripts
   * @param array<mixed> $effectiveScripts
   */
  public function match(string $entry, array $scripts, array $effectiveScripts): bool {
    if (!isset($this->digests[$entry]) || !$scripts) {
      return FALSE;
    }
    $paths = [];
    foreach ($this->digests as $file => $digest) {
      $path = self::path($this->ext, (string) $file);
      if ($path === NULL || hash_file('sha256', $path) !== $digest) {
        return FALSE;
      }
      $paths[$file] = $path;
    }
    $expected = array_map(static fn (mixed $file): ?string => is_string($file)
      ? $paths[$file] ?? NULL
      : NULL, $scripts);
    return $expected === $effectiveScripts;
  }

}
