<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Afform\StringVisitor;
use Civi\Angular\Manager;
use Civi\Api4\Afform;
use Civi\Core\AssetBuilder;
use CRM_Afreact_ExtensionUtil as E;

/**
 * Typed access to Afform records, core's Angular manager and its cache.
 */
final class Afforms {

  /**
   * The fields Afform::get() must select for metaFrom().
   */
  public const META_FIELDS = [
    'redirect',
    'name',
    'title',
    'autosave_draft',
    'confirmation_type',
    'confirmation_message',
  ];

  /**
   * Caches a value that is the same for every user in core's Angular cache, which
   * saving a form, custom field changes and cache flushes clear; an afreact upgrade starts afresh.
   *
   * @template T
   * @param callable(): T $build
   * @return T
   */
  public static function cached(string $name, callable $build): mixed {
    $cache = \CRM_Utils_Cache::create([
      'scope' => 'version',
      'name' => 'angular',
      'type' => ['*memory*', 'SqlGroup', 'ArrayCache'],
      'withArray' => 'fast',
    ]);
    $key = self::key($name, \CRM_Extension_System::singleton()->getMapper()->keyToInfo(E::LONG_NAME)->version);
    if ($cache->has($key)) {
      /** @var T */
      return $cache->get($key);
    }
    $value = $build();
    $cache->set($key, $value);
    return $value;
  }

  /**
   * The resource cache code changes on flush and carries the locale; the version keeps an older
   * afreact's objects, which the current classes may not read, out of reach.
   */
  private static function key(string $name, ?string $version): string {
    return 'afreact_' . md5(implode('_', [$name, (string) $version, \CRM_Core_Resources::singleton()->getCacheCode()]));
  }

  public static function angular(): Manager {
    $angular = \Civi::service('angular');
    if (!$angular instanceof Manager) {
      throw new \CRM_Core_Exception('The Angular manager service is not available.');
    }
    return $angular;
  }

  public static function assetBuilder(): AssetBuilder {
    $assets = \Civi::service('asset_builder');
    if (!$assets instanceof AssetBuilder) {
      throw new \CRM_Core_Exception('The asset builder service is not available.');
    }
    return $assets;
  }

  /**
   * @return array<string, string>
   *   Block directive name => Angular module name.
   */
  public static function blocks(): array {
    $blocks = [];
    $records = Afform::get(checkPermissions: FALSE)
      ->addWhere('type', '=', 'block')
      ->addSelect('directive_name', 'module_name')
      ->execute();
    foreach ($records as $block) {
      $blocks[self::field($block, 'directive_name')] = self::field($block, 'module_name');
    }
    return $blocks;
  }

  /**
   * The form metadata afform.js hands afCoreDirective, which afForm sends as `afform`
   * with crmFormSuccess and crmFormError (afform_civicrm_buildAsset()).
   *
   * @return array<mixed>
   */
  public static function meta(string $name): array {
    $record = Afform::get(checkPermissions: FALSE)
      ->addSelect(...self::META_FIELDS)
      ->addWhere('name', '=', $name)
      ->execute()
      ->first();
    if (!is_array($record)) {
      throw new \CRM_Core_Exception("The form {$name} does not exist.");
    }
    return self::metaFrom($name, $record);
  }

  /**
   * Extracts and translates the metadata subset from an already-loaded Afform record.
   *
   * @param array<mixed> $record
   * @return array<mixed>
   */
  public static function metaFrom(string $name, array $record): array {
    $meta = array_intersect_key($record, array_flip(self::META_FIELDS));
    // deviation:form-strings-extension-domain
    (new StringVisitor())->visitMetadata($meta, FormStrings::translator($name));
    return $meta;
  }

  public static function field(mixed $afform, string $field): string {
    $value = Record::string($afform, $field);
    if ($value === NULL) {
      throw new \CRM_Core_Exception("Afform record without {$field}.");
    }
    return $value;
  }

  /**
   * @param list<string> $modules
   * @return array<string, string>
   *   The modules and every block they embed, sorted so equal sets share one URL:
   *   module name => block directive name, or '' for the forms themselves.
   */
  public static function withBlocks(array $modules): array {
    $angular = self::angular();
    $byTag = self::blocks();
    $blocks = array_flip($byTag);
    $found = [];
    while ($modules) {
      $module = array_pop($modules);
      if (isset($found[$module])) {
        continue;
      }
      $found[$module] = $blocks[$module] ?? '';
      $requires = $angular->getModule($module)['requires'] ?? [];
      $named = array_flip(array_filter(is_array($requires) ? $requires : [], 'is_string'));
      $partial = Record::text($angular->getPartials($module), "~/{$module}/{$module}.aff.html");
      $embedded = array_intersect_key($byTag, array_flip(BlockReferences::tags($partial)));
      $named += array_flip($embedded);
      $modules = [...$modules, ...array_keys(array_intersect_key($blocks, $named))];
    }
    ksort($found);
    return $found;
  }

  /**
   * The translations core sends the Angular runtime for a form's and its blocks' ts() texts.
   *
   * @return array<string, string>
   *   Original => translated, only for texts that have a translation.
   */
  public static function translatedStrings(string $module): array {
    $angular = self::angular();
    $strings = [];
    foreach (array_keys(self::withBlocks([$module])) as $name) {
      foreach ($angular->getTranslatedStrings($name) as $original => $translated) {
        if (!is_string($translated)) {
          throw new \CRM_Core_Exception("Angular module {$name} has a translation that is no string.");
        }
        $strings[(string) $original] = $translated;
      }
    }
    return $strings;
  }

}
