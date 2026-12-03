<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Afform\DuplicateContactCheck;
use Civi\Api4\Afform;
use Civi\Api4\Afreact;
use Civi\API\Exception\UnauthorizedException;
use CRM_Afreact_ExtensionUtil as E;

/**
 * Adds the React bundle, which registers the <afreact-form> and <afreact-search> elements.
 */
final class Assets {

  /**
   * What afCore's checkLinkPerm() asks for the edit links afform_admin appends to forms.
   */
  const EDIT_MENU_PERMISSIONS = [
    'administer afform',
    'manage own afform',
    'administer search_kit',
    'manage own search_kit',
    'all CiviCRM permissions and ACLs',
  ];

  /**
   * Where <afreact-form source="…"> takes its layout from: the Afreact.getForm API, the page
   * itself, or the compiled Angular module file the Angular runtime loads.
   */
  public const SOURCES = ['api', 'page', 'bundle'];

  /**
   * Adds the bundle and lets plugins add theirs once per request and builder, for `$builder` on a
   * builder page and '' elsewhere.
   */
  /**
   * The preload markup for an entry bundle, built once per request.
   */
  public static function preloadEntry(string $entry = 'dist/afreact.js'): string {
    $key = self::class . '::preloads:' . $entry;
    $preloads = \Civi::$statics[$key] ?? NULL;
    if (!is_string($preloads)) {
      $preloads = self::preloads($entry);
      \Civi::$statics[$key] = $preloads;
    }
    return $preloads;
  }

  public static function load(string $builder = ''): void {
    // Fixed file names: CiviCRM's resource cache code busts browser caches after flushes and upgrades.
    // Strings::add() supplies the bundle's texts, so core's own extraction stays off.
    \Civi::resources()
      ->addModuleFile(E::LONG_NAME, 'dist/afreact.js', ['translate' => FALSE])
      ->addMarkup(self::preloadEntry('dist/afreact.js'), [
        'name' => 'afreact-preloads',
        'region' => 'html-header',
      ])
      ->addStyleFile(E::LONG_NAME, 'dist/afreact.css')
      // The styles core's Angular modules bring for the markup the elements share with them.
      ->addStyleFile('civicrm', 'ang/crmUI.css')
      ->addStyleFile('org.civicrm.afform', 'ang/afCore.css')
      ->addStyleFile('org.civicrm.search_kit', 'css/crmSearchDisplay.css')
      ->addStyleFile('org.civicrm.search_kit', 'css/crmSearchDisplayTable.css')
      ->addStyleFile('org.civicrm.search_kit', 'css/crmSearchDisplayGrid.css')
      ->addStyleFile('org.civicrm.search_kit', 'css/crmSearchDisplayTree.css')
      ->addStyleFile('org.civicrm.search_kit', 'css/crmSearchTasks.css')
      // React's form layout; its selectors outrank the theme's and afCore's.
      ->addStyleFile(E::LONG_NAME, 'css/afreact-form.css')
      // What AfformMetadataInjector::preprocess() writes into afLocationInput's unit select.
      ->addVars('afreact', [
        'distanceUnit' => \CRM_Utils_Address::getDefaultDistanceUnit(),
        'coreVersion' => \CRM_Utils_System::version(),
        // The similar-contact check's settings, as afCore publishes them from 6.21 (CRM.af).
        'similarContacts' => class_exists(DuplicateContactCheck::class)
          ? DuplicateContactCheck::getSettings()
          : ['checkSimilarContacts' => FALSE],
      ])
      // CRM.checkPerm() for the batch display's link to all import batches, afform_admin's edit
      // menus and the debug mode.
      ->addPermissions(['administer queues', 'view debug output', ...self::EDIT_MENU_PERMISSIONS]);
    ChartKit::addVars();
    Strings::add();
    // Once per builder: the support report asks both builders' plugins.
    $dispatched = self::class . '::dispatched:' . $builder;
    if (empty(\Civi::$statics[$dispatched])) {
      \Civi::$statics[$dispatched] = TRUE;
      $panels = [];
      $replaces = [];
      \Civi::dispatcher()->dispatch(AssetsEvent::NAME, AssetsEvent::create([
        'builder' => $builder,
        'panels' => &$panels,
        'replaces' => &$replaces,
      ]));
      BuilderPanels::add($builder, $panels, $replaces);
    }
    Checkout::addVars();
  }

