<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Core\Event\GenericHookEvent;
use Civi\Test\CiviEnvBuilder;
use Civi\Test\HeadlessInterface;
use PHPUnit\Framework\TestCase;

/**
 * Forms in the afreact_forms setting go to the React renderer wherever core placed them.
 *
 * Not transactional: changing the setting rebuilds civicrm_menu by TRUNCATE, which commits.
 *
 * @group headless
 */
class TakeoverHeadlessTest extends TestCase implements HeadlessInterface {

  private const FORM = 'afformAfreactDemoContact';

  private const ROUTE = 'civicrm/afreact/demo-angular';

  public function setUpHeadless(): CiviEnvBuilder {
    return GetFormHeadlessTest::builder();
  }

  protected function setUp(): void {
    parent::setUp();
    \Civi::settings()->set(Takeover::SETTING, [self::FORM]);
  }

  protected function tearDown(): void {
    \Civi::settings()->set(Takeover::SETTING, []);
    \CRM_Core_Config::singleton()->userPermissionClass->permissions = [];
    parent::tearDown();
  }

  public function testSettingOffersEveryFormButBlocks(): void {
    $options = Takeover::formOptions();
    $this->assertSame('Afreact demo contact (afformAfreactDemoContact)', $options[self::FORM]);
    $this->assertArrayHasKey('afsearchAfreactDemoContacts', $options);
    $this->assertArrayNotHasKey('afblockContactEmail', $options);
  }

  public function testListedFormPageRunsTheReactTemplateWithCoreTitleAndBreadcrumb(): void {
    $this->assertSame(FormPage::CALLBACK, \CRM_Core_Menu::get(self::ROUTE)['page_callback']);

    \CRM_Core_Config::singleton()->userPermissionClass->permissions = ['access CiviCRM'];
    $page = new \CRM_Core_Page('', \CRM_Core_Action::NONE);
    $page->urlPath = explode('/', self::ROUTE);
    $this->assertSame(self::FORM, FormPage::formName($page));
    $event = GenericHookEvent::create([
      'formName' => \CRM_Core_Page::class,
      'form' => $page,
      'context' => 'page',
      'tplName' => 'CRM/Core/Page.tpl',
    ]);
    \Civi::dispatcher()->dispatch('hook_civicrm_alterTemplateFile', $event);
    $this->assertSame(FormPage::TEMPLATE, $event->tplName);
    $this->assertSame(self::FORM, $page->getTemplateVars('afreactName'));

    \Civi::settings()->set(Takeover::SETTING, []);
    $this->assertSame('CRM_Afform_Page_AfformBase', \CRM_Core_Menu::get(self::ROUTE)['page_callback']);
    $this->assertNull(FormPage::formName($page));
  }

  public function testOtherPagesKeepTheirTemplate(): void {
    $page = new \CRM_Core_Page('', \CRM_Core_Action::NONE);
    $page->urlPath = ['civicrm', 'dashboard'];
    $this->assertNull(FormPage::formName($page));
    $item = ['page_callback' => 'CRM_Afform_Page_AfformBase', 'page_arguments' => 'afform=afformX'];
    $this->assertSame('afformX', FormPage::form($item, 'CRM_Afform_Page_AfformBase'));
    $this->assertNull(FormPage::form($item, FormPage::CALLBACK));
    $this->assertNull(FormPage::form(['page_arguments' => 'reset=1'] + $item, 'CRM_Afform_Page_AfformBase'));
  }

  public function testTabsCorePlacedForListedFormsIncludeTheReactTemplate(): void {
    $tabs = [
      ['id' => 'mine', 'template' => 'afform/InlineAfform.tpl', 'module' => self::FORM],
      ['id' => 'other', 'template' => 'afform/InlineAfform.tpl', 'module' => 'afformAfreactDemoRules'],
      ['id' => 'url', 'url' => 'civicrm/x'],
    ];
    \Civi::dispatcher()->dispatch('hook_civicrm_tabset', GenericHookEvent::create([
      'tabsetName' => 'civicrm/contact/view',
      'tabs' => &$tabs,
      'context' => ['caller' => 'test'],
    ]));
    $this->assertSame(Takeover::INLINE_TEMPLATE, $tabs[0]['template']);
    $this->assertSame(self::FORM, $tabs[0]['afreact']);
    $this->assertSame('afform/InlineAfform.tpl', $tabs[1]['template']);
    $this->assertArrayNotHasKey('afreact', $tabs[1]);
    $this->assertSame(['id' => 'url', 'url' => 'civicrm/x'], $tabs[2]);
  }

