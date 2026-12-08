<?php

declare(strict_types=1);

namespace Fc\Admin\Controllers\Frontend;

use Fc\Admin\Services\AddressLookupService;

/**
 * Street suggestions for the Address fields (/address-lookup?q=12+hay+st), from writable/au.jsonl.
 *
 * Session-less: called on every pause in typing. The state this site's visitors mostly live in ranks
 * first. The form's own State is not a hint (Dec 2026): sent as `state`, it filled the whole list with
 * that state's streets, so a State chosen or filled by an earlier pick read as a limit on the search.
 * See AddressLookupService.
 */
final class AddressLookupController extends BaseFrontendController
{
    public function index(): void
    {
        $state = AddressLookupService::stateHintForHost((string) ($_SERVER['HTTP_HOST'] ?? ''));

        $results = AddressLookupService::search((string) $this->request->query('q', ''), $state);

        header('Content-Type: application/json; charset=utf-8');
        // The same words always give the same streets until the data file is rebuilt.
        header('Cache-Control: public, max-age=3600');
        // available: false (no data file on this site) tells the field to stay quiet rather than say "no match" to every word.
        echo json_encode([
            'results'   => $results,
            'available' => is_file(AddressLookupService::dataPath()),
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
