<?php
session_start();

header('Content-Type: application/json; charset=utf-8');

// Sprawdzenie czy sklep_id jest ustawione
if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    echo json_encode(["success" => false, "error" => "Brak wybranego sklepu."], JSON_UNESCAPED_UNICODE);
    exit;
}
$sklep_id = intval($_SESSION['sklep_id']);

require_once __DIR__ . '/db.php';

$id = (int)($_POST['id'] ?? 0);
if ($id <= 0) {
    http_response_code(400);
    echo json_encode(["success" => false, "error" => "Nie podano ID."], JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $stmt = $pdo->prepare("DELETE FROM opcjeceny WHERE id = ? AND sklep_id = ?");
    $stmt->execute([$id, $sklep_id]);
    if ($stmt->rowCount() > 0) {
        echo json_encode(["success" => true], JSON_UNESCAPED_UNICODE);
    } else {
        http_response_code(404);
        echo json_encode(["success" => false, "error" => "Nie znaleziono opcji do usunięcia w tym sklepie."], JSON_UNESCAPED_UNICODE);
    }
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(["success" => false, "error" => "Błąd usuwania"], JSON_UNESCAPED_UNICODE);
}
?>
