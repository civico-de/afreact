<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Test\CiviEnvBuilder;
use Civi\Test\HeadlessInterface;
use PHPUnit\Framework\TestCase;

/**
 * @group headless
 */
final class DialogSourcesTest extends TestCase implements HeadlessInterface {

  public function setUpHeadless(): CiviEnvBuilder {
    return GetFormHeadlessTest::builder();
  }

  public function testMissingOrInvalidRegistryLeavesNoTemplates(): void {
    $this->assertSame([], DialogSources::registry(__DIR__ . '/does-not-exist.json'));
    $this->assertSame([], DialogSources::registry(__FILE__));
    $this->assertNull(DialogSources::template(NULL));
  }

  public function testChangedOrUnloadedControllerCannotQualify(): void {
    $script = 'ang/exportui/exportui.js';
    $path = CompiledFiles::path('civicrm', $script);
    $this->assertNotNull($path);
    $spec = [
      'extension' => 'civicrm',
      'module' => 'exportui',
      'template' => '~/exportui/exportSaveMapping.html',
      'scripts' => [$script => hash_file('sha256', $path)],
    ];
    $this->assertSame($spec['template'], DialogSources::template($spec));
    $spec['scripts'][$script] = str_repeat('0', 64);
    $this->assertNull(DialogSources::template($spec));
    $spec['scripts'] = ['ang/exportui/exportSaveMapping.html' => hash_file(
      'sha256',
      dirname($path) . '/exportSaveMapping.html',
    )];
    $this->assertNull(DialogSources::template($spec));
  }

}
