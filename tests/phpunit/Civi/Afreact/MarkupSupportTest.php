<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use PHPUnit\Framework\TestCase;

final class MarkupSupportTest extends TestCase {

  public function testCommentedActivityEditorDoesNotRequireAngular(): void {
    $markup = new MarkupSupport();
    $editor = '<span crm-ui-editable="" ng-model="row.subject"></span>';
    $this->assertTrue($markup->html('<div><!-- ' . $editor . ' --><af-field name="subject" /></div>'));
    $this->assertTrue($markup->html('<!-- <af-admin-list-menu /> --><div></div>'));
    $this->assertFalse($markup->html('<!-- sample -->' . $editor));
    $this->assertFalse($markup->html('<af-admin-list-menu />'));
    $this->assertFalse($markup->html('<div data-ng-repeat="row in rows"></div>'));
    $this->assertTrue($markup->html('<div title="ng-model">ng-model</div>'));
    $this->assertFalse($markup->html('<div ng-model-options="{}"></div>'));
    $this->assertFalse($markup->html('<div ng-attr-ng-show="{{condition}}"></div>'));
    $this->assertFalse($markup->html('<div class="ng-model: row.subject"></div>'));
    $this->assertFalse($markup->html('<div title="<!--" ng-show="open">--></div>'));
  }

}
