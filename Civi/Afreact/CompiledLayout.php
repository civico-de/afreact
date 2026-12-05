<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** The native containers tested around a compiled component, after site changes and block expansion. */
final class CompiledLayout {

  private const CONTAINERS = 'div section main article aside header footer p span strong em h1 h2 h3 h4 h5 h6 ul ol li br';

  /**
   * @param array<string, mixed> $tags
   * @param array<string, callable(array<mixed>): bool> $controls
   */
  public function __construct(
    private readonly array $tags,
    private readonly array $controls = [],
  ) {}

  public static function emptyHost(\DOMElement $element): bool {
    return !$element->hasAttributes() && !$element->hasChildNodes();
  }

  /** @param array<mixed> $nodes */
  public function supported(array $nodes): bool {
    return array_filter($nodes, fn (mixed $node): bool => is_array($node) && $this->node($node)) === $nodes;
  }

  /** @param array<mixed> $node */
  private function node(array $node): bool {
    $tag = Record::text($node, '#tag');
    $block = LayoutSupport::expandedBlock($tag, $node);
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
    if (isset($this->controls[$tag])) {
      return $children === [] && $this->controls[$tag]($node);
    }
    if ($tag === 'div' && Record::string($node, 'af-fieldset') === '') {
      return $this->controls === [] && CompiledSearch::fieldset($this->tags, $node, $children);
    }
    $container = in_array($tag, explode(' ', self::CONTAINERS), TRUE) || $block;
    return $container && CompiledData::attributes($node) && $this->supported($children);
  }

}
