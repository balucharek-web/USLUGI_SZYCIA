<?php
session_start(); // potrzebne do użycia $_SESSION
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

// Sprawdzenie czy sklep_id jest ustawione w sesji
if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    echo json_encode(["success" => false, "error" => "Brak wybranego sklepu"]);
    exit;
}
$sklep_id = intval($_SESSION['sklep_id']);

// Sprawdzenie ID zasłony
if (!isset($_POST['id'])) {
    http_response_code(400);
    echo json_encode(["success" => false, "error" => "Brak ID zasłony"]);
    exit;
}
$id = intval($_POST['id']);

// Przygotowanie zapytania z uwzględnieniem sklepu
$stmt = $pdo->prepare("DELETE FROM zaslony WHERE id = ? AND sklep_id = ?");
$stmt->execute([$id, $sklep_id]);

if ($stmt->rowCount() > 0) {
    echo json_encode(["success" => true]);
} else {
    echo json_encode(["success" => false, "error" => "Nie znaleziono zasłony w tym sklepie lub już została usunięta"]);
}
?>
