<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Angular\ChangeSet;
use Civi\Angular\Manager;
use Civi\Api4\Afform;
use Civi\Core\Event\GenericHookEvent;
use Civi\Test\CiviEnvBuilder;
use Civi\Test\HeadlessInterface;
use PHPUnit\Framework\TestCase;

/**
 * @group headless
 */
class CompiledElementsHeadlessTest extends TestCase implements HeadlessInterface {

  private const DIR = 'tests/phpunit/fixtures/compiled';

  public function setUpHeadless(): CiviEnvBuilder {
    return GetFormHeadlessTest::builder();
  }

  /** @return array<string, mixed> */
  private static function module(): array {
    return [
      'ext' => 'afreact',
      'afreactFallback' => self::DIR . '/manifest.json',
      'partials' => [self::DIR],
      'js' => [self::DIR . '/source.js'],
      'exports' => ['example-widget' => 'E'],
    ];
  }

  /** @param array<string, array<mixed>> $extra */
  private function manager(array $extra = []): Manager {
    $module = self::module();
    $cache = new \CRM_Utils_Cache_ArrayCache([]);
    $cache->set('angularModules', ['afreactTestWidget' => $module] + $extra);
    return new Manager(\Civi::resources(), $cache);
  }

  public function testEnabledModuleMustMatchItsSourceAndEffectiveResources(): void {
    $angular = $this->manager();
    $this->assertSame(['example-widget'], array_keys(CompiledElements::discover($angular)));
    $this->assertSame(
      [],
      CompiledElements::discover($this->manager(['other' => ['exports' => ['example-widget' => 'EA']]])),
    );
    $this->assertSame(
      [],
      CompiledElements::discover($this->manager(['other' => ['exports' => ['afreact-compiled-example' => 'E']]])),
    );

    $partial = ChangeSet::create('modified-widget-template')
      ->alterHtml('~/afreactTestWidget/widget.html', static fn (\phpQueryObject $doc) => $doc->find('span')->text(
        'Modified widget',
      ));
    $angular = $this->managerWith($partial);
    $this->assertSame([], CompiledElements::discover($angular));

    $scripts = ChangeSet::create('modified-widget-controller')
      ->alterResource('js', static fn (array $paths): array => [...$paths, 'another-controller.js']);
    $this->assertSame([], CompiledElements::discover($this->managerWith($scripts)));

    $requires = ChangeSet::create('new-widget-dependency')->requires('afreactTestWidget', ['other']);
    $this->assertSame([], CompiledElements::discover($this->managerWith($requires)));
  }

  private function managerWith(ChangeSet $change): Manager {
    $angular = $this->manager();
    $angular->add($change);
    return $angular;
  }

  public function testMixedFiltersKeepLiteralNullDistinctFromAnAngularExpression(): void {
    $parser = new LayoutHtml([], requireLiterals: TRUE);
    $field = static fn (string $value): string => (
      '<af-field name="label" defn="{help_pre: ' . $value . '}"></af-field>'
    );
    $this->assertSame(['help_pre' => NULL], $parser->convertHtmlToArray($field('null'))[0]['defn']);
    $this->expectException(UnavailableLayoutException::class);
    $parser->convertHtmlToArray($field('scopedLabel()'));
  }

  public function testMissingOrStaleOutputCannotQualify(): void {
    $source = self::DIR . '/source.js';
    $entry = self::DIR . '/entry.js';
    $path = \Civi::resources()->getPath('afreact', $source);
    $this->assertIsString($path);
    $sourceHash = hash_file('sha256', $path);
    $this->assertIsString($sourceHash);
    $this->assertFalse((new CompiledFiles('afreact', [$source => $sourceHash]))->match($entry, [$source], [$path]));
    $this->assertFalse(
      (new CompiledFiles('afreact', [$source => $sourceHash, $entry => str_repeat('0', 64)]))
        ->match($entry, [$source], [$path]),
    );
    $missing = self::DIR . '/missing.js';
    $this->assertFalse(
      (new CompiledFiles('afreact', [$source => $sourceHash, $missing => str_repeat('0', 64)]))
        ->match($missing, [$source], [$path]),
    );
  }

