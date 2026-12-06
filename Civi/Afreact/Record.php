<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Typed reads from the untyped arrays hooks and APIv4 hand over.
 */
final class Record {

  /** @return array<mixed> */
  public static function readJsonFile(string $file): array {
    $json = is_readable($file) ? file_get_contents($file) : FALSE;
    $value = is_string($json) ? json_decode($json, TRUE) : NULL;
    return is_array($value) ? $value : [];
  }

  public static function string(mixed $record, string $key): ?string {
    $value = is_array($record) ? $record[$key] ?? NULL : NULL;
    return is_string($value) ? $value : NULL;
  }

  /** A string field with the supplied default for absent or malformed values. */
  public static function text(mixed $record, string $key, string $default = ''): string {
    return self::string($record, $key) ?? $default;
  }

  /**
   * @return array<mixed>
   */
  public static function array(mixed $record, string $key): array {
    $value = is_array($record) ? $record[$key] ?? NULL : NULL;
    return is_array($value) ? $value : [];
  }

}
