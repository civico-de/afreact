<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * What the chart display needs from the chart_kit extension.
 */
final class ChartKit {

  /**
   * CRM.vars.afreact.chartKit, while chart_kit is enabled: its assets, or why they cannot load.
   */
  public static function addVars(): void {
    if (!\CRM_Extension_System::singleton()->getMapper()->isActiveModule('chart_kit')) {
      return;
    }
    try {
      $css = \Civi::resources()->getUrl('chart_kit', 'ang/crmChartKit.css', addCacheCode: TRUE);
      if (!is_string($css) || $css === '') {
        throw new \CRM_Core_Exception('The chart_kit stylesheet has no URL.');
      }
      $chartKit = BundleAssets::of('chart_kit', [$css]);
    }
    catch (\CRM_Core_Exception $e) {
      // Only the charts show it: the rest of the page does not need chart_kit.
      $chartKit = ['error' => $e->getMessage()];
    }
    \Civi::resources()->addVars('afreact', ['chartKit' => $chartKit]);
  }

}