  public function testOnlyEmptyUnboundElementsQualifyInBothRepresentations(): void {
    $tags = ['example-widget' => TRUE];
    $markup = new MarkupSupport(compiled: $tags);
    $layout = new CompiledLayout($tags);
    $this->assertTrue($markup->html('<div af-fieldset=""><example-widget></example-widget></div>'));
    $widget = ['#tag' => 'example-widget', '#children' => []];
    $this->assertTrue($layout->supported([$widget]));
    $this->assertFalse($layout->supported([$widget, ['#tag' => 'div', 'ng-click' => 'edit()']]));
    $this->assertFalse($layout->supported([$widget, ['#tag' => 'crm-search-display-table']]));
    $this->assertFalse($markup->html('<example-widget count="4"></example-widget>'));
    $this->assertFalse($layout->supported([['#tag' => 'example-widget', 'count' => 4]]));
    $this->assertFalse($markup->html('<example-widget>value</example-widget>'));
    $this->assertFalse($layout->supported([[
      '#tag' => 'example-widget',
      '#children' => [['#text' => 'value']],
    ]]));
  }

  /** @param callable(string): mixed $saveLayout */
  private function checkMixedSearch(string $name, callable $saveLayout): void {
    $table = '<crm-search-display-table search-name="Afreact_Demo_Contact_Types" display-name="Afreact_Demo_Contact_Types_Table"></crm-search-display-table>';
    $mixed =
      '<div af-fieldset=""><div><af-field name="label"></af-field></div>'
      . $table
      . '<example-widget></example-widget></div>';
    $saveLayout($mixed);
    $this->assertContains(
      $name,
      Takeover::forms(),
      'A verified component shares a native SearchKit filter and table.',
    );
    foreach (['~/af/fields/Text.html', '~/crmSearchDisplayTable/crmSearchDisplayTableBody.html'] as $partial) {
      $modify = static function (GenericHookEvent $event) use ($partial): void {
        $event->angular->add(ChangeSet::create('site-search-template')->alterHtml(
          $partial,
          static fn (\phpQueryObject $doc) => $doc->append('<p>Site-specific content</p>'),
        ));
      };
      \Civi::dispatcher()->addListener('hook_civicrm_alterAngular', $modify);
      try {
        Dashlets::clearAngular();
        $this->assertNotContains($name, Takeover::forms(), 'A changed native partial requires the classic renderer.');
      }
      finally {
        \Civi::dispatcher()->removeListener('hook_civicrm_alterAngular', $modify);
        Dashlets::clearAngular();
      }
    }
    $saveLayout(str_replace('name="label"', 'name="label" defn="{help_pre: scopedLabel()}"', $mixed));
    $this->assertNotContains($name, Takeover::forms(), 'A native filter cannot evaluate a controller method.');
    $saveLayout(str_replace('name="label"', 'name="label" ng-change="changed()"', $mixed));
    $this->assertNotContains(
      $name,
      Takeover::forms(),
      'An unsupported binding on a native sibling requires Angular.',
    );
    $saveLayout('<div><example-widget></example-widget><div ng-click="edit()"></div></div>');
    $this->assertNotContains(
      $name,
      Takeover::forms(),
      'A FormBuilder save invalidates the previously verified host.',
    );
  }

