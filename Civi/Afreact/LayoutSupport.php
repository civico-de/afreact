<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a compiled layout runs without Angular, node by node, as MarkupSupport checks raw markup.
 */
final class LayoutSupport {

  /** @param array<mixed> $node */
  public static function expandedBlock(string $tag, array $node): bool {
    return str_starts_with($tag, 'afblock-') && is_array($node['#children'] ?? NULL);
  }

  /**
   * @param array<mixed> $nodes
   */
  public static function supported(array $nodes): bool {
    foreach ($nodes as $node) {
      if (is_array($node) && !self::nodeSupported($node)) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /**
   * @param array<mixed> $node
   */
  private static function nodeSupported(array $node): bool {
    $tag = Record::string($node, '#tag') ?? '';
    return (
      ($tag === '' || LayoutTags::supported($tag) || self::expandedBlock($tag, $node))
      && SmartChartHost::compiled($tag, $node)
      && self::displaySupported($tag, $node)
      && self::attributesSupported($tag, $node)
      && self::supported(Record::array($node, '#children'))
    );
  }

  /**
   * @param array<mixed> $node
   */
  private static function displaySupported(string $tag, array $node): bool {
    return (
      !isset(DisplaySupport::TAGS[$tag])
      || !DisplaySupport::hasUnsupportedInclude(
        Record::array($node, 'settings'),
        substr($tag, strlen('crm-search-display-')),
      )
    );
  }

  /**
   * @param array<mixed> $node
   */
  private static function attributesSupported(string $tag, array $node): bool {
    foreach ($node as $attribute => $value) {
      if (!LayoutAttributes::supported($tag, $attribute, $value, $node)) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