  public function testOnlyATabsetThatRendersLoadsTheBundle(): void {
    // Page settings live in this region and merge across calls.
    $region = \CRM_Core_Region::instance('html-header');
    $region->clear();
    $loaded = static fn (): bool => isset(\Civi::resources()->getSettings()['vars']['afreact']);
    $tabs = static fn (): array => [['id' => 'mine', 'template' => 'afform/InlineAfform.tpl', 'module' => self::FORM]];
    try {
      \Civi::dispatcher()->dispatch('hook_civicrm_tabset', GenericHookEvent::create([
        'tabsetName' => 'civicrm/contact/view',
        'tabs' => $tabs(),
        'context' => ['caller' => 'ContactLayout'],
      ]));
      $this->assertFalse($loaded());
      \Civi::dispatcher()->dispatch('hook_civicrm_tabset', GenericHookEvent::create([
        'tabsetName' => 'civicrm/contact/view',
        'tabs' => $tabs(),
        'context' => [],
      ]));
      $this->assertTrue($loaded());
    }
    finally {
      $region->clear();
    }
  }

  public function testContactSummaryBlocksOfListedFormsGetTheReactMarkup(): void {
    $region = \CRM_Core_Region::instance('contact-basic-info-left');
    $region->add(['name' => 'afform:' . self::FORM, 'markup' => '<crm-angular-js/>']);
    $region->add(['name' => 'afform:afformAfreactDemoRules', 'markup' => '<crm-angular-js/>']);
    $page = new \CRM_Contact_Page_View_Summary();
    $page->set('cid', 5);
    try {
      \Civi::dispatcher()->dispatch('hook_civicrm_pageRun', GenericHookEvent::create(['page' => $page]));
      $this->assertSame(
        '<div class="crm-summary-block"><div id="bootstrap-theme"><afreact-form name="afformAfreactDemoContact" options="{&quot;contact_id&quot;:5}"></afreact-form></div></div>',
        preg_replace('#>\s+<#', '><', trim((string) $region->get('afform:' . self::FORM)['markup'])),
      );
      $this->assertSame('<crm-angular-js/>', $region->get('afform:afformAfreactDemoRules')['markup']);
    }
    finally {
      $region->clear();
    }
  }

  public function testCaseSummaryBlocksOfListedFormsGetTheReactMarkup(): void {
    $region = \CRM_Core_Region::instance('case-view-custom-data-view');
    $region->add(['name' => 'afform:' . self::FORM, 'markup' => '<crm-angular-js/>']);
    $form = new class() extends \CRM_Core_Form {

      public function get($name) {
        return ['id' => 7, 'cid' => 5][$name] ?? NULL;
      }

    };
    try {
      \Civi::dispatcher()->dispatch('hook_civicrm_buildForm', GenericHookEvent::create([
        'formName' => 'CRM_Contact_Form_Contact',
        'form' => $form,
      ]));
      $this->assertSame('<crm-angular-js/>', $region->get('afform:' . self::FORM)['markup']);
      \Civi::dispatcher()->dispatch('hook_civicrm_buildForm', GenericHookEvent::create([
        'formName' => 'CRM_Case_Form_CaseView',
        'form' => $form,
      ]));
      $this->assertSame(
        '<div id="bootstrap-theme"><afreact-form name="afformAfreactDemoContact" options="{&quot;case_id&quot;:7,&quot;contact_id&quot;:5}"></afreact-form></div>',
        preg_replace('#>\s+<#', '><', trim((string) $region->get('afform:' . self::FORM)['markup'])),
      );
    }
    finally {
      $region->clear();
    }
  }

