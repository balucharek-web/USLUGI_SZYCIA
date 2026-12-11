<?php
session_start();
if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  exit("Brak wybranego sklepu");
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

// Dodawanie
if (isset($_POST['add_new'])) {
  header('Content-Type: application/json; charset=utf-8');
  $referencja = $_POST['referencja'] ?? '';
  $ean = $_POST['ean'] ?? '';
  $opis = $_POST['opis'] ?? '';
  $cena = $_POST['cena'] ?? '';
  $rozmiar = $_POST['rozmiar'] ?? '';
  $marszczenie = $_POST['marszczenie'] ?? '';

  $stmt = $pdo->prepare("INSERT INTO tasmymarszczce (referencja, ean, opis, cena, rozmiar, marszczenie, sklep_id) VALUES (?, ?, ?, ?, ?, ?, ?)");
  $success = $stmt->execute([$referencja, $ean, $opis, $cena, $rozmiar, $marszczenie, $sklepId]);
  echo json_encode(["success" => (bool)$success]);
  exit();
}

header('Content-Type: text/html; charset=utf-8');

$stmt = $pdo->prepare("SELECT id, referencja, ean, opis, cena, rozmiar, marszczenie FROM tasmymarszczce WHERE sklep_id = ? ORDER BY id DESC");
$stmt->execute([$sklepId]);
$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);


?>

<div style="margin-bottom: 20px;">
  <input type="text" id="searchInput" placeholder="Szukaj po referencji, opisie lub EAN...">
  <button id="addProductBtn">Dodaj taśmę</button>
  <button id="openImportCsvModalBtn" style="margin-left:10px;">Dodaj taśmy z pliku</button>
</div>

<!-- MODAL -->
<div id="addProductModal" class="modal">
  <div class="modal-content">
    <h3>Dodaj nowy produkt</h3>
    <input type="text" id="new_referencja" placeholder="Referencja">
    <input type="text" id="new_ean" placeholder="EAN">
    <input type="text" id="new_opis" placeholder="Opis">
    <input type="text" id="new_cena" placeholder="Cena">
    <input type="text" id="new_rozmiar" placeholder="Rozmiar">
    <input type="text" id="new_marszczenie" placeholder="Marszczenie">
    <button class="save-btn">Zapisz</button>
    <button class="close-btn">Anuluj</button>
  </div>
</div>
<div id="overlay"></div>

<div id="importCsvModal" style="display:none;">
  <h3>Import taśm z CSV</h3>
  <input type="file" id="importCsvInput" accept=".csv">
  <div style="margin-top:12px; display:flex; gap:10px; justify-content:flex-end;">
    <button id="importCsvBtn">Importuj</button>
    <button id="closeImportCsvModalBtn">Anuluj</button>
  </div>
</div>

<div id="produkty" style="display: flex; flex-direction: column; gap: 10px;">
  <?php foreach ($rows as $row): ?>
    <div class="produkt-row">
      <input type="text" class="referencja" value="<?= htmlspecialchars($row['referencja']) ?>" data-id="<?= $row['id'] ?>" data-field="referencja" />
      <input type="text" class="ean" value="<?= htmlspecialchars($row['ean']) ?>" data-id="<?= $row['id'] ?>" data-field="ean" />
      <input type="text" class="opis" value="<?= htmlspecialchars($row['opis']) ?>" data-id="<?= $row['id'] ?>" data-field="opis" />
      <input type="text" class="cena" value="<?= htmlspecialchars($row['cena']) ?>" data-id="<?= $row['id'] ?>" data-field="cena" />
      <input type="text" class="rozmiar" value="<?= htmlspecialchars($row['rozmiar']) ?>" data-id="<?= $row['id'] ?>" data-field="rozmiar" />
      <input type="text" class="marszczenie" value="<?= htmlspecialchars($row['marszczenie']) ?>" data-id="<?= $row['id'] ?>" data-field="marszczenie" />
      <button class="delete-btn" data-id="<?= $row['id'] ?>" title="Usuń">🗑️</button>
    </div>
  <?php endforeach; ?>
</div>
