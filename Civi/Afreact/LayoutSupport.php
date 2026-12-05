<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a compiled layout runs without Angular, node by node, as MarkupSupport checks raw markup.
 */
final class LayoutSupport {

  /**
   * AngularJS attributes that require the Angular runtime.
   */
  private const ANGULAR_ATTRIBUTES = [
    'ng-model' => TRUE,
    'ng-repeat' => TRUE,
    'ng-show' => TRUE,
    'ng-hide' => TRUE,
    'ng-switch' => TRUE,
    'ng-include' => TRUE,
    'ng-controller' => TRUE,
    'ng-init' => TRUE,
    'ng-change' => TRUE,
    'ng-submit' => TRUE,
    'ng-options' => TRUE,
    'ng-form' => TRUE,
    'ng-href' => TRUE,
    'ng-src' => TRUE,
    'ng-style' => TRUE,
    'ng-class' => TRUE,
    'crm-monaco' => TRUE,
    'crm-ui-editable' => TRUE,
  ];

  /** @var array<string, int>|null */
  private static ?array $tags = NULL;

  /** Plain HTML shared with the React renderer and the custom elements it handles. */
  public static function supportsTag(string $tag): bool {
    self::$tags ??= array_flip([
      ...(
        file(__DIR__ . '/html-tags.txt', FILE_IGNORE_NEW_LINES)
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
      ($tag === '' || self::supportsTag($tag) || str_starts_with($tag, 'afblock-'))
      && self::displaySupported($tag, $node)
      && self::attributesSupported($tag, $node)
      && self::supported(Record::array($node, '#children'))
    );
  }

  /**
   * @param array<mixed> $node
   */
  private static function displaySupported(string $tag, array $node): bool {
    return !isset(DisplaySupport::TAGS[$tag]) || !DisplaySupport::hasIncludeColumn(Record::array($node, 'settings'));
  }

  /**
   * @param array<mixed> $node
   */
  private static function attributesSupported(string $tag, array $node): bool {
    foreach ($node as $attribute => $value) {
      $blocked = $attribute === 'ng-if'
        ? $tag === 'af-tab' || $value !== MarkupSupport::SUBMIT_BUTTON_IF
        : isset(self::ANGULAR_ATTRIBUTES[$attribute]);
      if ($blocked) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
