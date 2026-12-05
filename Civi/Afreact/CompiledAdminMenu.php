<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Afform Admin's native edit menu, injected beside a precompiled component. */
final class CompiledAdminMenu {

  private const ATTRIBUTES = '#tag #children class type data-toggle aria-haspopup aria-expanded aria-hidden role ng-if href target ng-non-bindable';

  /** @param array<mixed> $node */
  public static function isMenu(string $tag, array $node): bool {
    return $tag === 'div'
    && in_array('crm-admin-block-context-dropdown', explode(' ', Record::string($node, 'class') ?? ''), TRUE);
  }

  /** @param array<mixed> $node */
  public static function supported(array $node): bool {
    if (isset($node['#text'])) {
      return is_string($node['#text']);
    }
    $condition = $node['ng-if'] ?? NULL;
    if (
      $condition !== NULL
      && (
        !is_string($condition)
        || preg_match("/^checkLinkPerm\\('([^']+)', (null|[0-9]+)\\)$/D", $condition) !== 1
      )
    ) {
      return FALSE;
    }
    if (
      !in_array($node['#tag'] ?? '', ['div', 'button', 'i', 'span', 'ul', 'li', 'a', 'em'], TRUE)
      || array_diff(array_keys($node), explode(' ', self::ATTRIBUTES)) !== []
    ) {
      return FALSE;
    }
    foreach (Record::array($node, '#children') as $child) {
      if (!is_array($child) || !self::supported($child)) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
