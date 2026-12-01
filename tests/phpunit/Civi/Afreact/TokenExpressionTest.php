<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use PHPUnit\Framework\TestCase;

/**
 * TokenExpression decides as AbstractProcessor::checkAfformConditional() of 6.22.
 */
class TokenExpressionTest extends TestCase {

  private const VALUES = [
    'Individual1' => [
      [
        'fields' => ['first_name' => 'Ada', 'age' => 36, 'Extra.Volunteer' => 'yes'],
        'joins' => ['Email' => [['email' => 'ada@example.org']]],
      ],
    ],
  ];

  private const ADA = ['[Individual1.0.first_name]', '=', 'Ada'];

  private const GRACE = ['[Individual1.0.first_name]', '=', 'Grace'];

  public function testABareListIsAnAndAndGroupsCombine(): void {
    $this->assertTrue(TokenExpression::holds([self::ADA, ['[Individual1.0.age]', '>', 30]], self::VALUES));
    $this->assertFalse(TokenExpression::holds([self::ADA, self::GRACE], self::VALUES));
    $this->assertTrue(TokenExpression::holds(['OR', [self::GRACE, self::ADA]], self::VALUES));
    $this->assertFalse(TokenExpression::holds(['AND', [self::GRACE, self::ADA]], self::VALUES));
    $this->assertTrue(TokenExpression::holds(['NOT', [self::GRACE]], self::VALUES));
    $this->assertFalse(TokenExpression::holds(['NOT', [self::ADA]], self::VALUES));
    $this->assertTrue(TokenExpression::holds(self::ADA, self::VALUES));
  }

  public function testTokensReadJoinsAndCustomFieldsAndAMissingValueIsEmptyText(): void {
    $this->assertTrue(TokenExpression::holds(['[Individual1.0.Email.0.email]', 'CONTAINS', '@example'], self::VALUES));
    $this->assertTrue(TokenExpression::holds(['[Individual1.0.Extra.Volunteer]', '=', 'yes'], self::VALUES));
    $this->assertTrue(TokenExpression::holds(['[Individual1.0.middle_name]', '=', ''], self::VALUES));
    $this->assertTrue(TokenExpression::holds(['[Individual2.0.first_name]', 'IS EMPTY'], self::VALUES));
    $this->assertTrue(TokenExpression::holds(['[Individual1.0.age]', '==', 36], self::VALUES));
  }

}
