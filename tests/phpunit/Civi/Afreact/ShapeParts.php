<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Typed access to the nested arrays of a shape.
 */
final class ShapeParts {

  /**
   * @return array<string, mixed>
   */
  public static function map(mixed $value): array {
    if (!is_array($value)) {
      throw new \UnexpectedValueException('A shape part is no array.');
    }
    return array_combine(array_map('strval', array_keys($value)), array_values($value));
  }

  /**
   * @return list<string>
   */
  public static function strings(mixed $value): array {
    return array_values(array_filter(is_array($value) ? $value : [], 'is_string'));
  }

  /**
   * @param array<string> $values
   * @return list<string>
   */
  public static function sorted(array $values): array {
    $values = array_values(array_unique($values));
    sort($values);
    return $values;
  }

}
