<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

try {
    require_once __DIR__ . '/db.php';

    if (!isset($_SESSION['sklep_id'])) {
        http_response_code(403);
        echo json_encode(['error' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sklepId = (int)$_SESSION['sklep_id'];

    $stmt = $pdo->prepare(
        "SELECT id, referencja, ean, opis, cena, kolor FROM nici WHERE sklep_id = ? ORDER BY opis ASC"
    );
    $stmt->execute([$sklepId]);

    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($rows, JSON_UNESCAPED_UNICODE);

} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Błąd połączenia z bazą danych'], JSON_UNESCAPED_UNICODE);
}
