<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/** Hosts Smart Chart's SearchKit display with its own ECharts bundle and Angular module. */
final class SmartChart {

  public const TAG = 'crm-search-display-smart-chart';

  public static function available(): bool {
    return (
      \Civi::container()->has('bundle.smartchart')
      && \CRM_Extension_System::singleton()->getMapper()->isActiveModule('smartchart')
    );
  }

  public static function addVars(): void {
    if (self::available()) {
      \Civi::resources()->addVars('afreact', ['smartChart' => \Civi::$statics[self::class] ??= self::assets()]);
    }
  }

  /** @return array<mixed> */
  private static function assets(): array {
    try {
      return [
        'bundle' => BundleAssets::of('smartchart'),
        'angular' => AngularAssets::of(['crmSmartChart']),
      ];
    }
    catch (\CRM_Core_Exception $e) {
      return ['error' => $e->getMessage()];
    }
  }

}
