<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Read-only named SearchKit tables with static field columns. */
final class CompiledTable {

  /** @param array<mixed> $node */
  public static function supported(array $node): bool {
    $search = Record::text($node, 'search-name');
    $display = Record::text($node, 'display-name');
    $fields = [
      'search-name' => CompiledData::identifier(...),
      'display-name' => CompiledData::identifier(...),
      'api-entity' => CompiledData::identifier(...),
      'search' => static fn ($v) => $v === "'{$search}'",
      'display' => static fn ($v) => $v === "'{$display}'",
      'display-label' => CompiledData::text(...),
      'settings' => self::settings(...),
    ];
    return (
      CompiledData::record($node, $fields, array_keys($fields))
      && SearchTemplates::table(Record::array($node, 'settings'))
    );
  }

  private static function settings(mixed $value): bool {
    return CompiledData::record(
      $value,
      [
        'columns' => static fn ($v) => $v !== [] && CompiledData::items($v, self::column(...)),
        'classes' => static fn ($v) => CompiledData::items($v, CompiledData::text(...)),
        'limit' => 'is_int',
        'actions' => static fn ($v) => $v === FALSE,
        'sort' => static fn ($v) => CompiledData::items($v, self::sort(...)),
        'pager' => static fn ($v) => $v === FALSE
        || CompiledData::record($v, [
          'show_count' => 'is_bool',
          'expose_limit' => 'is_bool',
        ]),
        'description' => CompiledData::text(...),
        'noResultsText' => CompiledData::text(...),
        'headerCount' => 'is_bool',
        'hierarchical' => 'is_bool',
        'collapsible' => static fn ($v) => in_array($v, ['open', 'closed'], TRUE),
      ],
      ['columns'],
    );
  }

  private static function column(mixed $value): bool {
    return CompiledData::record(
      $value,
      [
        'type' => static fn ($v) => $v === 'field',
        'key' => CompiledData::identifier(...),
        'label' => CompiledData::text(...),
        'title' => CompiledData::text(...),
        'sortable' => 'is_bool',
      ],
      ['type', 'key'],
    );
  }

  private static function sort(mixed $value): bool {
    return (
      is_array($value)
      && array_keys($value) === [0, 1]
      && CompiledData::identifier($value[0])
      && in_array($value[1], ['ASC', 'DESC'], TRUE)
    );
  }

}
