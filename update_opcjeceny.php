<?php
header('Content-Type: application/json; charset=utf-8');

session_start();
if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  echo json_encode(["success" => false, "error" => "Brak wybranego sklepu"], JSON_UNESCAPED_UNICODE);
  exit;
}
$sklep_id = (int)$_SESSION['sklep_id'];
$isAdmin = isset($_SESSION['role']) && $_SESSION['role'] === 'admin';

require_once __DIR__ . '/db.php';

$id = (int)($_POST['id'] ?? 0);
$field = (string)($_POST['field'] ?? '');
$value = (string)($_POST['value'] ?? '');

if ($id <= 0 || $field === '') {
  http_response_code(400);
  echo json_encode(["success" => false, "error" => "Brak danych"], JSON_UNESCAPED_UNICODE);
  exit;
}

$allowed_fields = ['referencja', 'nazwa', 'cena'];

if (!in_array($field, $allowed_fields)) {
    http_response_code(400);
    echo json_encode(["success" => false, "error" => "Nieprawidłowe pole"], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($field === 'nazwa' && !$isAdmin) {
    http_response_code(403);
    echo json_encode(["success" => false, "error" => "Brak uprawnień do zmiany nazwy"], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    if ($field === 'cena') {
        $valueNum = (float)str_replace(',', '.', $value);
        $stmt = $pdo->prepare("UPDATE opcjeceny SET cena = ? WHERE id = ? AND sklep_id = ?");
        $stmt->execute([$valueNum, $id, $sklep_id]);
    } else {
        $stmt = $pdo->prepare("UPDATE opcjeceny SET `$field` = ? WHERE id = ? AND sklep_id = ?");
        $stmt->execute([$value, $id, $sklep_id]);
    }

    echo json_encode(["success" => true], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(["success" => false, "error" => "Błąd zapisu"], JSON_UNESCAPED_UNICODE);
}