  public function testContactLayoutBlocksOfListedFormsIncludeTheReactTemplate(): void {
    $blocks = [
      'afform' => [
        'blocks' => [
          self::FORM => ['tpl_file' => 'afform/InlineAfform.tpl', 'module' => self::FORM],
          'afformAfreactDemoRules' => ['tpl_file' => 'afform/InlineAfform.tpl'],
        ],
      ],
      'core' => ['blocks' => [self::FORM => ['tpl_file' => 'CRM/Contact/Page/Inline/Other.tpl']]],
    ];
    \Civi::dispatcher()->dispatch('hook_civicrm_contactSummaryBlocks', GenericHookEvent::create([
      'blocks' => &$blocks,
    ]));
    $this->assertSame(Takeover::INLINE_TEMPLATE, $blocks['afform']['blocks'][self::FORM]['tpl_file']);
    $this->assertSame(self::FORM, $blocks['afform']['blocks'][self::FORM]['afreact']);
    $this->assertSame('afform/InlineAfform.tpl', $blocks['afform']['blocks']['afformAfreactDemoRules']['tpl_file']);
    $this->assertSame('CRM/Contact/Page/Inline/Other.tpl', $blocks['core']['blocks'][self::FORM]['tpl_file']);
  }

  public function testSupportPageHandsTheListAndSettingsLinkToTheReport(): void {
    $this->assertMatchesRegularExpression(
      '#<afreact-support listed="\[&quot;afformAfreactDemoContact&quot;\]" settings="[^"]*civicrm/admin/setting/afreact(\?|&amp;)reset=1"></afreact-support>#',
      SupportPage::render(),
    );
  }

  public function testCustomElementsNeedARenderer(): void {
    $markup = new MarkupSupport(['S.D' => TRUE, 'Bücher.Liste' => TRUE], [
      'afblock-contact-email' => '<af-field name="email"></af-field>',
      'afblock-feed' => '<example-feed></example-feed>',
      'afblock-cycle' => '<afblock-cycle></afblock-cycle>',
    ]);
    $this->assertFalse($markup->html('<mydirective></mydirective>'));
    $this->assertFalse($markup->html('<afblock-feed></afblock-feed>'));
    $this->assertFalse($markup->html('<afblock-cycle></afblock-cycle>'));
    $this->assertFalse($markup->html('<afblock-missing></afblock-missing>'));
    $this->assertFalse($markup->html('<crm-search-display-table search-name="Bücher" display-name="Liste"/>'));
    $this->assertFalse($markup->html(
      '<div af-fieldset=""><example-activity-feed></example-activity-feed></div>',
    ));
    $this->assertFalse(LayoutSupport::supported([[
      '#tag' => 'div',
      '#children' => [['#tag' => 'example-activity-feed']],
    ]]));
    $this->assertTrue($markup->html(
      '<!-- <example-widget> --><div title="<example-widget>"><af-field name="city"></af-field>'
      . '<afblock-contact-email></afblock-contact-email><crm-search-display-table></crm-search-display-table></div>',
    ));
  }

  public function testProductionLinksRequireSupportedExpressionsInBothLayouts(): void {
    $markup = new MarkupSupport();
    foreach ([
      ['a', 'https://docs.civicrm.org/user/en/latest/sms-text-messaging/set-up', TRUE],
      ['a', "{{ crmUrl('civicrm/admin/custom/group?reset=1') }}", TRUE],
      ['a', "{{:: crmUrl('civicrm/admin/job/add', {reset: 1, action: 'add'}) }}", TRUE],
      ['a', '{{:: crmUrl("civicrm/x", {a: "b"}) }}', TRUE],
      ['a', '{{ crmUrl(routeParams.path) }}', FALSE],
      ['a', "{{ crmUrl('civicrm/x', {action: row.action}) }}", FALSE],
      ['a', 'https://example.org/{{unknown}}', FALSE],
      ['a', 'javascript:void(0)', FALSE],
      ['div', "{{ crmUrl('civicrm/x') }}", FALSE],
    ] as [$tag, $value, $expected]) {
      $this->assertSame($expected, LayoutSupport::supported([['#tag' => $tag, 'ng-href' => $value]]), $value);
      $this->assertSame(
        $expected,
        $markup->html(
          '<' . $tag . ' ng-href="' . htmlspecialchars($value, ENT_QUOTES) . '">Link</' . $tag . '>',
        ),
        $value,
      );
    }
  }

