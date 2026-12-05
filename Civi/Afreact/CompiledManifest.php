<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Angular\Manager;

/** The source and destination of an enabled module's precompiled fallback. */
final class CompiledManifest {

  /** @param array<mixed> $spec */
  private function __construct(
    public readonly string $tag,
    public readonly string $element,
    public readonly string $extension,
    public readonly string $entry,
    private readonly array $spec,
  ) {}

  /**
   * @param array<string, int> $exports Number of modules exporting each element.
   */
  public static function read(mixed $module, array $exports): ?self {
    $ext = Record::text($module, 'ext');
    $manifest = Record::text($module, 'afreactFallback');
    $file = CompiledFiles::path($ext, $manifest);
    if ($file === NULL) {
      return NULL;
    }
    $json = file_get_contents($file);
    $spec = is_string($json) ? json_decode($json, TRUE) : NULL;
    $tag = Record::text($spec, 'tag');
    $element = Record::text($spec, 'element');
    $entry = Record::text($spec, 'entry');
    if (
      !is_array($spec)
      || !self::availableTag($tag, $element, $exports)
      || Record::string(Record::array($module, 'exports'), $tag) !== 'E'
    ) {
      return NULL;
    }
    return new self($tag, $element, $ext, $entry, $spec);
  }

  /** @param array<string, int> $exports */
  private static function availableTag(string $tag, string $element, array $exports): bool {
    return (
      in_array($tag, array_keys($exports, 1, TRUE), TRUE)
      && !isset($exports[$element])
      && !LayoutSupport::supportsTag($tag)
      && !str_starts_with($tag, 'afblock-')
      && preg_match('/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/D', $tag) === 1
      && preg_match('/^afreact-compiled-[a-z0-9]+(?:-[a-z0-9]+)*$/D', $element) === 1
    );
  }

  public function matches(Manager $angular, string $name): bool {
    $requires = $angular->getResources([$name], 'requires', 'requires');
    if (!array_key_exists('requires', $this->spec) || $this->spec['requires'] !== Record::array($requires, $name)) {
      return FALSE;
    }
    $files = new CompiledFiles($this->extension, Record::array($this->spec, 'files'));
    if (!$files->match(
      $this->entry,
      Record::array($this->spec, 'scripts'),
      $angular->getResources([$name], 'js', 'path'),
    )) {
      return FALSE;
    }
    $template = Record::text($this->spec, 'template');
    $html = Record::string($angular->getPartials($name), $template);
    return is_string($html) && hash('sha256', $html) === Record::string($this->spec, 'templateHash');
  }

}
