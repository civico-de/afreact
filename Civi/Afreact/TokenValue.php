<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * AbstractProcessor::getTokenRawValue() of 6.22, read from the submitted values.
 */
final class TokenValue {

  /**
   * The value of `[Individual1.0.first_name]` or `[Individual1.0.Email.0.email]`; '' when unset.
   *
   * @param array<mixed> $values
   */
  public static function of(string $reference, array $values): mixed {
    $path = trim($reference, '[]');
    if (substr_count($path, '.') < 2) {
      return '';
    }
    [$entity, $index, $field] = explode('.', $path, 3);
    $record = Record::array(Record::array($values, $entity), $index);
    $fields = Record::array($record, 'fields');
    if (isset($fields[$field])) {
      return $fields[$field];
    }
    if (substr_count($field, '.') >= 2) {
      [$join, $joinIndex, $joinField] = explode('.', $field, 3);
      $joined = Record::array(Record::array(Record::array($record, 'joins'), $join), $joinIndex);
      return $joined[$joinField] ?? '';
    }
    return '';
  }

}
