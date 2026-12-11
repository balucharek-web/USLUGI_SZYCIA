<?php
header('Content-Type: application/json; charset=utf-8');
require __DIR__ . '/db.php';

session_start();
if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Brak dostępu']);
    exit;
}

function normalizeAndMigrateFormula($wzor) {
    $wzor = (string)$wzor;
    $wzor = trim($wzor);
    $wzor = preg_replace('/;+\s*$/u', '', $wzor);
    $wzor = preg_replace('/\r\n|\r|\n/u', ' ', $wzor);
    $wzor = preg_replace('/\s+/u', ' ', $wzor);
    $wzor = trim($wzor);

    // ilosc -> ilosc_w_paczce
    $wzor = preg_replace('/\bilosc\b/u', 'ilosc_w_paczce', $wzor);

    // (8/1.4) -> kolka_na_metr
    $wzor = preg_replace('/\(\s*8\s*\/\s*1\.4\s*\)/u', 'kolka_na_metr', $wzor);
    $wzor = preg_replace('/\b8\s*\/\s*1\.4\b/u', 'kolka_na_metr', $wzor);

    // /100 -> / cm_na_metr
    $wzor = preg_replace('/\/\s*100\b/u', '/ cm_na_metr', $wzor);

    return $wzor;
}

try {
    $dryRun = isset($_GET['dry_run']) && ($_GET['dry_run'] === '1' || strtolower((string)$_GET['dry_run']) === 'true');

    $rows = safeQuery($pdo, 'SELECT id, wzor FROM wzory_obliczen ORDER BY id')->fetchAll();

    $changed = 0;
    $unchanged = 0;
    $changes = [];

    foreach ($rows as $row) {
        $id = (int)$row['id'];
        $old = (string)$row['wzor'];
        $new = normalizeAndMigrateFormula($old);

        if ($new !== $old) {
            $changed++;
            $changes[] = [
                'id' => $id,
                'old' => $old,
                'new' => $new
            ];

            if (!$dryRun) {
                safeQuery($pdo, 'UPDATE wzory_obliczen SET wzor = ? WHERE id = ?', [$new, $id]);
            }
        } else {
            $unchanged++;
        }
    }

    echo json_encode([
        'success' => true,
        'dry_run' => $dryRun,
        'total' => count($rows),
        'changed' => $changed,
        'unchanged' => $unchanged,
        'changes_preview' => array_slice($changes, 0, 25)
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
