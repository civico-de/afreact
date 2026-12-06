<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Angular\ChangeSet;
use Civi\Api4\Afform;
use Civi\Api4\Afreact;
use Civi\Core\Event\GenericHookEvent;
use Civi\Test\CiviEnvBuilder;
use Civi\Test\HeadlessInterface;
use PHPUnit\Framework\TestCase;

/**
 * Layouts of forms saved during the test.
 *
 * Not transactional: Afform stores forms as files, and saving one can clear
 * civicrm_menu by TRUNCATE, which commits any open transaction.
 *
 * @group headless
 */
class SavedFormHeadlessTest extends TestCase implements HeadlessInterface {

  public function setUpHeadless(): CiviEnvBuilder {
    return GetFormHeadlessTest::builder();
  }

  protected function tearDown(): void {
    // Later transactional tests must not find the menu empty.
    \Civi::router()->rebuild();
    parent::tearDown();
  }

  public function testSelectedPageRetainsBothFormPermissions(): void {
    $name = 'afsearchAfreactPermissionProbe';
    $path = 'civicrm/afreact/permission-probe';
    $required = ['access CiviMember', 'access CiviContribute'];
    $user = \CRM_Core_Config::singleton()->userPermissionClass;
    $original = $user->permissions;
    $settings = \Civi::settings();
    $forms = $settings->get(Takeover::SETTING);
    try {
      Afform::save(checkPermissions: FALSE)
        ->addRecord([
          'name' => $name,
          'type' => 'search',
          'title' => 'Permission probe',
          'server_route' => $path,
          'permission' => $required,
          'permission_operator' => 'AND',
          'layout' => '<p>Review</p>',
        ])
        ->setLayoutFormat('html')
        ->execute();
      $settings->set(Takeover::SETTING, [$name]);
      $item = \CRM_Core_Menu::get($path);
      $this->assertSame(FormPage::CALLBACK, $item['page_callback']);
      foreach ([$required, [$required[0]], [$required[1]], []] as $granted) {
        $user->permissions = $granted;
        $allowed = $granted === $required;
        $this->assertSame($allowed, \CRM_Core_Permission::check("@afform:{$name}"));
        try {
          $this->assertSame($name, Afreact::getForm()->setName($name)->execute()->single()['name']);
          $this->assertTrue($allowed, 'The layout must require both permissions.');
        }
        catch (\Civi\API\Exception\UnauthorizedException) {
          $this->assertFalse($allowed, 'Both permissions must grant access to the layout.');
        }
      }
    }
    finally {
      $user->permissions = $original;
      $settings->set(Takeover::SETTING, $forms);
      Afform::revert(checkPermissions: FALSE)->addWhere('name', '=', $name)->execute();
    }
  }

  public function testSavingAFormRefreshesTheCachedLayout(): void {
    $save = static fn (string $text) => Afform::save(checkPermissions: FALSE)
      ->addRecord([
        'name' => 'afformAfreactCacheProbe',
        'type' => 'form',
        'title' => 'Probe',
        'layout' => "<p>{$text}</p>",
      ])
      ->setLayoutFormat('html')
      ->execute();
    $text = static fn (): string => json_encode(
      Afreact::getForm(checkPermissions: FALSE)->setName('afformAfreactCacheProbe')->execute()->single()['layout'],
      JSON_THROW_ON_ERROR,
    );
    try {
      $save('first');
      $this->assertStringContainsString('first', $text());
      $this->assertStringContainsString('first', $text());
      $save('second');
      $this->assertStringContainsString('second', $text());
    }
    finally {
      Afform::revert(checkPermissions: FALSE)->addWhere('name', '=', 'afformAfreactCacheProbe')->execute();
    }
  }

  public function testSavingABlockRefreshesTheLayoutsEmbeddingIt(): void {
    $saveBlock = static fn (string $text) => Afform::save(checkPermissions: FALSE)
      ->addRecord([
        'name' => 'afblockAfreactCacheProbe',
        'type' => 'block',
        'title' => 'Probe block',
        'layout' => "<p>{$text}</p>",
      ])
      ->setLayoutFormat('html')
      ->execute();
    $text = static fn (): string => json_encode(
      Afreact::getForm(checkPermissions: FALSE)->setName('afformAfreactCacheParent')->execute()->single()['layout'],
      JSON_THROW_ON_ERROR,
    );
    try {
      $saveBlock('first');
      Afform::save(checkPermissions: FALSE)
        ->addRecord([
          'name' => 'afformAfreactCacheParent',
          'type' => 'form',
          'title' => 'Parent',
          'layout' => '<div><afblock-afreact-cache-probe></afblock-afreact-cache-probe></div>',
        ])
        ->setLayoutFormat('html')
        ->execute();
      $this->assertStringContainsString('first', $text());
      $saveBlock('second');
      $this->assertStringContainsString('second', $text());
    }
    finally {
      Afform::revert(checkPermissions: FALSE)
        ->addWhere('name', 'IN', ['afformAfreactCacheParent', 'afblockAfreactCacheProbe'])
        ->execute();
    }
  }

