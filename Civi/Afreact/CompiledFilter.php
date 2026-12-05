<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Static text and option filters using the standard Afform field templates. */
final class CompiledFilter {

  /** @param array<mixed> $node */
  public static function supported(array $node): bool {
    $defn = Record::array($node, 'defn');
    $type = Record::text($defn, 'input_type');
    return (
      CompiledData::record(
        $node,
        [
          'name' => CompiledData::identifier(...),
          'class' => CompiledData::text(...),
          'defn' => self::definition(...),
        ],
        ['name', 'defn'],
      )
      && ($defn['template'] ?? NULL) === "~/af/fields/{$type}.html"
      && SearchTemplates::field($type)
    );
  }

  private static function definition(mixed $value): bool {
    $optional = static fn (mixed $v): bool => $v === NULL || CompiledData::text($v);
    return CompiledData::record(
      $value,
      [
        'name' => CompiledData::identifier(...),
        'data_type' => CompiledData::identifier(...),
        'label' => CompiledData::text(...),
        'input_type' => static fn ($v) => in_array($v, ['Text', 'Select'], TRUE),
        'template' => CompiledData::text(...),
        'required' => 'is_bool',
        'search_operator' => $optional,
        'serialize' => $optional,
        'fk_entity' => $optional,
        'dfk_entities' => 'is_null',
        'help_pre' => $optional,
        'help_post' => $optional,
        'search_range' => static fn ($v) => $v === FALSE,
        'options' => self::options(...),
        'input_attrs' => static fn ($attrs) => CompiledData::record($attrs, [
          'size' => static fn ($v) => is_int($v) || CompiledData::text($v),
          'label' => CompiledData::text(...),
          'placeholder' => CompiledData::text(...),
          'multiple' => 'is_bool',
        ]),
      ],
      ['name', 'data_type', 'input_type', 'template'],
    );
  }

  private static function options(mixed $options): bool {
    return $options === FALSE
    || CompiledData::items($options, static fn ($row) => CompiledData::record(
      $row,
      [
        'id' => static fn ($v) => is_int($v) || CompiledData::text($v),
        'name' => CompiledData::text(...),
        'label' => CompiledData::text(...),
        'icon' => static fn ($v) => $v === NULL || CompiledData::text($v),
      ],
      ['id', 'label'],
    ));
  }

}
