<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * The af-if and afreact-if of one element and its ancestors: it shows while all of them hold.
 * Kept per element, since core's FormDataModel merges the af-if of every field of one name.
 */
final readonly class RowVisibility {

  /**
   * @param list<RowConditionList> $own
   * @param list<array<mixed>> $core
   *   Core's decoded condition lists.
   */
  public function __construct(
    public array $own = [],
    private array $core = [],
  ) {}

  /**
   * @param array<mixed> $node
   */
  public function inside(array $node): self {
    $own = Record::string($node, 'afreact-if');
    $core = CoreExpression::parse(Record::string($node, 'af-if'));
    return new self(
      $own === NULL ? $this->own : [...$this->own, RowConditionList::parse($own)],
      $core === NULL ? $this->core : [...$this->core, $core],
    );
  }

  public function shows(SubmittedValues $submitted, SubmittedRow $row): bool {
    foreach ($this->own as $if) {
      if (!$if->holds($submitted, $row)) {
        return FALSE;
      }
    }
    foreach ($this->core as $conditions) {
      if (!CoreExpression::holds($conditions, $submitted->saved())) {
        return FALSE;
      }
    }
    return TRUE;
  }

}
