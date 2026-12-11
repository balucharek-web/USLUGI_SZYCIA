<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    echo json_encode(["error" => "Brak wybranego sklepu"], JSON_UNESCAPED_UNICODE);
    exit;
}

$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

try {
    $stmt = $pdo->prepare("SELECT id, nazwa, referencja, cena FROM opcjeceny WHERE sklep_id = ?");
    $stmt->execute([$sklepId]);
    $data = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode(["error" => "Błąd pobierania danych"], JSON_UNESCAPED_UNICODE);
}
