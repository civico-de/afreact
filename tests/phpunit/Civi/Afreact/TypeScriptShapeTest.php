<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use PHPUnit\Framework\TestCase;

class TypeScriptShapeTest extends TestCase {

  public function testNumericAndOddKeysBecomeQuotedProperties(): void {
    $document = [
      'roots' => [
        'Sample' => [
          'object' => [
            '123' => ['optional' => FALSE, 'shape' => ['scalar' => ['number']]],
            'data-x' => ['optional' => TRUE, 'shape' => ['scalar' => ['string']]],
            'plain' => ['optional' => FALSE, 'shape' => ['literal' => ['a']]],
          ],
        ],
      ],
      'unions' => [],
    ];
    $this->assertSame(
      "// header\n\nexport type Sample = {\n  \"123\": number;\n  \"data-x\"?: string;\n  plain: \"a\";\n};\n",
      TypeScriptShape::file('// header', $document),
    );
  }

}
