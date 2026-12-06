<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * Whether a form's raw markup runs without Angular: no Angular-only directive, tag or display
 * (DisplaySupport).
 */
final class MarkupSupport {

  /**
   * Core condition controlling submit button visibility.
   */
  public const SUBMIT_BUTTON_IF = 'afform.showSubmitButton';

  /**
   * The admin list menu and the directives that need the Angular runtime.
   */
  private const ANGULAR_ONLY = [
    '/<af-admin-list-menu\b/i',
    '/\b(?:ng-(?:model|repeat|show|hide|switch|include|controller|init|change|submit|options|form|src|style|class)|crm-monaco|crm-ui-editable)\b/i',
  ];

  /** @var array<string, bool> */
  private array $checkedBlocks = [];

  /**
   * @param array<string, true> $includeDisplays
   * @param array<string, string> $blocks Raw block layouts by directive name.
   * @param array<string, mixed> $compiled Verified fallback tags.
   */
  public function __construct(
    private array $includeDisplays = [],
    private array $blocks = [],
    private array $compiled = [],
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
    $document = new \DOMDocument();
    if (!$document->loadHTML(
      '<meta charset="utf-8"><body>' . $html . '</body>',
      LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING,
    )) {
      return FALSE;
    }
    foreach ($document->getElementsByTagName('body')->item(0)?->getElementsByTagName('*') ?? [] as $element) {
      if (!$this->supportsElement($element) || DisplaySupport::needsAngular($element, $this->includeDisplays)) {
        return FALSE;
      }
    }
    return TRUE;
  }

  private function supportsElement(\DOMElement $element): bool {
    $tag = $element->tagName;
    foreach ($element->attributes as $attribute) {
      if (!LayoutAttributes::supported($tag, $attribute->name, $attribute->value, $element)) {
        return FALSE;
      }
    }
    if ($tag === SmartChart::TAG) {
      return SmartChartHost::named($element) && SmartChart::available();
    }
    if (isset($this->compiled[$tag])) {
      return CompiledLayout::emptyHost($element);
    }
    if (!str_starts_with($tag, 'afblock-')) {
      return LayoutTags::supported($tag);
    }
    if (!isset($this->checkedBlocks[$tag])) {
      // A reference to a block already being checked is a cycle.
      $this->checkedBlocks[$tag] = FALSE;
      $this->checkedBlocks[$tag] = isset($this->blocks[$tag]) && $this->html($this->blocks[$tag]);
    }
    return $this->checkedBlocks[$tag];
  }

}
