<?php
session_start();
if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    exit(json_encode(['success' => false, 'message' => 'Brak wybranego sklepu']));
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

// Obsługa AJAX dodania nowego produktu
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_new'])) {
    header('Content-Type: application/json; charset=utf-8');
    $referencja = $_POST['referencja'] ?? '';
    $ean        = $_POST['ean'] ?? '';
    $opis       = $_POST['opis'] ?? '';
    $cena       = $_POST['cena'] ?? '';
    $ilosc      = $_POST['ilosc'] ?? '';
    $kolor      = $_POST['kolor'] ?? '';

    $stmt = $pdo->prepare(
        "INSERT INTO kolkadozaslon (referencja, ean, opis, cena, ilosc, kolor, sklep_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );

    try {
        $ok = $stmt->execute([$referencja, $ean, $opis, $cena, $ilosc, $kolor, $sklepId]);
        echo json_encode([
            'success' => (bool)$ok,
            'id' => (int)$pdo->lastInsertId(),
        ], JSON_UNESCAPED_UNICODE);
    } catch (Exception $e) {
        echo json_encode([
            'success' => false,
            'message' => 'Błąd przy zapisie',
        ], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

// Pobranie listy produktów dla aktualnego sklepu
header('Content-Type: text/html; charset=utf-8');
$stmt = $pdo->prepare("SELECT id, referencja, ean, opis, cena, ilosc, kolor FROM kolkadozaslon WHERE sklep_id = ? ORDER BY id DESC");
$stmt->execute([$sklepId]);
$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
?>

<!-- UI -->
<div style="margin-bottom: 20px;">
    <input type="text" id="searchInput" placeholder="Szukaj po referencji, opisie lub EAN..." />
    <button id="addProductBtn">Dodaj kółka</button>
    <button id="openImportCsvModalBtn" style="margin-left:10px;">Dodaj kółka z pliku</button>
</div>

<!-- MODAL -->
<div id="addProductModal" class="modal" style="display:none;">
    <div class="modal-content">
        <h3>Dodaj nowy produkt</h3>
        <input type="text" id="new_referencja" placeholder="Referencja" />
        <input type="text" id="new_ean" placeholder="EAN" />
        <input type="text" id="new_opis" placeholder="Opis" />
        <input type="text" id="new_cena" placeholder="Cena" />
        <input type="text" id="new_ilosc" placeholder="Ilość" />
        <input type="text" id="new_kolor" placeholder="Kolor" />
        <button class="save-btn">Zapisz</button>
        <button class="close-btn">Anuluj</button>
    </div>
</div>
<div id="overlay" style="display:none;"></div>

<div id="importCsvModal" style="display:none;">
    <h3>Import kółek z CSV</h3>
    <input type="file" id="importCsvInput" accept=".csv">
    <div style="margin-top:12px; display:flex; gap:10px; justify-content:flex-end;">
        <button id="importCsvBtn">Importuj</button>
        <button id="closeImportCsvModalBtn">Anuluj</button>
    </div>
</div>

<!-- Lista produktów -->
<div id="produkty" style="display: flex; flex-direction: column; gap: 10px;">
<?php foreach ($rows as $row): ?>
    <div class="produkt-row">
        <input type="text" class="referencja" value="<?= htmlspecialchars($row['referencja'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= $row['id'] ?>" data-field="referencja" />
        <input type="text" class="ean" value="<?= htmlspecialchars($row['ean'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= $row['id'] ?>" data-field="ean" />
        <input type="text" class="opis" value="<?= htmlspecialchars($row['opis'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= $row['id'] ?>" data-field="opis" />
        <input type="text" class="cena" value="<?= htmlspecialchars($row['cena'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= $row['id'] ?>" data-field="cena" />
        <input type="text" class="ilosc" value="<?= htmlspecialchars($row['ilosc'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= $row['id'] ?>" data-field="ilosc" />
        <input type="text" class="kolor" value="<?= htmlspecialchars($row['kolor'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= $row['id'] ?>" data-field="kolor" />
        <button class="delete-btn" data-id="<?= $row['id'] ?>" title="Usuń">🗑️</button>
    </div>
<?php endforeach; ?>
</div>

<script src="kolka.js"></script>
