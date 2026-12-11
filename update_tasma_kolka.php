<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

try {
    require_once __DIR__ . '/db.php';

    if (!isset($_SESSION['sklep_id'])) {
        http_response_code(403);
        echo json_encode(["success" => false, "error" => "Brak ID sklepu w sesji"], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $sklep_id = (int)$_SESSION['sklep_id'];

    $id    = (int)($_POST['id'] ?? 0);
    $field = (string)($_POST['field'] ?? '');
    $value = (string)($_POST['value'] ?? '');

    if ($id <= 0 || $field === '') {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Brak danych"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $allowed = ['referencja', 'ean', 'opis', 'cena', 'rozmiar'];
    if (!in_array($field, $allowed)) {
        http_response_code(400);
        echo json_encode(["success" => false, "error" => "Nieprawidłowe pole"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $stmt = $pdo->prepare("UPDATE tasmykolka SET `$field` = ? WHERE id = ? AND sklep_id = ?");
    $stmt->execute([$value, $id, $sklep_id]);
    echo json_encode(["success" => true], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(["success" => false, "error" => $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
?>
