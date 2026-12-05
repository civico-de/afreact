<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Afform;
use Civi\Core\Event\GenericHookEvent;
use Civi\Core\Resolver;
use Civi\Core\Service\AutoSubscriber;

/**
 * Dashlets of listed forms on core's dashboard: the partial core writes for their directive
 * holds the React element instead, and their Angular modules are not loaded there.
 */
final class Dashlets extends AutoSubscriber {

  public const MODULE = 'crmDashboard';

  /**
   * After CRM_Core_BAO_Dashboard::addDashboardModuleDependencies (-2000).
   */
  public const AFTER_CORE_DEPENDENCIES = -2100;

  /**
   * Where the wrapped partialsCallback is kept in the module definition.
   */
  public const CORE_PARTIALS = 'afreactCorePartialsCallback';

  public static function getSubscribedEvents(): array {
    return [
      'hook_civicrm_angularModules' => ['onAngularModules', self::AFTER_CORE_DEPENDENCIES],
      'hook_civicrm_pageRun' => ['onPageRun', Takeover::AFTER_CORE],
    ];
  }

  /**
   * @param list<string>|null $listed
   * @return array<string, array{directive: string, module: string}>
   *   Listed forms placed as dashlets, by name.
   */
  public static function forms(?array $listed = NULL): array {
    $listed ??= Takeover::forms();
    if ($listed === []) {
      return [];
    }
    $forms = [];
    $records = Afform::get(checkPermissions: FALSE)
      ->addWhere('name', 'IN', $listed)
      ->addWhere('placement', 'CONTAINS', 'dashboard_dashlet')
      ->addSelect('name', 'directive_name', 'module_name', 'placement')
      ->execute();
    foreach ($records as $form) {
      $forms[Afforms::field($form, 'name')] = [
        'directive' => Afforms::field($form, 'directive_name'),
        'module' => Afforms::field($form, 'module_name'),
      ];
    }
    return $forms;
  }

  public static function onAngularModules(GenericHookEvent $e): void {
    $modules = &$e->angularModules;
    if (!is_array($modules)) {
      return;
    }
    $dashboard = Record::array($modules, self::MODULE);
    // Keep the classic dependencies for conditional fallbacks. Their effective partials
    // are available after this hook, when core has finished discovering Angular modules.
    $forms = self::forms(Takeover::isProduction() ? ProductionForms::nativeNames() : NULL);
    if (!isset($dashboard['partialsCallback'])) {
      return;
    }
    $requires = array_filter(Record::array($dashboard, 'requires'), 'is_string');
    $dashboard['requires'] = array_values(array_diff($requires, array_column($forms, 'module')));
    $dashboard[self::CORE_PARTIALS] = $dashboard['partialsCallback'];
    $dashboard['partialsCallback'] = [self::class, 'partials'];
    $modules[self::MODULE] = $dashboard;
  }

  /**
   * Core's dashlet partials, with the React element for listed forms.
   *
   * @param array<mixed> $module
   * @return array<mixed>
   */
  public static function partials(string $moduleName, array $module): array {
    $react = [];
    foreach (self::forms() as $name => $form) {
      // A dashlet places the form without options, so `options.x` in its filters names nothing.
      $react["~/{$moduleName}/directives/{$form['directive']}.html"] = sprintf(
        '<afreact-form name="%s" options="{}"></afreact-form>',
        htmlspecialchars($name),
      );
    }
    $callback = $module[self::CORE_PARTIALS] ?? NULL;
    if (!is_callable($callback)) {
      throw new \CRM_Core_Exception("The module {$moduleName} has no partials callback to run.");
    }
    $partials = Resolver::singleton()->call($callback, [$moduleName, $module]);
    if (!is_array($partials)) {
      throw new \CRM_Core_Exception("The partials callback of {$moduleName} returned no list.");
    }
    return array_replace($partials, array_intersect_key($react, $partials));
  }

  public static function onPageRun(GenericHookEvent $e): void {
    if ($e->page instanceof \CRM_Contact_Page_DashBoard && self::forms() !== []) {
      Assets::load();
    }
  }

  /**
   * The dashboard's modules and partials follow the setting, as they follow a saved Afform.
   */
  public static function clearAngular(): void {
    Afforms::angular()->clear();
    \CRM_Core_Resources::singleton()->resetCacheCode();
  }

}
