<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Validates the literal data CiviCRM injects into a native SearchKit control. */
final class CompiledData {

  /** @param array<mixed> $attributes */
  public static function attributes(array $attributes): bool {
    $allowed = array_fill_keys(
      explode(' ', 'id class role title aria-label aria-labelledby aria-describedby'),
      self::text(...),
    );
    return self::record($attributes, $allowed);
  }

  /**
   * @param array<string, callable(mixed): bool> $fields
   * @param list<string> $required
   */
  public static function record(mixed $value, array $fields, array $required = []): bool {
    if (!is_array($value) || array_diff($required, array_keys($value)) !== []) {
      return FALSE;
    }
    foreach ($value as $key => $item) {
      if (!isset($fields[$key]) || !$fields[$key]($item)) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /** @param callable(mixed): bool $check */
  public static function items(mixed $value, callable $check): bool {
    return is_array($value) && array_is_list($value) && array_filter($value, $check) === $value;
  }

  public static function text(mixed $value): bool {
    return is_string($value) && !str_contains($value, '{{');
  }

  public static function identifier(mixed $value): bool {
    return is_string($value) && preg_match('/^[A-Za-z_][A-Za-z0-9_.:]*$/D', $value) === 1;
  }

}
