<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Core\Event\GenericHookEvent;
use Civi\Core\Service\AutoSubscriber;
use CRM_Afreact_ExtensionUtil as E;

/** Compiled dialog bodies hosted by the installed Angular controllers and dialogService. */
final class CompiledDialogs extends AutoSubscriber {

  public static function getSubscribedEvents(): array {
    return ['hook_civicrm_angularModules' => ['onAngularModules', Takeover::AFTER_CORE]];
  }

  public static function onAngularModules(GenericHookEvent $event): void {
    $modules = &$event->angularModules;
    if (!is_array($modules) || !Takeover::isProduction() || !CompiledPartials::register($modules)) {
      return;
    }
    $modules['afreactDialogs'] = [
      'ext' => E::LONG_NAME,
      'js' => ['js/angular-dialogs.js'],
      'requires' => ['dialogService', 'afreactPartials'],
      'basePages' => [],
      'settingsFactory' => [self::class, 'settings'],
    ];
    foreach (['crmMailing', 'crmMsgadm', 'exportui'] as $name) {
      if (!is_array($modules[$name] ?? NULL) || !is_array($modules[$name]['requires'] ?? NULL)) {
        continue;
      }
      if (!in_array('afreactDialogs', $modules[$name]['requires'], TRUE)) {
        $modules[$name]['requires'][] = 'afreactDialogs';
      }
    }
  }

  /** @return array{templates: array<array-key, string>} */
  public static function settings(): array {
    $templates = [];
    if (CompiledPartials::entry() !== NULL && Takeover::isProduction()) {
      foreach (Record::readJsonFile(E::path('resources/dialogs.json')) as $path => $spec) {
        $id = Record::string($spec, 'id');
        if ($id !== NULL && CompiledSources::scriptsMatch($spec)) {
          $templates[$path] = $id;
        }
      }
    }
    return ['templates' => $templates];
  }

}
