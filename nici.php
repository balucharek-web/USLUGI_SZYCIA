<?php
session_start();

if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    exit(json_encode(['success' => false, 'message' => 'Brak wybranego sklepu']));
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

// Dodawanie nowego produktu
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_new'])) {
    header('Content-Type: application/json; charset=utf-8');

    $referencja = $_POST['referencja'] ?? '';
    $ean        = $_POST['ean'] ?? '';
    $opis       = $_POST['opis'] ?? '';
    $cenaRaw    = $_POST['cena'] ?? '';
    $kolorRaw   = $_POST['kolor'] ?? '';

    $referencja = trim((string)$referencja);
    $ean = trim((string)$ean);
    $opis = trim((string)$opis);
    $cena = (float)str_replace(',', '.', (string)$cenaRaw);
    $kolorRawStr = trim((string)$kolorRaw);
    $kolorRawU = mb_strtoupper($kolorRawStr, 'UTF-8');
    if ($kolorRawU === 'MIX') {
        $kolor = 'MIX';
    } else {
        $kolorDigits = preg_replace('/\D+/', '', $kolorRawStr);
        $kolor = $kolorDigits === '' ? null : $kolorDigits;
    }

    try {
        // Upsert po (sklep_id, referencja)
        $stmt = $pdo->prepare('SELECT id FROM nici WHERE sklep_id = ? AND referencja = ? LIMIT 1');
        $stmt->execute([$sklepId, $referencja]);
        $existingId = $stmt->fetchColumn();

        if ($existingId) {
            $upd = $pdo->prepare('UPDATE nici SET ean = ?, opis = ?, cena = ?, kolor = ? WHERE id = ? AND sklep_id = ?');
            $ok = $upd->execute([$ean, $opis, $cena, $kolor, (int)$existingId, $sklepId]);
            echo json_encode([
                'success' => (bool)$ok,
                'id' => (int)$existingId,
                'updated' => true,
                'inserted' => false,
            ], JSON_UNESCAPED_UNICODE);
        } else {
            $ins = $pdo->prepare('INSERT INTO nici (sklep_id, referencja, ean, opis, cena, kolor) VALUES (?, ?, ?, ?, ?, ?)');
            $ok = $ins->execute([$sklepId, $referencja, $ean, $opis, $cena, $kolor]);
            echo json_encode([
                'success' => (bool)$ok,
                'id' => (int)$pdo->lastInsertId(),
                'updated' => false,
                'inserted' => true,
            ], JSON_UNESCAPED_UNICODE);
        }
    } catch (Exception $e) {
        error_log('NICI add_new error: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Błąd przy zapisie',
            'error' => $e->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

header('Content-Type: text/html; charset=utf-8');

try {
    $stmt = $pdo->prepare("SELECT id, referencja, ean, opis, cena, kolor FROM nici WHERE sklep_id = ? ORDER BY id DESC");
    $stmt->execute([$sklepId]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
} catch (Exception $e) {
    error_log('NICI list error: ' . $e->getMessage());
    http_response_code(500);
    echo '<div style="padding:12px; border:1px solid #b91c1c; background:#fee2e2; color:#7f1d1d; border-radius:8px;">';
    echo '<strong>Błąd ładowania NICI</strong><br/>';
    echo htmlspecialchars($e->getMessage(), ENT_QUOTES, 'UTF-8');
    echo '</div>';
    exit;
}
?>

<div data-module-version="nici_panel:ean_v1" style="display:none"></div>

<div style="margin-bottom: 20px;">
    <input type="text" id="searchInput" placeholder="Szukaj po referencji lub opisie..." />
    <button id="addProductBtn">Dodaj nici</button>
    <button id="openImportCsvModalBtn" style="margin-left:10px;">Dodaj nici z pliku</button>
</div>

<div id="addProductModal" class="modal" style="display:none;">
    <div class="modal-content">
        <h3>Dodaj nowy produkt</h3>
        <input type="text" id="new_referencja" placeholder="Referencja" />
        <input type="text" id="new_ean" placeholder="EAN" />
        <input type="text" id="new_opis" placeholder="Opis" />
        <input type="text" id="new_cena" placeholder="Cena" />
        <input type="text" id="new_kolor" placeholder="Kolor (liczbowy)" />
        <button class="save-btn">Zapisz</button>
        <button class="close-btn">Anuluj</button>
    </div>
</div>
<div id="overlay" style="display:none;"></div>

<div id="importCsvModal" style="display:none;">
    <h3>Import nici z CSV</h3>
    <input type="file" id="importCsvInput" accept=".csv">
    <div style="margin-top:12px; display:flex; gap:10px; justify-content:flex-end;">
        <button id="importCsvBtn">Importuj</button>
        <button id="closeImportCsvModalBtn">Anuluj</button>
    </div>
</div>

<div id="produkty" style="display: flex; flex-direction: column; gap: 10px;">
<?php foreach ($rows as $row): ?>
    <div class="produkt-row">
        <input type="text" class="referencja" value="<?= htmlspecialchars($row['referencja'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="referencja" />
        <input type="text" class="ean" value="<?= htmlspecialchars((string)($row['ean'] ?? ''), ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="ean" />
        <input type="text" class="opis" value="<?= htmlspecialchars($row['opis'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="opis" />
        <input type="text" class="cena" value="<?= htmlspecialchars($row['cena'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="cena" />
        <input type="text" class="kolor" value="<?= htmlspecialchars((string)($row['kolor'] ?? ''), ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="kolor" />
        <button class="delete-btn" data-id="<?= (int)$row['id'] ?>" title="Usuń">🗑️</button>
    </div>
<?php endforeach; ?>
</div>

<script src="nici.js"></script>
