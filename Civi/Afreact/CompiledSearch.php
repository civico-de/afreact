<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Gives native search controls a scope only inside a verified search fieldset. */
final class CompiledSearch {

  /**
   * @param array<string, mixed> $tags
   * @param array<mixed> $node
   * @param array<mixed> $children
   */
  public static function fieldset(array $tags, array $node, array $children): bool {
    if (array_key_exists('api-entities', $node) && !self::entities($node['api-entities'])) {
      return FALSE;
    }
    unset($node['af-fieldset'], $node['api-entities']);
    $scope = new CompiledLayout($tags, [
      'af-field' => CompiledFilter::supported(...),
      'crm-search-display-table' => CompiledTable::supported(...),
    ]);
    return CompiledData::attributes($node) && $scope->supported($children);
  }

  private static function entities(mixed $value): bool {
    return (
      is_string($value)
      && preg_match("/^\\[\\s*'[A-Za-z][A-Za-z0-9_]*'(?:\\s*,\\s*'[A-Za-z][A-Za-z0-9_]*')*\\s*\\]$/D", $value) === 1
    );
  }

}
