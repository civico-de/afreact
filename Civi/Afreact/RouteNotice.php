<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Route-dependent display text, in raw markup or in core's compiled layout. */
final class RouteNotice {

  private const PARAM = 'routeParams\.[A-Za-z_$][A-Za-z0-9_$]*';

  /** Route truth, negation, or comparison with an unescaped string literal as in expressions.ts. */
  private static function condition(string $value): bool {
    $param = self::PARAM;
    $literal = <<<'REGEX'
      (?:"[^"\\\x00-\x1f]*"|'[^'\\\x00-\x1f]*')
      REGEX;
    $operator = '\s*[!=]==?\s*';
    return (
      preg_match("~^\s*(?:!?\s*{$param}|{$param}{$operator}{$literal}|{$literal}{$operator}{$param})\s*$~D", $value)
      === 1
    );
  }

  private static function text(string $value): bool {
    return preg_match('~\{\{(?!\s*' . self::PARAM . '\s*\}\})~', $value) === 0;
  }

  private static function attribute(mixed $value, string|int $name): bool {
    if (!is_string($value)) {
      return FALSE;
    }
    return $name === 'ng-if'
      ? self::condition($value)
      : preg_match('/^(?:class|id|title|role|lang|dir|aria-[\w-]+)$/D', (string) $name) === 1 && self::text($value);
  }

  /** @param array<mixed>|\DOMElement $node */
  public static function supported(array|\DOMElement $node): bool {
    return self::layout($node instanceof \DOMElement ? self::fromDom($node) : $node);
  }

  private static function layout(mixed $node): bool {
    if (!is_array($node)) {
      return FALSE;
    }
    if (!isset($node['#tag'])) {
      return isset($node['#comment']) || self::text(Record::text($node, '#text', '{{'));
    }
    $tag = Record::text($node, '#tag');
    $children = $node['#children'] ?? [];
    unset($node['#tag'], $node['#children']);
    return (
      LayoutTags::plain($tag)
      && array_filter($node, self::attribute(...), ARRAY_FILTER_USE_BOTH) === $node
      && is_array($children)
      && array_filter($children, self::layout(...)) === $children
    );
  }

  /** @return array<mixed> */
  private static function fromDom(\DOMNode $element): array {
    if (!$element instanceof \DOMElement) {
      return ['#text' => $element instanceof \DOMText ? $element->data : ''];
    }
    $node = ['#tag' => $element->tagName, '#children' => array_map(self::fromDom(...), [...$element->childNodes])];
    foreach ($element->attributes as $attribute) {
      $node[$attribute->name] = $attribute->value;
    }
    return $node;
  }

}
