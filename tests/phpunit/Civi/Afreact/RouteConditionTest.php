<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use PHPUnit\Framework\TestCase;

final class RouteConditionTest extends TestCase {

  public function testChoosingTheRendererForRouteDependentText(): void {
    foreach ([
      ['routeParams.event', TRUE],
      [' ! routeParams.name ', TRUE],
      ['routeParams.mode == "short"', TRUE],
      ["'full' !== routeParams.mode", TRUE],
      ['routeParams.event || showAll()', FALSE],
      ['::routeParams.event', FALSE],
      ['routeParams.mode === variable', FALSE],
      ['routeParams.event.name', FALSE],
    ] as [$test, $expected]) {
      $this->check(
        $test,
        '<strong>{{ routeParams.event }}</strong><span ng-if="routeParams.name">{{ routeParams.name }}</span>',
        [
          ['#tag' => 'strong', '#children' => [['#text' => '{{ routeParams.event }}']]],
          ['#tag' => 'span', 'ng-if' => 'routeParams.name', '#children' => [['#text' => '{{ routeParams.name }}']]],
        ],
        $expected,
      );
    }
  }

  public function testUnsupportedContentsKeepTheWholeFormOnAngular(): void {
    foreach ([
      ['<af-field name="email"></af-field>', ['#tag' => 'af-field', 'name' => 'email']],
      ['<div af-fieldset=""></div>', ['#tag' => 'div', 'af-fieldset' => '']],
      ['<p>{{unknown()}}</p>', ['#tag' => 'p', '#children' => [['#text' => '{{unknown()}}']]]],
      ['<p ng-click="unknown()">Text</p>', ['#tag' => 'p', 'ng-click' => 'unknown()']],
      ['<span data-ng-init="setup()"></span>', ['#tag' => 'span', 'data-ng-init' => 'setup()']],
      ['<p title="{{::routeParams.name}}"></p>', ['#tag' => 'p', 'title' => '{{::routeParams.name}}']],
    ] as [$html, $node]) {
      $this->check('routeParams.event', $html, [$node], FALSE);
    }
  }

  /** @param array<mixed> $children */
  private function check(string $test, string $innerHtml, array $children, bool $expected): void {
    $html = '<div ng-if="' . htmlspecialchars($test, ENT_QUOTES) . '">' . $innerHtml . '</div>';
    $this->assertSame($expected, (new MarkupSupport())->html($html), $html);
    $this->assertSame(
      $expected,
      LayoutSupport::supported([
        ['#tag' => 'div', 'ng-if' => $test, '#children' => $children],
      ]),
      $html,
    );
  }

}
