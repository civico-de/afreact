<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * The union of two ShapeDocuments: every key, literal and type either has; a key one lacks is
 * optional.
 *
 * @phpstan-import-type Document from ShapeDocument
 */
final class ShapeUnion {

  /**
   * @param Document $a
   * @param Document $b
   * @return Document
   */
  public static function of(array $a, array $b): array {
    return [
      'roots' => self::merged(
        $a['roots'],
        $b['roots'],
        static fn (mixed $x, mixed $y): array => self::unite(ShapeParts::map($x), ShapeParts::map($y)),
      ),
      'unions' => self::merged($a['unions'], $b['unions'], self::strings(...)),
    ];
  }

  /**
   * @param array<string, mixed> $a
   * @param array<string, mixed> $b
   * @return array<string, mixed>
   */
  private static function unite(array $a, array $b): array {
    return self::merged($a, $b, static fn (mixed $x, mixed $y, string $kind): array => match ($kind) {
      'literal', 'scalar' => self::strings($x, $y),
      'object' => self::uniteKeys(ShapeParts::map($x), ShapeParts::map($y)),
      default => self::unite(ShapeParts::map($x), ShapeParts::map($y)),
    });
  }

  /**
   * A key one side lacks is optional.
   *
   * @param array<string, mixed> $a
   * @param array<string, mixed> $b
   * @return array<string, mixed>
   */
  private static function uniteKeys(array $a, array $b): array {
    $keys = self::merged($a, $b, static function (mixed $x, mixed $y): array {
      $left = ShapeParts::map($x);
      $right = ShapeParts::map($y);
      return [
        'optional' => $left['optional'] === TRUE || $right['optional'] === TRUE,
        'shape' => self::unite(ShapeParts::map($left['shape']), ShapeParts::map($right['shape'])),
      ];
    });
    foreach (array_diff_key($a, $b) + array_diff_key($b, $a) as $key => $entry) {
      $keys[$key] = ['optional' => TRUE, 'shape' => ShapeParts::map($entry)['shape']];
    }
    return $keys;
  }

  /**
   * The keys of both, sorted; a key both have takes `$both($a value, $b value, key)`.
   *
   * @template T
   * @param array<string, T> $a
   * @param array<string, T> $b
   * @param callable(T, T, string): T $both
   * @return array<string, T>
   */
  private static function merged(array $a, array $b, callable $both): array {
    $out = $a + $b;
    foreach (array_intersect_key($a, $b) as $key => $value) {
      $out[$key] = $both($value, $b[$key], (string) $key);
    }
    ksort($out, SORT_STRING);
    return $out;
  }

  /**
   * @return list<string>
   */
  private static function strings(mixed $x, mixed $y): array {
    return ShapeParts::sorted([...ShapeParts::strings($x), ...ShapeParts::strings($y)]);
  }

}