  /**
   * Preload links for the chunks the bundle imports statically (including transitive dependencies),
   * cached across requests so the browser fetches the entire static chunk graph in one parallel
   * burst from `<head>` without a 2nd-hop waterfall.
   */
  private static function preloads(string $entryFile = 'dist/afreact.js'): string {
    return Afforms::cached('preloads_' . $entryFile, static function () use ($entryFile): string {
      $queue = [$entryFile];
      $visited = [$entryFile => TRUE];
      $chunks = [];
      while ($queue !== []) {
        $file = array_shift($queue);
        $source = file_get_contents(E::path($file));
        if ($source === FALSE) {
          if ($file === $entryFile) {
            throw new \CRM_Core_Exception("{$entryFile} is missing; run bun run build.");
          }
          continue;
        }
        $dir = dirname($file);
        preg_match_all('~\bfrom\s*"\./([^"]+\.js)"~', $source, $imports);
        foreach ($imports[1] as $relative) {
          $target = $dir === '.' ? $relative : "{$dir}/{$relative}";
          if (isset($visited[$target])) {
            continue;
          }
          $visited[$target] = TRUE;
          $chunks[] = $target;
          $queue[] = $target;
        }
      }
      $links = '';
      foreach ($chunks as $chunk) {
        $links .= '<link rel="modulepreload" href="' . htmlspecialchars(E::url($chunk)) . '">' . "\n";
      }
      return $links;
    });
  }

  /**
   * Hands the page what <afreact-form source="page|bundle"> needs for the given forms.
   *
   * Forms the user may not open are left out; the element then reports them as such.
   *
   * @param list<string> $names
   */
  public static function layouts(string $source, array $names): void {
    match ($source) {
      'api' => NULL,
      'page' => \Civi::resources()->addVars('afreact', ['layouts' => self::pageLayouts($names)]),
      'bundle' => \Civi::resources()->addVars('afreact', ['bundle' => self::bundle($names)]),
      default => throw new \CRM_Core_Exception("Unknown layout source \"{$source}\"."),
    };
  }

  /**
   * @param list<string> $names
   * @return array<string, mixed>
   */
  private static function pageLayouts(array $names): array {
    $layouts = [];
    foreach ($names as $name) {
      try {
        $layouts[$name] = Afreact::getForm()->setName($name)->execute()->single();
      }
      catch (UnauthorizedException) {
        continue;
      }
    }
    return $layouts;
  }

  /**
   * @param list<string> $names
   * @return array<string, mixed>
   */
  private static function bundle(array $names): array {
    $forms = [];
    if ($names !== []) {
      $records = Afform::get()
        ->addSelect('module_name', 'type', ...Afforms::META_FIELDS)
        ->addWhere('name', 'IN', $names)
        ->execute();
      foreach ($records as $form) {
        $name = Afforms::field($form, 'name');
        $forms[$name] = [
          'module' => Afforms::field($form, 'module_name'),
          // Afform titles are optional.
          'title' => Record::string($form, 'title'),
          'type' => Afforms::field($form, 'type'),
          'autosave_draft' => is_array($form) && !empty($form['autosave_draft']),
          'meta' => is_array($form) ? Afforms::metaFrom($name, $form) : Afforms::meta($name),
        ];
      }
    }
    $modules = array_column($forms, 'module');
    sort($modules);
    $embedded = Afforms::cached('bundle_' . implode(',', $modules), static fn (): array => Afforms::withBlocks(
      $modules,
    ));
    return [
      // Core reads an empty module list as every module.
      'url' => $embedded
        ? Afforms::assetBuilder()->getUrl('angular-modules.json', ['modules' => implode(',', array_keys($embedded))])
        : NULL,
      'forms' => $forms,
      'blocks' => array_flip(array_filter($embedded)),
      'attributeTypes' => AttributeSchema::cached(),
    ];
  }

}
