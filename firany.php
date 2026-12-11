<?php
session_start();
if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    exit(json_encode(['success' => false, 'message' => 'Brak wybranego sklepu']));
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

// Dodawanie nowej firany
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_new'])) {
    header('Content-Type: application/json; charset=utf-8');
    $referencja = $_POST['referencja'] ?? '';
    $ean        = $_POST['ean'] ?? '';
    $opis       = $_POST['opis'] ?? '';
    $rozmiar    = $_POST['rozmiar'] ?? '';
    $cena       = (float)($_POST['cena'] ?? 0);

    $stmt = $pdo->prepare(
        "INSERT INTO firany (referencja, ean, opis, rozmiar, cena, sklep_id) VALUES (?, ?, ?, ?, ?, ?)"
    );

    if ($stmt->execute([$referencja, $ean, $opis, $rozmiar, $cena, $sklepId])) {
        echo json_encode([
            'success' => true,
            'message' => "Dodano nową firanę: $referencja",
            'id'      => (int)$pdo->lastInsertId()
        ]);
    } else {
        echo json_encode([
            'success' => false,
            'message' => "Błąd przy zapisie"
        ]);
    }
    exit;
}

header('Content-Type: text/html; charset=utf-8');

// Pobranie listy firan dla aktualnego sklepu
$stmt = $pdo->prepare("SELECT id, referencja, ean, opis, rozmiar, cena FROM firany WHERE sklep_id = ? ORDER BY id DESC");
$stmt->execute([$sklepId]);
$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

echo '<div style="margin-bottom: 20px;">
        <input type="text" id="searchInput" placeholder="Szukaj po referencji, opisie lub EAN...">
        <button id="addProductBtn">Dodaj firanę</button>
        <button id="openImportCsvModalBtn" style="margin-left:10px;">Dodaj firany z pliku</button>
      </div>';

echo '<div id="firanyList" style="display: flex; flex-direction: column; gap: 10px;">';

if (!empty($rows)) {
    foreach ($rows as $row) {
        echo "
        <div class='produkt-row'>
            <input type='text' class='referencja' value='" . htmlspecialchars($row['referencja']) . "' data-id='{$row['id']}' data-field='referencja' />
            <input type='text' class='ean' value='" . htmlspecialchars($row['ean']) . "' data-id='{$row['id']}' data-field='ean' />
            <input type='text' class='opis' value='" . htmlspecialchars($row['opis']) . "' data-id='{$row['id']}' data-field='opis' />
            <input type='text' class='rozmiar' value='" . htmlspecialchars($row['rozmiar']) . "' data-id='{$row['id']}' data-field='rozmiar' />
            <input type='text' class='cena' value='" . htmlspecialchars($row['cena']) . "' data-id='{$row['id']}' data-field='cena' />
            <button class='delete-btn' data-id='{$row['id']}' title='Usuń'>🗑️</button>
        </div>
        ";
    }
} else {
    echo "<p style='margin:0; padding:10px; color:#6b7280;'>Brak danych w tabeli firany.</p>";
}

echo '</div>';
?>

<!-- MODAL -->
<div id="overlay"></div>
<div id="addProductModal">
    <h3>Dodaj nową firanę</h3>
    <input type="text" id="new_referencja" placeholder="Referencja">
    <input type="text" id="new_ean" placeholder="EAN">
    <input type="text" id="new_opis" placeholder="Opis">
    <input type="text" id="new_rozmiar" placeholder="Rozmiar">
    <input type="text" id="new_cena" placeholder="Cena">
    <button class="save-btn">Zapisz</button>
    <button class="close-btn">Anuluj</button>
</div>

<div id="importCsvModal" style="display:none;">
    <h3>Import firan z CSV</h3>
    <input type="file" id="importCsvInput" accept=".csv">
    <div style="margin-top:12px; display:flex; gap:10px; justify-content:flex-end;">
        <button id="importCsvBtn">Importuj</button>
        <button id="closeImportCsvModalBtn">Anuluj</button>
    </div>
</div>
