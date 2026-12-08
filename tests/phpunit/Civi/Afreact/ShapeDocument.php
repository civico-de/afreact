<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * CoreShape's result without sample counts, so that ShapeUnion can unite the shapes of several
 * core versions: a key that some samples lack is optional.
 *
 * @phpstan-type Shape array{literal?: list<string>, scalar?: list<string>, list?: array<string, mixed>, map?: array<string, mixed>, object?: array<string, array{optional: bool, shape: array<string, mixed>}>}
 * @phpstan-type Document array{roots: array<string, array<string, mixed>>, unions: array<string, list<string>>}
 */
final class ShapeDocument {

  /**
   * @return Document
   */
  public static function fromShape(CoreShape $shape): array {
    $roots = array_map(self::normalize(...), $shape->roots());
    ksort($roots, SORT_STRING);
    $unions = array_map(ShapeParts::sorted(...), $shape->unions());
    ksort($unions, SORT_STRING);
    return ['roots' => $roots, 'unions' => $unions];
  }

  /**
   * @param array<string, mixed> $shape
   * @return array<string, mixed>
   */
  private static function normalize(array $shape): array {
    $out = [];
    foreach (array_intersect_key($shape, ['literal' => TRUE, 'scalar' => TRUE]) as $kind => $values) {
      $out[$kind] = ShapeParts::sorted(array_map('strval', array_keys(ShapeParts::map($values))));
    }
    foreach (array_intersect_key($shape, ['list' => TRUE, 'map' => TRUE]) as $kind => $item) {
      $out[$kind] = self::normalize(ShapeParts::map($item));
    }
    if (isset($shape['object'])) {
      $object = ShapeParts::map($shape['object']);
      $keys = [];
      foreach (ShapeParts::map($object['keys'] ?? []) as $key => $entry) {
        $entry = ShapeParts::map($entry);
        $keys[(string) $key] = [
          'optional' => $entry['count'] < $object['count'],
          'shape' => self::normalize(ShapeParts::map($entry['shape'] ?? [])),
        ];
      }
      ksort($keys, SORT_STRING);
      $out['object'] = $keys;
    }
    ksort($out, SORT_STRING);
    return $out;
  }

}
