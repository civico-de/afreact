<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a form's raw markup runs without Angular: no Angular-only directive, tag or display
 * (DisplaySupport).
 */
final class MarkupSupport {

  /**
   * The one ng-if React evaluates itself.
   */
  public const SUBMIT_BUTTON_IF = 'afform.showSubmitButton';

  /**
   * The admin list menu, a conditional tab and the directives that need the Angular runtime.
   */
  private const ANGULAR_ONLY = [
    '/<af-admin-list-menu\b/i',
    '/<af-tab\b[^>]*\bng-if\s*=/i',
    '/\b(?:ng-(?:model|repeat|show|hide|switch|include|controller|init|change|submit|options|form|href|src|style|class)|crm-monaco|crm-ui-editable)\b/i',
  ];

  /** @var array<string, bool> */
  private array $checkedBlocks = [];

  /**
   * @param array<string, true> $includeDisplays
   * @param array<string, string> $blocks Raw block layouts by directive name.
   */
  public function __construct(
    private array $includeDisplays = [],
    private array $blocks = [],
  ) {}

  /**
   * A failed match, such as an exhausted backtrack limit, counts against the markup: the form
   * stays on Angular.
   */
  public function html(string $html): bool {
    foreach (self::ANGULAR_ONLY as $pattern) {
      if (preg_match($pattern, $html) !== 0) {
        return FALSE;
      }
    }
    if (!self::conditionsSupported($html)) {
      return FALSE;
    }
    $document = new \DOMDocument();
    if (!$document->loadHTML(
      '<meta charset="utf-8"><body>' . $html . '</body>',
      LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING,
    )) {
      return FALSE;
    }
    foreach ($document->getElementsByTagName('body')->item(0)?->getElementsByTagName('*') ?? [] as $element) {
      $tag = $element->tagName;
      if (!$this->supportsElement($tag) || DisplaySupport::needsAngular($element, $this->includeDisplays)) {
        return FALSE;
      }
    }
    return TRUE;
  }

  private function supportsElement(string $tag): bool {
    if (!str_starts_with($tag, 'afblock-')) {
      return LayoutSupport::supportsTag($tag);
    }
    if (!isset($this->checkedBlocks[$tag])) {
      // A reference to a block already being checked is a cycle.
      $this->checkedBlocks[$tag] = FALSE;
      $this->checkedBlocks[$tag] = isset($this->blocks[$tag]) && $this->html($this->blocks[$tag]);
    }
    return $this->checkedBlocks[$tag];
  }

  private static function conditionsSupported(string $html): bool {
    if (preg_match_all('/\bng-if\s*=\s*(["\'])(.*?)\\1/is', $html, $matches, PREG_SET_ORDER) === FALSE) {
      return FALSE;
    }
    foreach ($matches as $match) {
      if (trim($match[2]) !== self::SUBMIT_BUTTON_IF) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
