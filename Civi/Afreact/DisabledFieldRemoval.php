<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Takes a field afreact-disabled disables out of a submitted record, for DisabledRowConditions.
 */
final class DisabledFieldRemoval {

  /**
   * The record without the field in the rows where it shows and its afreact-disabled holds.
   *
   * @param array<mixed> $record
   * @return array<mixed>
   */
  public static function from(
    RowConditionField $field,
    RowConditionList $disabled,
    array $record,
    int $index,
    SubmittedValues $submitted,
  ): array {
    $join = $field->at->join;
    if ($join === NULL) {
      if (!array_key_exists('fields', $record)) {
        return $record;
      }
      $fields = Record::array($record, 'fields');
      $row = new SubmittedRow($field->at->entity, $index);
      // deviation:row-conditions
      if ($field->shows($submitted, $row) && $disabled->holds($submitted, $row)) {
        unset($fields[$field->value->name]);
        return ['fields' => $fields] + $record;
      }
      return $record;
    }
    $joins = Record::array($record, 'joins');
    if (!array_key_exists($join, $joins)) {
      return $record;
    }
    $rows = Record::array($joins, $join);
    $changed = FALSE;
    foreach ($rows as $joinIndex => $joinValues) {
      $row = new SubmittedRow($field->at->entity, $index, $join, $joinIndex);
      $other = $field->at->joinIndex !== NULL && $field->at->joinIndex !== $joinIndex;
      if ($other || !is_array($joinValues) || !$field->shows($submitted, $row) || !$disabled->holds($submitted, $row)) {
        continue;
      }
      unset($joinValues[$field->value->name]);
      $rows[$joinIndex] = $joinValues;
      $changed = TRUE;
    }
    return $changed ? ['joins' => [$join => $rows] + $joins] + $record : $record;
  }

}
