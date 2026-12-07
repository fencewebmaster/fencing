<?php

declare(strict_types=1);

namespace Fc\Admin\Presenters;

use Fc\Admin\Helpers\FormatHelper;
use Fc\Admin\Services\BackupService;

/**
 * The Backups dialog's list, shared by System Products, Store Products and Fence Styles: each
 * page's own presenter names its bucket, its files and what a copy's reason reads as.
 */
final class BackupPresenter
{
    /**
     * Every copy in $bucket, newest first; with $of (a file name such as products.csv), that file's
     * copies only. `time` is a Unix time; the dialog prints it in the viewer's own time zone.
     * `target` is the file a copy would be put back as. `matches` marks every copy that holds what
     * its file holds now, which Restore would not change; `current` only the newest of them, so a
     * file never shows two copies as Current.
     *
     * @param array<string, string> $labels a copy's reason => the row's tag ('' for none)
     * @param callable(string): bool $holdsLive a copy's path => whether it holds what is on disk now
     * @param callable(string): string $downloadName a copy's name => its save-as name
     * @return array{ok:bool,folder:string,writable:bool,files:list<array{name:string,target:string,label:string,current:bool,matches:bool,time:int,sizeLabel:string,downloadName:string}>}
     */
    public static function payload(
        string $bucket,
        array $labels,
        callable $holdsLive,
        callable $downloadName,
        ?string $of = null
    ): array {
        $files = [];
        $currentShown = [];
        foreach (BackupService::files($bucket, $of) as $file) {
            $target = $file['source'];
            $matches = $holdsLive(BackupService::path($bucket, $file['name']));
            $files[] = [
                'name'         => $file['name'],
                'target'       => $target,
                'label'        => $labels[$file['reason']] ?? 'Backup',
                'current'      => $matches && empty($currentShown[$target]),
                'matches'      => $matches,
                'time'         => $file['time'],
                'sizeLabel'    => FormatHelper::bytes($file['size']),
                'downloadName' => $downloadName($file['name']),
            ];
            $currentShown[$target] = !empty($currentShown[$target]) || $matches;
        }

        return [
            'ok'       => true,
            'folder'   => BackupService::label($bucket),
            'writable' => BackupService::isWritable($bucket),
            'files'    => $files,
        ];
    }
}
