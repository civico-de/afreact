<?php

declare(strict_types = 1);

namespace Civi\Api4\Action\Afreact;

use Civi\Afreact\Record;
use Civi\Api4\Generic\AbstractAction;
use Civi\Api4\Generic\Result;
use Civi\Api4\SavedSearch;

/**
 * Saves the SearchKit editor's definitions and its display plugins' changes together.
 */
class SaveSearch extends AbstractAction {

  /**
   * @return array<mixed>
   */
  public function getPermissions(): array {
    return SavedSearch::save()->getPermissions();
  }

  public function execute(): Result {
    $transaction = new \CRM_Core_Transaction(TRUE);
    try {
      $result = parent::execute();
      $saved = Record::array($result->first(), 'saved');
      if (empty($saved['id'])) {
        throw new \CRM_Core_Exception('The search was not saved.');
      }
    }
    catch (\Throwable $e) {
      $transaction->rollback()->commit();
      throw $e;
    }
    $transaction->commit();
    return $result;
  }

  public function _run(Result $result): void {
    $saved = Record::array($this->getChain(), 'saved');
    if (($saved[0] ?? NULL) !== 'SavedSearch' || ($saved[1] ?? NULL) !== 'save') {
      throw new \CRM_Core_Exception('The search editor requires a SavedSearch.save call.');
    }
    // Core runs the editor's chained actions once for this row with the caller's permissions.
    $result[] = [];
  }

}
