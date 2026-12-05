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
    if (!is_array($modules) || !Takeover::isProduction()) {
      return;
    }
    $modules['afreactDialogs'] = [
      'ext' => E::LONG_NAME,
      'js' => ['js/angular-dialogs.js'],
      'requires' => ['dialogService'],
      'basePages' => [],
      'settingsFactory' => [self::class, 'settings'],
    ];
    foreach (['crmMailing', 'exportui'] as $name) {
      if (!is_array($modules[$name] ?? NULL) || !is_array($modules[$name]['requires'] ?? NULL)) {
        continue;
      }
      $modules[$name]['requires'][] = 'afreactDialogs';
    }
  }

  /** @return array{entry: string, templates: array<array-key, string>} */
  public static function settings(): array {
    $entry = 'dist/afreact-dialogs.js';
    $templates = [];
    if (is_file(E::path($entry)) && Takeover::isProduction()) {
      $templates = array_filter(array_map(
        DialogSources::dialogId(...),
        DialogSources::registry(E::path('resources/dialogs.json')),
      ));
    }
    $url = \Civi::resources()->getUrl(E::LONG_NAME, $entry, TRUE);
    return ['entry' => is_string($url) ? $url : '', 'templates' => is_string($url) ? $templates : []];
  }

}
