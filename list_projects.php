<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

try {
    if (!isset($_SESSION['sklep_id'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sklepId = (int)$_SESSION['sklep_id'];

    $baseDir = realpath(__DIR__ . '/..');
    if ($baseDir === false) {
        throw new RuntimeException('Nie można ustalić katalogu bazowego');
    }

    $storeDir = $baseDir . DIRECTORY_SEPARATOR . 'projekty' . DIRECTORY_SEPARATOR . $sklepId;
    if (!is_dir($storeDir)) {
        echo json_encode(['success' => true, 'projects' => []], JSON_UNESCAPED_UNICODE);
        exit;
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

    // Auto-cleanup: usuń projekty starsze niż 6 miesięcy
    $cutoff = strtotime('-6 months');

    $folders = [];
    $iterator = new DirectoryIterator($storeDir);
    foreach ($iterator as $fileInfo) {
        if ($fileInfo->isDot() || !$fileInfo->isDir()) continue;
        $folderName = $fileInfo->getFilename();
        $indexPath = $fileInfo->getPathname() . DIRECTORY_SEPARATOR . 'index.html';
        $jsonPath = $fileInfo->getPathname() . DIRECTORY_SEPARATOR . 'projekt.json';

        if (!is_file($indexPath)) continue;

        // Ustal timestamp utworzenia (created_at z JSON lub mtime index.html)
        $createdTs = null;
        if (is_file($jsonPath)) {
            $json = file_get_contents($jsonPath);
            $decoded = json_decode($json, true);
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
            $rrmdir($fileInfo->getPathname());
            continue;
        }

        $meta = [];
        if (is_file($jsonPath)) {
            $json = file_get_contents($jsonPath);
            $decoded = json_decode($json, true);
            if (is_array($decoded)) {
                $meta = $decoded;
            }
        }

        $stat = stat($indexPath);
        $created = isset($meta['created_at']) ? $meta['created_at'] : ($stat ? date('c', $stat['mtime']) : '');

        $baseUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https' : 'http')
            . '://' . ($_SERVER['HTTP_HOST'] ?? '');

        $scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');
        $appRoot = preg_replace('#/backend$#', '', $scriptDir);
        $relativeUrl = $appRoot . '/projekty/' . rawurlencode((string)$sklepId) . '/' . rawurlencode($folderName) . '/index.html';

        $folders[] = [
            'folder' => $folderName,
            'order_number' => $meta['order_number'] ?? '',
            'type' => $meta['type'] ?? '',
            'style' => $meta['style'] ?? '',
            'created' => $created,
            'url' => $baseUrl . $relativeUrl,
            'download_url' => $baseUrl . $relativeUrl . '?download=1',
            'json_url' => $baseUrl . $appRoot . '/projekty/' . rawurlencode((string)$sklepId) . '/' . rawurlencode($folderName) . '/projekt.json',
            'form_data' => $meta['form_data'] ?? null,
        ];
    }

    // Sortuj po dacie utworzenia malejąco (najnowsze na górze)
    usort($folders, function ($a, $b) {
        return strcmp($b['created'], $a['created']);
    });

    echo json_encode(['success' => true, 'projects' => $folders], JSON_UNESCAPED_UNICODE);

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Błąd serwera',
        'details' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
