<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Writes a ShapeDocument as TypeScript, sorted so that a change in core shows as a small diff.
 */
final class TypeScriptShape {

  private const SCALARS = ['boolean', 'number', 'string', 'null'];

  /**
   * @param array{roots: array<string, array<string, mixed>>, unions: array<string, list<string>>} $document
   */
  public static function file(string $header, array $document): string {
    $out = [$header, ''];
    foreach ($document['unions'] as $type => $values) {
      $out[] = "export type {$type} =\n  | " . implode("\n  | ", array_map(self::literal(...), $values)) . ";\n";
    }
    foreach ($document['roots'] as $type => $root) {
      $out[] = "export type {$type} = " . self::type($root, '') . ";\n";
    }
    return implode("\n", $out);
  }

  /**
   * @param array<string, mixed> $shape
   */
  private static function type(array $shape, string $indent): string {
    $parts = array_map(self::literal(...), ShapeParts::strings($shape['literal'] ?? []));
    sort($parts);
    $parts = [...$parts, ...array_values(array_intersect(self::SCALARS, ShapeParts::strings($shape['scalar'] ?? [])))];
    if (isset($shape['list'])) {
      $item = self::type(ShapeParts::map($shape['list']), $indent);
      $parts[] = str_contains($item, ' | ') ? "({$item})[]" : "{$item}[]";
    }
    if (isset($shape['map'])) {
      $parts[] = 'Record<string, ' . self::type(ShapeParts::map($shape['map']), $indent) . '>';
    }
    if (isset($shape['object'])) {
      $parts[] = self::object(ShapeParts::map($shape['object']), $indent);
    }
    return $parts === [] ? 'never' : implode(' | ', $parts);
  }

  /**
   * @param array<string, mixed> $keys
   */
  private static function object(array $keys, string $indent): string {
    $lines = ['{'];
    foreach ($keys as $key => $entry) {
      $entry = ShapeParts::map($entry);
      $key = (string) $key;
      $name = preg_match('/^[A-Za-z_$][\w$]*$/', $key) === 1 ? $key : self::literal($key);
      $optional = ($entry['optional'] ?? FALSE) === TRUE ? '?' : '';
      $lines[] =
        "{$indent}  {$name}{$optional}: " . self::type(ShapeParts::map($entry['shape'] ?? []), "{$indent}  ") . ';';
    }
    $lines[] = "{$indent}}";
    return implode("\n", $lines);
  }

  private static function literal(string $value): string {
    return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
  }

}
