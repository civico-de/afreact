<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Generic\BasicGetAction;

/**
 * AbstractProcessor::checkAfformConditional() of 6.22, with tokens read from the submitted values.
 */
final class TokenExpression {

  /**
   * @param array<mixed> $expression
   * @param array<mixed> $values
   *   The submitted values as core saves them.
   */
  public static function holds(array $expression, array $values): bool {
    // A bare list of clauses is an AND.
    if (array_filter($expression, 'is_array') === $expression) {
      return self::holding($expression, $values) === count($expression);
    }
    $operands = is_array($expression[1] ?? NULL) ? $expression[1] : [];
    return match ($expression[0] ?? NULL) {
      'AND' => self::holding($operands, $values) === count($operands),
      'OR' => self::holding($operands, $values) > 0,
      'NOT' => self::holding($operands, $values) === 0,
      default => self::clause($expression, $values),
    };
  }

  /**
   * How many of the operands hold.
   *
   * @param array<mixed> $operands
   * @param array<mixed> $values
   */
  private static function holding(array $operands, array $values): int {
    return count(array_filter(
      $operands,
      static fn (mixed $operand): bool => is_array($operand) && self::holds($operand, $values),
    ));
  }

  /**
   * @param array<mixed> $clause
   * @param array<mixed> $values
   */
  private static function clause(array $clause, array $values): bool {
    $reference = is_string($clause[0] ?? NULL) ? $clause[0] : '';
    $operator = is_string($clause[1] ?? NULL) ? $clause[1] : '=';
    return BasicGetAction::compareValues(
      TokenValue::of($reference, $values),
      $operator === '==' ? '=' : $operator,
      $clause[2] ?? '',
    );
  }

}
