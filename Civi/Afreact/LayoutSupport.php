<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a compiled layout runs without Angular, node by node, as MarkupSupport checks raw markup.
 */
final class LayoutSupport {

  /** @var array<string, int>|null */
  private static ?array $tags = NULL;

  /** Plain HTML shared with the React renderer and the custom elements it handles. */
  public static function supportsTag(string $tag): bool {
    self::$tags ??= array_flip([
      ...(
        array_filter(Record::readJsonFile(__DIR__ . '/html-tags.json'), 'is_string')
        ?: throw new \RuntimeException('Missing supported HTML tags.')
      ),
      ...array_keys(DisplaySupport::TAGS),
      'button',
      'af-entity',
      'af-field',
      'af-form',
      'af-tab',
      'af-tabset',
      'af-search-param-sets',
      'crm-recaptcha2',
      'crm-turnstile',
    ]);
    return isset(self::$tags[$tag]);
  }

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
      ($tag === '' || self::supportsTag($tag) || self::expandedBlock($tag, $node))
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
      if (!LayoutAttributes::supported($tag, $attribute, $value)) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
