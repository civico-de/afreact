<?php

declare(strict_types = 1);

namespace Civi\Afreact;

use Civi\Afform\Event\AfformSubmitEvent;
use Civi\Core\Service\AutoSubscriber;

/**
 * afreact-disabled on submit (docs/adr/0012-own-condition-attributes.md): a field it disables in a row
 * is not saved there, as core's preprocessDisabledFields treats af-disabled.
 */
final class DisabledRowConditions extends AutoSubscriber {

  public static function getSubscribedEvents(): array {
    // Beside core's preprocessDisabledFields, before any record is saved.
    return ['civi.afform.submit' => ['onSubmit', 150]];
  }

  public static function onSubmit(AfformSubmitEvent $event): void {
    $entity = $event->getEntityName();
    $submitted = SubmittedValues::of($event, $event->getSubmittedValues());
    $records = $event->getRecords();
    foreach (RowConditionFields::of($event->getAfform()) as $field) {
      // Core saves no extra field, so there is nothing to keep out.
      if ($field->at->entity !== $entity || $field->disabled === NULL || $field->value->extra !== NULL) {
        continue;
      }
      foreach ($records as $index => $record) {
        $records[$index] = DisabledFieldRemoval::from(
          $field,
          $field->disabled,
          is_array($record) ? $record : [],
          (int) $index,
          $submitted,
        );
      }
    }
    $event->setRecords($records);
  }

}
