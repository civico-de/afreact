<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use PHPUnit\Framework\TestCase;

class CompiledSearchTest extends TestCase {

  public function testUnsupportedSearchMarkupKeepsItsAngularOwner(): void {
    $host = new CompiledLayout(['example-widget' => TRUE]);
    $table = [
      '#tag' => 'crm-search-display-table',
      'search-name' => 'Example',
      'display-name' => 'Table',
      'api-entity' => 'ContactType',
      'search' => "'Example'",
      'display' => "'Table'",
      'display-label' => 'Types',
      'settings' => ['columns' => [['type' => 'field', 'key' => 'label']]],
    ];
    $defn = ['name' => 'label', 'data_type' => 'String', 'input_type' => 'Text', 'template' => '~/af/fields/Text.html'];
    $filter = ['#tag' => 'af-field', 'name' => 'label', 'defn' => $defn];
    foreach ([
      ['af-fieldset' => 'Contact1'],
      ['api-entities' => 'scope.entities'],
      ['#children' => [['#tag' => 'div', 'af-fieldset' => '']]],
      ['#children' => [['#tag' => 'afblock-unresolved']]],
      ['#children' => [['defn' => ['template' => '~/other/Text.html'] + $defn] + $filter]],
      ['#children' => [['defn' => ['input_attrs' => ['ng-change' => 'refresh()']] + $defn] + $filter]],
      ['#children' => [['search' => 'searchVariable'] + $table]],
      ['#children' => [['ng-if' => 'showTable'] + $table]],
      ['#children' => [['settings' => ['actions' => TRUE] + $table['settings']] + $table]],
      ['#children' => [['settings' => ['classes' => 'invalid'] + $table['settings']] + $table]],
      ['#children' => [['settings' => ['columns' => [['type' => 'include', 'key' => 'label']]]] + $table]],
    ] as $fieldset) {
      $this->assertFalse($host->supported([
        ['#tag' => 'example-widget'],
        $fieldset + ['#tag' => 'div', 'af-fieldset' => ''],
      ]));
    }
    $this->assertFalse($host->supported([$filter, $table]));
  }

}
