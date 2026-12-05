<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Afform;

/** Block references in the effective partials used by a particular page or placement. */
final class BlockReferences {

  /** @return list<string> */
  public static function tags(string $html): array {
    if (stripos($html, '<afblock-') === FALSE) {
      return [];
    }
    $doc = new \DOMDocument();
    $doc->loadHTML(
      '<meta charset="utf-8"><body>' . $html . '</body>',
      LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING,
    );
    $found = [];
    foreach ($doc->getElementsByTagName('*') as $element) {
      if (!str_starts_with($element->tagName, 'afblock-')) {
        continue;
      }
      $found[$element->tagName] = TRUE;
    }
    return array_keys($found);
  }

  /** Check only the form being displayed, after core has discovered Angular modules and applied site changes. */
  public static function usable(string $name): bool {
    if (!Takeover::isProduction()) {
      return TRUE;
    }
    $form = Afform::get(checkPermissions: FALSE)
      ->addWhere('name', '=', $name)
      ->addSelect('module_name')
      ->execute()
      ->first();
    $module = Record::string($form, 'module_name');
    if ($module === NULL) {
      return FALSE;
    }
    $blocks = Afforms::cached('production_block_modules', Afforms::blocks(...));
    try {
      return self::complete((new LayoutCompiler(Afforms::angular(), $blocks, new LayoutHtml([])))->compile($module));
    }
    catch (UnavailableLayoutException) {
      return FALSE;
    }
  }

  /** @param array<mixed> $nodes */
  private static function complete(array $nodes): bool {
    foreach ($nodes as $node) {
      $tag = Record::text($node, '#tag');
      if (is_array($node) && str_starts_with($tag, 'afblock-') && !LayoutSupport::expandedBlock($tag, $node)) {
        return FALSE;
      }
      if (!self::complete(Record::array($node, '#children'))) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
