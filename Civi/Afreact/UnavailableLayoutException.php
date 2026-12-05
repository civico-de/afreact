<?php

declare(strict_types = 1);

namespace Civi\Afreact;

/**
 * An individual Afform layout cannot be assembled from the registered partials.
 */
final class UnavailableLayoutException extends \CRM_Core_Exception {}