  public function testMessageTemplateTabsMatchTheUsersPermissions(): void {
    foreach ([
      'edit message templates' => [TRUE, TRUE],
      'edit user-driven message templates' => [TRUE, FALSE],
      'edit system workflow message templates' => [FALSE, TRUE],
      'access CiviCRM' => [FALSE, FALSE],
    ] as $permission => $expected) {
      \CRM_Core_Config::singleton()->userPermissionClass->permissions = [$permission];
      $this->assertSame($expected, array_values(TabPermissions::forUser()), $permission);
    }
  }

  public function testMessageTemplatePermissionTabsAndSupportedIncludes(): void {
    $markup = new MarkupSupport();
    foreach (array_keys(\Civi\Afreact\TabPermissions::CONDITIONS) as $condition) {
      $this->assertTrue($markup->html('<af-tabset><af-tab ng-if="' . $condition . '"></af-tab></af-tabset>'));
      $this->assertTrue(LayoutSupport::supported([['#tag' => 'af-tab', 'ng-if' => $condition]]));
      $this->assertFalse($markup->html('<div ng-if="' . $condition . '"></div>'));
      $this->assertFalse($markup->html('<af-tab ng-if="' . $condition . ' || showAll()"></af-tab>'));
    }
    foreach (['~/crmMsgadm/tagsColumn.html', '~/afAdmin/afListPlacementColumn.html'] as $path) {
      $this->assertFalse(LayoutSupport::supported([[
        '#tag' => 'crm-search-display-batch',
        'settings' => ['columns' => [['type' => 'include', 'path' => $path]]],
      ]]));
      $this->assertTrue(LayoutSupport::supported([[
        '#tag' => 'crm-search-display-table',
        'settings' => ['columns' => [['type' => 'include', 'path' => $path]]],
      ]]));
    }
  }

  public function testLayoutSupportedSkipsAngularOnlyNodes(): void {
    $markup = new MarkupSupport(['S.D' => TRUE, '' => TRUE]);
    $this->assertTrue(LayoutSupport::supported([
      ['#tag' => 'div', '#children' => [['#tag' => 'af-field', 'name' => 'first_name']]],
      ['#tag' => 'button', 'ng-if' => 'afform.showSubmitButton'],
    ]));
    $this->assertFalse(LayoutSupport::supported([
      ['#tag' => 'div', 'crm-monaco' => '{}', 'ng-model' => 'options.record'],
    ]));
    $this->assertFalse(LayoutSupport::supported([
      ['#tag' => 'af-tab', 'ng-if' => 'someCondition'],
    ]));
    $this->assertFalse(LayoutSupport::supported([
      ['#tag' => 'af-admin-list-menu'],
    ]));
    $this->assertFalse(LayoutSupport::supported([
      [
        '#tag' => 'crm-search-display-table',
        'settings' => ['columns' => [['type' => 'include', 'path' => '~/other/tagsColumn.html']]],
      ],
    ]));
    $this->assertTrue($markup->html(
      '<af-form><af-field name="first_name" /><button ng-if="afform.showSubmitButton">Submit</button></af-form>',
    ));
    $this->assertFalse($markup->html('<div crm-monaco="{}" ng-model="options.record"></div>'));
    $this->assertFalse($markup->html('<af-tab ng-if="x"></af-tab>'));
    $this->assertFalse($markup->html(
      '<crm-search-display-table search-name="S" display-name="D"></crm-search-display-table>',
    ));
    // A display tag without names matches no listed display.
    $this->assertTrue($markup->html('<crm-search-display-table></crm-search-display-table>'));
    // A match that exhausts the backtrack limit keeps the form on Angular.
    // @mago-expect lint:no-ini-set -- a low limit is the only way to make a match fail
    $limit = ini_set('pcre.backtrack_limit', '100');
    try {
      $this->assertFalse($markup->html('<af-tab ' . str_repeat('a', 10_000) . ' ng-model'));
    }
    finally {
      // @mago-expect lint:no-ini-set -- restores the limit set above
      ini_set('pcre.backtrack_limit', (string) $limit);
    }
  }

}
