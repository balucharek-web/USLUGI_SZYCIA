<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

try {
    require_once __DIR__ . '/db.php';

    // Sprawdź czy w sesji jest sklep_id
    if (!isset($_SESSION['sklep_id'])) {
        http_response_code(403);
        echo json_encode(['error' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sklepId = (int) $_SESSION['sklep_id'];

    // Pobierz dane tylko dla wybranego sklepu
    $stmt = $pdo->prepare(
        "SELECT referencja, ean, opis, cena, ilosc, kolor FROM kolkadozaslon WHERE sklep_id = ? ORDER BY opis ASC"
    );
    $stmt->execute([$sklepId]);

    $kolki = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($kolki, JSON_UNESCAPED_UNICODE);

} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Błąd połączenia z bazą danych'], JSON_UNESCAPED_UNICODE);
}