  public function testCachedRouteAndDashboardPickClassicWhenTheEffectiveSourceChanges(): void {
    $name = 'afformAfreactCompiledHost';
    $path = 'civicrm/afreact/compiled-host';
    $partial = '~/crmDashboard/directives/afform-afreact-compiled-host.html';
    $register = static function (GenericHookEvent $event): void {
      $event->angularModules['afreactTestWidget'] = self::module();
    };
    $dropLayout = static function (GenericHookEvent $event) use ($name): void {
      unset($event->angularModules[$name]['partialsCallback'], $event->angularModules[$name]['partials']);
    };
    $modify = static function (GenericHookEvent $event): void {
      $event->angular->add(ChangeSet::create('site-widget')->alterHtml(
        '~/afreactTestWidget/widget.html',
        static fn (\phpQueryObject $doc) => $doc->find('span')->text('Site widget'),
      ));
    };
    $dispatcher = \Civi::dispatcher();
    $dispatcher->addListener('hook_civicrm_angularModules', $register, 5);
    $prior = Takeover::isProduction();
    $priorPerms = \CRM_Core_Config::singleton()->userPermissionClass->permissions;
    try {
      \CRM_Core_Config::singleton()->userPermissionClass->permissions = ['access CiviCRM'];
      Afform::save(checkPermissions: FALSE)
        ->setLayoutFormat('html')
        ->setRecords([[
          'name' => $name,
          'type' => 'search',
          'title' => 'Widget host',
          'permission' => ['access CiviCRM'],
          'server_route' => $path,
          'requires' => ['afreactTestWidget'],
          'placement' => ['dashboard_dashlet'],
          'layout' => '<div af-fieldset=""><example-widget></example-widget></div>',
        ]])
        ->execute();
      \Civi::settings()->set(Takeover::PRODUCTION_SETTING, TRUE);
      Dashlets::clearAngular();
      Takeover::rebuildMenu();
      $this->assertContains($name, Takeover::forms());
      CompiledElements::addAssets();
      $vars = \Civi::resources()->getSettings()['vars']['afreact'];
      $this->assertSame(
        [
          'element' => 'afreact-compiled-example',
          'moduleUrl' => \Civi::resources()->getUrl('afreact', self::DIR . '/entry.js', TRUE),
        ],
        $vars['compiledElements']['example-widget'],
      );
      $this->assertSame(FormPage::CALLBACK, \CRM_Core_Menu::get($path)['page_callback']);
      $this->assertStringContainsString('<afreact-form', Afforms::angular()->getPartials(Dashlets::MODULE)[$partial]);
      $this->assertContains($name, Afforms::angular()->resolveDependencies([Dashlets::MODULE]));

      $saveLayout = static fn (string $html) => Afform::save(checkPermissions: FALSE)
        ->setLayoutFormat('html')
        ->setRecords([['name' => $name, 'layout' => $html]])
        ->execute();
      $this->checkMixedSearch($name, $saveLayout);
      $saveLayout('<div af-fieldset=""><example-widget></example-widget></div>');
      $this->assertContains($name, Takeover::forms());
      Takeover::rebuildMenu();

      $dispatcher->addListener('hook_civicrm_angularModules', $dropLayout, -3000);
      Dashlets::clearAngular();
      $this->assertNotContains($name, Takeover::forms());
      $this->assertContains('afformAfreactDemoRules', Takeover::forms());
      $dispatcher->removeListener('hook_civicrm_angularModules', $dropLayout);

      $dispatcher->addListener('hook_civicrm_alterAngular', $modify);
      Dashlets::clearAngular();
      $this->assertNotContains($name, Takeover::forms());
      $page = new \CRM_Core_Page();
      $page->urlPath = explode('/', $path);
      $event = GenericHookEvent::create(['form' => $page, 'context' => 'page', 'tplName' => 'CRM/Core/Page.tpl']);
      FormPage::onAlterTemplateFile($event);
      $this->assertSame('CRM/Afform/Page/AfformBase.tpl', $event->tplName);
      $this->assertSame('afform-afreact-compiled-host', $page->getTemplateVars('directive'));
      $this->assertStringContainsString(
        '<afform-afreact-compiled-host>',
        Afforms::angular()->getPartials(Dashlets::MODULE)[$partial],
      );
    }
    finally {
      $dispatcher->removeListener('hook_civicrm_angularModules', $dropLayout);
      $dispatcher->removeListener('hook_civicrm_angularModules', $register);
      $dispatcher->removeListener('hook_civicrm_alterAngular', $modify);
      Afform::revert(checkPermissions: FALSE)->addWhere('name', '=', $name)->execute();
      \Civi::settings()->set(Takeover::PRODUCTION_SETTING, $prior);
      Dashlets::clearAngular();
      Takeover::rebuildMenu();
      \CRM_Core_Config::singleton()->userPermissionClass->permissions = $priorPerms;
    }
  }

}
