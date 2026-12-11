<?php
// opcjeceny.php
ini_set('display_errors', 1);
error_reporting(E_ALL);




session_start();
if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  exit("Brak wybranego sklepu");
}
$sklepId = (int)$_SESSION['sklep_id'];
$isAdmin = isset($_SESSION['role']) && $_SESSION['role'] === 'admin';

require_once __DIR__ . '/db.php';

// obsługa dodawania przez modal (fetch FormData -> JSON response)
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['add_new'])) {
    header('Content-Type: application/json; charset=utf-8');
    $referencja = $_POST['referencja'] ?? '';
    $nazwa = $_POST['nazwa'] ?? '';
    $cena = $_POST['cena'] ?? '';

    try {
        $stmt = $pdo->prepare("INSERT INTO opcjeceny (referencja, nazwa, cena, sklep_id) VALUES (?, ?, ?, ?)");
        $success = $stmt->execute([$referencja, $nazwa, (float)str_replace(',', '.', (string)$cena), $sklepId]);
        echo json_encode(["success" => (bool)$success], JSON_UNESCAPED_UNICODE);
    } catch (Exception $e) {
        http_response_code(500);
        echo json_encode(["success" => false, "message" => "Błąd zapisu"], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

// pobierz listę
header('Content-Type: text/html; charset=utf-8');
$stmt = $pdo->prepare("SELECT id, referencja, nazwa, cena FROM opcjeceny WHERE sklep_id = ? ORDER BY id DESC");
$stmt->execute([$sklepId]);
$rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
?>

<!-- Kontrolki / modal — struktura taka jak w kółkach -->
<div style="margin-bottom: 20px;">
  <input type="text" id="searchInput" placeholder="Szukaj..." />
  <button id="addProductBtn">Dodaj opcję</button>
</div>

<!-- Modal -->
<div id="addProductModal" class="modal" style="display:none;">
  <div class="modal-content">
    <h3>Dodaj nową opcję</h3>
    <input type="text" id="new_referencja" placeholder="Referencja" />
    <input type="text" id="new_nazwa" placeholder="Nazwa" />
    <input type="number" step="0.01" id="new_cena" placeholder="Cena" />
    <button class="save-btn">Zapisz</button>
    <button class="close-btn">Anuluj</button>
  </div>
</div>
<div id="overlay" style="display:none;"></div>

<!-- Lista produktów (renderowane po stronie serwera) -->
<div id="produkty" data-is-admin="<?= $isAdmin ? '1' : '0' ?>" style="display: flex; flex-direction: column; gap: 10px;">
  <?php foreach ($rows as $row): ?>
    <div class="produkt-row">
      <input type="text" class="referencja" value="<?= htmlspecialchars($row['referencja'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="referencja" />
      <input type="text" class="nazwa" value="<?= htmlspecialchars($row['nazwa'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="nazwa" <?= $isAdmin ? '' : 'readonly' ?> />
      <input type="text" class="cena" value="<?= htmlspecialchars($row['cena'], ENT_QUOTES, 'UTF-8') ?>" data-id="<?= (int)$row['id'] ?>" data-field="cena" />
      <button onclick="OpcjeCenyModule.deleteProduct(this)" data-id="<?= $row['id'] ?>">🗑️</button>
    </div>
  <?php endforeach; ?>
</div>

<!-- Nie zapomnij w panelu wczytać opcjeceny.js (loadModule robi to automatycznie) -->
<script src="opcjeceny.js"></script>