  public function testTheEffectiveBlockDeterminesTheRendererAtThePageAndDashboard(): void {
    $host = 'afformAfreactBlockProbe';
    $path = 'civicrm/afreact/block-probe';
    $inner = 'afblockAfreactBlockProbe';
    $tag = 'afblock-afreact-block-probe';
    $injected = $tag;
    $mutate = static function (GenericHookEvent $event) use ($host, &$injected): void {
      $event->angular->add(ChangeSet::create('probe-block')->alterHtml(
        "~/{$host}/{$host}.aff.html",
        static fn (\phpQueryObject $doc) => $doc->find('.probe')->append("<{$injected}></{$injected}>"),
      ));
    };
    $drop = static function (GenericHookEvent $event) use ($inner): void {
      unset($event->angularModules[$inner]['partialsCallback'], $event->angularModules[$inner]['partials']);
    };
    $registry = \Civi::dispatcher();
    $prior = Takeover::isProduction();
    $permissions = \CRM_Core_Config::singleton()->userPermissionClass->permissions;
    try {
      \CRM_Core_Config::singleton()->userPermissionClass->permissions = ['access CiviCRM'];
      Afform::save(checkPermissions: FALSE)
        ->setLayoutFormat('html')
        ->setRecords([
          ['name' => $inner, 'type' => 'block', 'title' => 'Probe block', 'layout' => '<span></span>'],
          [
            'name' => $host,
            'type' => 'search',
            'title' => 'Probe',
            'server_route' => $path,
            'permission' => ['access CiviCRM'],
            'placement' => ['dashboard_dashlet'],
            'layout' => '<div class="probe"></div>',
          ],
        ])
        ->execute();
      $registry->addListener('hook_civicrm_alterAngular', $mutate);
      \Civi::settings()->set(Takeover::PRODUCTION_SETTING, TRUE);
      Dashlets::clearAngular();
      Takeover::rebuildMenu();
      $this->assertSame(FormPage::CALLBACK, \CRM_Core_Menu::get($path)['page_callback']);
      $this->assertTrue(BlockReferences::usable($host));
      $this->assertSame($tag, Afforms::withBlocks([$host])[$inner]);
      $page = new \CRM_Core_Page();
      $page->urlPath = explode('/', $path);
      $event = GenericHookEvent::create(['context' => 'page', 'form' => $page, 'tplName' => 'CRM/Core/Page.tpl']);
      $partial = '~/crmDashboard/directives/afform-afreact-block-probe.html';
      $this->assertStringContainsString('<afreact-form', Afforms::angular()->getPartials(Dashlets::MODULE)[$partial]);

      $injected = 'afblock-absent';
      Dashlets::clearAngular();
      FormPage::onAlterTemplateFile($event);
      $this->assertSame('CRM/Afform/Page/AfformBase.tpl', $event->tplName);
      $this->assertStringContainsString(
        '<afform-afreact-block-probe>',
        Afforms::angular()->getPartials(Dashlets::MODULE)[$partial],
      );
      $this->assertContains($host, Afforms::angular()->resolveDependencies([Dashlets::MODULE]));

      $injected = $tag;
      $registry->addListener('hook_civicrm_angularModules', $drop, -3000);
      Dashlets::clearAngular();
      $this->assertFalse(BlockReferences::usable($host));
      FormPage::onAlterTemplateFile($event);
      $this->assertSame('CRM/Afform/Page/AfformBase.tpl', $event->tplName);
      Assets::layouts('page', [$host]);
      $vars = \Civi::resources()->getSettings()['vars']['afreact']['layouts'];
      $this->assertSame("No layout for Afform module {$inner}.", $vars[$host]['error']);
    }
    finally {
      $registry->removeListener('hook_civicrm_alterAngular', $mutate);
      $registry->removeListener('hook_civicrm_angularModules', $drop);
      Afform::revert(checkPermissions: FALSE)->addWhere('name', 'IN', [$host, $inner])->execute();
      \Civi::settings()->set(Takeover::PRODUCTION_SETTING, $prior);
      Dashlets::clearAngular();
      \CRM_Core_Config::singleton()->userPermissionClass->permissions = $permissions;
    }
  }

  // deviation:self-including-block-rejected
  public function testSelfIncludingBlockIsRejected(): void {
    // Core's loop check (Utils::findEmbedCycle) knows only forms already saved, so it lets a new
    // block that includes itself through.
    Afform::save(checkPermissions: FALSE)
      ->addRecord([
        'name' => 'afblockAfreactLoop',
        'type' => 'block',
        'title' => 'Loop',
        'layout' => '<div><afblock-afreact-loop></afblock-afreact-loop></div>',
      ])
      ->execute();
    try {
      $this->expectException(\CRM_Core_Exception::class);
      $this->expectExceptionMessage('Afform block afblockAfreactLoop includes itself.');
      Afreact::getForm(checkPermissions: FALSE)->setName('afblockAfreactLoop')->execute();
    }
    finally {
      // Afform stores saved forms as files, outside the test transaction.
      Afform::revert(checkPermissions: FALSE)->addWhere('name', '=', 'afblockAfreactLoop')->execute();
    }
  }

  public function testBundleOfASelfIncludingBlockNamesItOnce(): void {
    Afform::save(checkPermissions: FALSE)
      ->addRecord([
        'name' => 'afblockAfreactLoop',
        'type' => 'block',
        'title' => 'Loop',
        'permission' => ['access CiviCRM'],
        'layout' => '<div><afblock-afreact-loop></afblock-afreact-loop></div>',
      ])
      ->execute();
    try {
      \CRM_Core_Config::singleton()->userPermissionClass->permissions = ['access CiviCRM'];
      \CRM_Core_Region::instance('html-header')->clear();
      Assets::layouts('bundle', ['afblockAfreactLoop']);
      $bundle = \Civi::resources()->getSettings()['vars']['afreact']['bundle'] ?? NULL;
      $this->assertIsArray($bundle);
      $this->assertSame(['afblock-afreact-loop' => 'afblockAfreactLoop'], $bundle['blocks']);
      $this->assertSame(
        \Civi::service('asset_builder')->getUrl('angular-modules.json', ['modules' => 'afblockAfreactLoop']),
        $bundle['url'],
      );
    }
    finally {
      Afform::revert(checkPermissions: FALSE)->addWhere('name', '=', 'afblockAfreactLoop')->execute();
    }
  }

}
