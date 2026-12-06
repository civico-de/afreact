<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** HTML and component tags the renderer recognises. */
final class LayoutTags {

  private const COMPONENTS = [
    'button',
    'af-entity',
    'af-field',
    'af-form',
    'af-tab',
    'af-tabset',
    'af-search-param-sets',
    'crm-recaptcha2',
    'crm-recaptcha3',
    'crm-turnstile',
  ];

  /** @var array<string, int>|null */
  private static ?array $tags = NULL;

  public static function plain(string $tag): bool {
    self::$tags ??= array_flip(
      array_filter(Record::readJsonFile(__DIR__ . '/html-tags.json'), 'is_string')
      ?: throw new \RuntimeException('Missing supported HTML tags.'),
    );
    return isset(self::$tags[$tag]);
  }

  /** Plain HTML shared with the React renderer and the custom elements it handles. */
  public static function supported(string $tag): bool {
    return (
      self::plain($tag)
      || isset(DisplaySupport::TAGS[$tag])
      || $tag === SmartChart::TAG
      && SmartChart::available()
      || in_array($tag, self::COMPONENTS, TRUE)
    );
  }

}
