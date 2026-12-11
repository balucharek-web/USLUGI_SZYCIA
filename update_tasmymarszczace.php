<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

if (!isset($_SESSION['sklep_id'])) {
    echo json_encode(["success" => false, "error" => "Brak ID sklepu w sesji"]);
    exit();
}
$sklep_id = (int)$_SESSION['sklep_id'];

$id    = intval($_POST['id'] ?? 0);
$field = $_POST['field'] ?? '';
$value = $_POST['value'] ?? '';

if ($id <= 0) {
    echo json_encode(["success" => false, "error" => "Nieprawidłowe ID"]);
    exit();
}

$allowedFields = ['referencja', 'ean', 'opis', 'cena', 'rozmiar', 'marszczenie'];
if (!in_array($field, $allowedFields)) {
    echo json_encode(["success" => false, "error" => "Nieprawidłowe pole"]);
    exit();
}

$sql = "UPDATE tasmymarszczce SET `$field` = :value WHERE id = :id AND sklep_id = :sklep_id";
$stmt = $pdo->prepare($sql);
$ok = $stmt->execute([
    'value' => $value,
    'id' => $id,
    'sklep_id' => $sklep_id,
]);

if ($ok && $stmt->rowCount() > 0) {
    echo json_encode(["success" => true]);
} else {
    echo json_encode(["success" => false, "error" => "Brak zmian lub brak dostępu"]);
}
?>
