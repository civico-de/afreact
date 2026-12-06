<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** The raw and compiled markup required to host a named Smart Chart inside React. */
final class SmartChartHost {

  /** A named SearchKit display. Bindings and transcluded markup need the surrounding Angular scope. */
  public static function named(\DOMElement $element): bool {
    return (
      trim($element->getAttribute('search-name')) !== ''
      && trim($element->getAttribute('display-name')) !== ''
      && !str_contains($element->getAttribute('search-name') . $element->getAttribute('display-name'), '{{')
      && $element->childElementCount === 0
      && trim($element->textContent) === ''
      && self::knownAttributes($element)
    );
  }

  private static function knownAttributes(\DOMElement $element): bool {
    foreach ($element->attributes as $attribute) {
      if (!in_array($attribute->name, ['search-name', 'display-name', 'filters', 'total-count', 'af-if'], TRUE)) {
        return FALSE;
      }
    }
    return TRUE;
  }

  /** @param array<mixed> $node */
  public static function compiled(string $tag, array $node): bool {
    if ($tag !== SmartChart::TAG) {
      return TRUE;
    }
    $settings = Record::array($node, 'settings');
    return Record::text($node, 'api-entity') !== '' && is_array($settings['columns'] ?? NULL);
  }

}
