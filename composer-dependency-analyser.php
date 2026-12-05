<?php

declare(strict_types = 1);

$configuration = require '/opt/civikitchen/toolbelt/lib/composer-deps.php';

// CiviCRM supplies this object to ChangeSet::alterHtml callbacks.
return $configuration->ignoreUnknownClassesRegex('~^phpQueryObject$~');
