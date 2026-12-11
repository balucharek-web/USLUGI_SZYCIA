<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

// Sprawdzenie czy sklep_id jest ustawione
if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    echo json_encode(["success" => false, "error" => "Brak wybranego sklepu"]);
    exit;
}
$sklep_id = intval($_SESSION['sklep_id']);

if (!isset($_POST['id'])) {
    http_response_code(400);
    echo json_encode(["success" => false, "error" => "Brak ID firany"]);
    exit;
}
$id = intval($_POST['id']);

// Usuwamy tylko jeśli produkt należy do wybranego sklepu
$stmt = $pdo->prepare("DELETE FROM firany WHERE id = ? AND sklep_id = ?");
$stmt->execute([$id, $sklep_id]);

if ($stmt->rowCount() > 0) {
    echo json_encode(["success" => true]);
} else {
    echo json_encode(["success" => false, "error" => "Nie znaleziono produktu do usunięcia w tym sklepie."]); 
}
?>
