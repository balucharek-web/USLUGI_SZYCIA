<?php

$cli = (PHP_SAPI === 'cli');
if (!$cli) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo "Forbidden";
    exit;
}

$baseDir = realpath(__DIR__ . '/..');
if ($baseDir === false) {
    fwrite(STDERR, "Cannot resolve base directory\n");
    exit(1);
}

$projectsRoot = $baseDir . DIRECTORY_SEPARATOR . 'projekty';
if (!is_dir($projectsRoot)) {
    echo "OK: no projects directory\n";
    exit(0);
}

$rrmdir = function (string $dir) use (&$rrmdir): void {
    if (!is_dir($dir)) return;
    $it = new FilesystemIterator($dir, FilesystemIterator::SKIP_DOTS);
    foreach ($it as $fileInfo) {
        $path = $fileInfo->getPathname();
        if ($fileInfo->isDir() && !$fileInfo->isLink()) {
            $rrmdir($path);
        } else {
            @unlink($path);
        }
    }
    @rmdir($dir);
};

$cutoff = strtotime('-6 months');
$deleted = 0;
$scanned = 0;

$storeIt = new DirectoryIterator($projectsRoot);
foreach ($storeIt as $storeInfo) {
    if ($storeInfo->isDot() || !$storeInfo->isDir()) continue;

    $storeDir = $storeInfo->getPathname();

    $projIt = new DirectoryIterator($storeDir);
    foreach ($projIt as $projInfo) {
        if ($projInfo->isDot() || !$projInfo->isDir()) continue;
        $scanned++;

        $projDir = $projInfo->getPathname();
        $indexPath = $projDir . DIRECTORY_SEPARATOR . 'index.html';
        $jsonPath = $projDir . DIRECTORY_SEPARATOR . 'projekt.json';
        if (!is_file($indexPath)) continue;

        $createdTs = null;
        if (is_file($jsonPath)) {
            $json = @file_get_contents($jsonPath);
            $decoded = is_string($json) ? json_decode($json, true) : null;
            if (is_array($decoded) && !empty($decoded['created_at'])) {
                $ts = strtotime((string)$decoded['created_at']);
                if ($ts !== false) $createdTs = $ts;
            }
        }

        if ($createdTs === null) {
            $stat = @stat($indexPath);
            if (is_array($stat) && isset($stat['mtime'])) {
                $createdTs = (int)$stat['mtime'];
            }
        }

        if (is_int($createdTs) && $createdTs > 0 && $createdTs < $cutoff) {
            $rrmdir($projDir);
            $deleted++;
        }
    }
}

echo "OK: scanned={$scanned} deleted={$deleted}\n";
exit(0);
