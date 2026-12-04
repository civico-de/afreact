<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Api4\Afreact;
use Civi\Api4\SavedSearch;
use Civi\Api4\SearchDisplay;
use Civi\Test\CiviEnvBuilder;
use Civi\Test\HeadlessInterface;
use Civi\Test\TransactionalInterface;
use PHPUnit\Framework\TestCase;

/**
 * @group headless
 */
class SaveSearchHeadlessTest extends TestCase implements HeadlessInterface, TransactionalInterface {

  public function setUpHeadless(): CiviEnvBuilder {
    return ck_headless()->apply();
  }

  public function testDeletionAndSearchEditRollBackWhenALaterCallFails(): void {
    $id = SavedSearch::create(FALSE)
      ->addValue('label', 'Transaction fixture')
      ->addValue('api_entity', 'Tag')
      ->addValue('api_params', ['version' => 4, 'select' => ['id']])
      ->execute()
      ->single()['id'];
    $displayId = SearchDisplay::create(FALSE)
      ->addValue('label', 'Fixture table')
      ->addValue('type', 'table')
      ->addValue('saved_search_id', $id)
      ->addValue('settings', ['columns' => []])
      ->execute()
      ->single()['id'];
    $chain = [
      'deleteDisplays' => ['SearchDisplay', 'delete', ['where' => [['saved_search_id', '=', $id]]]],
      'saved' => ['SavedSearch', 'save', ['records' => [['id' => $id, 'label' => 'Changed']]], 0],
    ];
    try {
      Afreact::saveSearch(FALSE)
        ->setChain(
          $chain
          + [
            'fail' => ['MissingSearchPluginFixture', 'get', []],
          ],
        )
        ->execute();
      $this->fail('The invalid plugin call must fail.');
    }
    catch (\Civi\API\Exception\NotImplementedException $e) {
      $this->assertStringContainsString('MissingSearchPluginFixture', $e->getMessage());
    }
    $label = SavedSearch::get(FALSE)->addSelect('label')->addWhere('id', '=', $id)->execute()->single()['label'];
    $this->assertSame('Transaction fixture', $label);
    $this->assertCount(1, SearchDisplay::get(FALSE)->addSelect('id')->addWhere('id', '=', $displayId)->execute());

    $result = Afreact::saveSearch(FALSE)->setChain($chain)->execute()->single();
    $this->assertEquals($id, $result['saved']['id']);
    $this->assertCount(0, SearchDisplay::get(FALSE)->addSelect('id')->addWhere('id', '=', $displayId)->execute());
  }

  public function testRequiresTheSavedSearchWritePermission(): void {
    $call = Afreact::saveSearch();
    $this->assertSame(SavedSearch::save()->getPermissions(), $call->getPermissions());
    \CRM_Core_Config::singleton()->userPermissionClass->permissions = [];
    $this->expectException(\Civi\API\Exception\UnauthorizedException::class);
    $call->execute();
  }

}
