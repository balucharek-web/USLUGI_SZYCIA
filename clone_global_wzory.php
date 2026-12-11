<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/db.php';

session_start();
if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Brak dostępu']);
    exit;
}

try {
    $dryRun = isset($_GET['dry_run']) && ($_GET['dry_run'] === '1' || strtolower((string)$_GET['dry_run']) === 'true');
    $onlyStoreId = isset($_GET['store_id']) ? (int)$_GET['store_id'] : null;

    // Lista sklepów jak w panelu (bez admina)
    $storesStmt = safeQuery(
        $pdo,
        "SELECT id, numer, nazwa FROM sklepy WHERE role IS NULL OR role <> 'admin' ORDER BY numer ASC"
    );
    $stores = $storesStmt->fetchAll();

    if ($onlyStoreId !== null) {
        $stores = array_values(array_filter($stores, fn($s) => (int)$s['id'] === $onlyStoreId));
    }

    if (!$stores) {
        echo json_encode(['success' => true, 'dry_run' => $dryRun, 'message' => 'Brak sklepów do przetworzenia', 'stores' => []]);
        exit;
    }

    // Pobierz globalne wzory
    $globalStmt = safeQuery($pdo, "SELECT typ, styl, nazwa, wzor FROM wzory_obliczen WHERE sklep_id = 0 ORDER BY typ, styl, nazwa");
    $globals = $globalStmt->fetchAll();

    $report = [];
    $totalInserted = 0;
    $totalSkipped = 0;

    foreach ($stores as $s) {
        $sid = (int)$s['id'];
        if ($sid === 0) continue;

        $inserted = 0;
        $skipped = 0;

        foreach ($globals as $g) {
            $typ = (string)$g['typ'];
            $styl = (string)$g['styl'];
            $nazwa = (string)$g['nazwa'];
            $wzor = (string)$g['wzor'];

            // Czy już istnieje override/rekord dla sklepu o tej samej nazwie?
            $existsStmt = safeQuery(
                $pdo,
                'SELECT 1 FROM wzory_obliczen WHERE sklep_id = ? AND typ = ? AND styl = ? AND nazwa = ? LIMIT 1',
                [$sid, $typ, $styl, $nazwa]
            );
            $exists = (bool)$existsStmt->fetchColumn();

            if ($exists) {
                $skipped++;
                continue;
            }

            if (!$dryRun) {
                addFormula($pdo, $sid, $typ, $styl, $nazwa, $wzor);
            }
            $inserted++;
        }

        $totalInserted += $inserted;
        $totalSkipped += $skipped;

        $report[] = [
            'sklep_id' => $sid,
            'numer' => $s['numer'],
            'nazwa' => $s['nazwa'],
            'inserted' => $inserted,
            'skipped_existing' => $skipped,
        ];
    }

    echo json_encode([
        'success' => true,
        'dry_run' => $dryRun,
        'global_formulas' => count($globals),
        'stores_count' => count($report),
        'total_inserted' => $totalInserted,
        'total_skipped_existing' => $totalSkipped,
        'stores' => $report
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
