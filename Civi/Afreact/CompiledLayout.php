<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** The native containers tested around a compiled component, after site changes and block expansion. */
final class CompiledLayout {

  private const CONTAINERS = 'div section main article aside header footer p span strong em h1 h2 h3 h4 h5 h6 ul ol li br';

  private const ATTRIBUTES = 'id class role title aria-label aria-labelledby aria-describedby';

  /** @param array<string, mixed> $tags */
  public function __construct(
    private readonly array $tags,
  ) {}

  public static function emptyHost(\DOMElement $element): bool {
    return !$element->hasAttributes() && !$element->hasChildNodes();
  }

  /** @param array<mixed> $nodes */
  public function supported(array $nodes): bool {
    foreach ($nodes as $node) {
      if (!is_array($node) || !$this->node($node)) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /** @param array<mixed> $node */
  private function node(array $node): bool {
    $tag = Record::text($node, '#tag');
    $children = Record::array($node, '#children');
    unset($node['#tag'], $node['#children']);
    if ($tag === '') {
      return !str_contains(Record::text($node, '#text', '{{'), '{{');
    }
    if (isset($this->tags[$tag])) {
      return $node === [] && $children === [];
    }
    if (CompiledAdminMenu::isMenu($tag, $node)) {
      return CompiledAdminMenu::supported(['#tag' => $tag, '#children' => $children] + $node);
    }
    if ($tag === 'div' && Record::string($node, 'af-fieldset') === '') {
      unset($node['af-fieldset']);
    }
    $container = in_array($tag, explode(' ', self::CONTAINERS), TRUE) || str_starts_with($tag, 'afblock-');
    return $container && self::attributes($node) && $this->supported($children);
  }

  /** @param array<mixed> $attributes */
  private static function attributes(array $attributes): bool {
    return (
      array_diff(array_keys($attributes), explode(' ', self::ATTRIBUTES)) === []
      && array_filter($attributes, 'is_string') === $attributes
      && !str_contains(implode('', $attributes), '{{')
    );
  }

}
