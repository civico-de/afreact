<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Afform\FormDataModel;
use Civi\Api4\Action\Afform\Submit;

/**
 * Core's af-if, af-required and af-disabled expressions, read and checked as the running core does.
 *
 * Before 6.22 FormDataModel keeps each as a list of JSON clause lists, which the static
 * Submit::checkAfformConditional() checks. From 6.22 parseExpression() turns one into a single
 * expression of tokens and literals with AND, OR and NOT, which TokenExpression checks.
 */
final class CoreExpression {

  /**
   * Whether the running core writes expressions as tokens and literals (6.22 and later).
   */
  public static function tokens(): bool {
    return method_exists(FormDataModel::class, 'parseExpression');
  }

  /**
   * An element's af-if attribute as FormDataModel::parseFields() decodes it; NULL without one or
   * for one that fails.
   *
   * @return array<mixed>|null
   */
  public static function parse(?string $attribute): ?array {
    if (!$attribute) {
      return NULL;
    }
    $parsed = self::tokens()
      // @phpstan-ignore staticMethod.notFound (added in 6.22)
      ? FormDataModel::parseExpression($attribute)
      : json_decode(html_entity_decode(substr($attribute, 1, -1)));
    return is_array($parsed) ? $parsed : NULL;
  }

  /**
   * A field's af-required or af-disabled as FormDataModel holds it, as a list of expressions.
   *
   * @param array<mixed> $attributes
   * @return list<array<mixed>>
   */
  public static function lists(array $attributes, string $name): array {
    $held = Record::array($attributes, $name);
    if (self::tokens()) {
      return $held === [] ? [] : [$held];
    }
    return array_values(array_filter($held, 'is_array'));
  }

  /**
   * @param array<mixed> $expression
   *   One expression as parse() or lists() return it.
   * @param array<mixed> $values
   *   The submitted values as core saves them.
   */
  public static function holds(array $expression, array $values): bool {
    return self::tokens()
      ? TokenExpression::holds($expression, $values)
      : Submit::checkAfformConditional($expression, $values);
  }

}
