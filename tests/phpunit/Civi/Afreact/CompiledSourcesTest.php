<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Test\CiviEnvBuilder;
use Civi\Test\HeadlessInterface;
use PHPUnit\Framework\TestCase;

/**
 * @group headless
 */
final class CompiledSourcesTest extends TestCase implements HeadlessInterface {

  public function setUpHeadless(): CiviEnvBuilder {
    return GetFormHeadlessTest::builder();
  }

  public function testMissingOrInvalidRegistryLeavesNoTemplates(): void {
    $this->assertSame([], Record::readJsonFile(__DIR__ . '/does-not-exist.json'));
    $this->assertSame([], Record::readJsonFile(__FILE__));
    $this->assertFalse(CompiledSources::scriptsMatch(NULL));
  }

  public function testChangedOrUnloadedControllerCannotQualify(): void {
    $script = 'ang/exportui/exportui.js';
    $path = CompiledFiles::path('civicrm', $script);
    $this->assertNotNull($path);
    $spec = [
      'extension' => 'civicrm',
      'module' => 'exportui',
      'scriptListHash' => hash('sha256', implode("\n", Afforms::angular()->getModule('exportui')['js'])),
      'scripts' => [$script => hash_file('sha256', $path)],
    ];
    $this->assertTrue(CompiledSources::scriptsMatch($spec));
    $spec['scripts'][$script] = str_repeat('0', 64);
    $this->assertFalse(CompiledSources::scriptsMatch($spec));
    $spec['scripts'] = ['ang/exportui/exportSaveMapping.html' => hash_file(
      'sha256',
      dirname($path) . '/exportSaveMapping.html',
    )];
    $this->assertFalse(CompiledSources::scriptsMatch($spec));
  }

  public function testChangedModuleScriptOrderOrAnAdditionalOverrideCannotQualify(): void {
    $hash = hash('sha256', "ang/a.js\nang/b.js");
    $paths = ['/core/ang/a.js', '/core/ang/b.js'];
    $this->assertTrue(CompiledSources::scriptListMatches($paths, '/core', $hash));
    $this->assertFalse(CompiledSources::scriptListMatches(array_reverse($paths), '/core', $hash));
    $this->assertFalse(CompiledSources::scriptListMatches([...$paths, '/core/overrides.js'], '/core', $hash));
    $this->assertFalse(CompiledSources::scriptListMatches(['/other/ang/a.js', $paths[1]], '/core', $hash));
  }

}
