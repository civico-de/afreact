<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Permission expressions on message_admin's user and workflow template tabs. */
final class TabPermissions {

  public const CONDITIONS = [
    ":: checkLinkPerm('edit message templates') || checkLinkPerm('edit user-driven message templates')" => 'edit user-driven message templates',
    ":: checkLinkPerm('edit message templates') || checkLinkPerm('edit system workflow message templates')" => 'edit system workflow message templates',
  ];

  /** @return array<string, bool> */
  public static function forUser(): array {
    $all = \CRM_Core_Permission::check('edit message templates');
    return array_map(
      static fn (string $permission): bool => $all || \CRM_Core_Permission::check($permission),
      self::CONDITIONS,
    );
  }

}
