<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

try {
    require_once __DIR__ . '/db.php';

    // Sprawdź czy jest wybrany sklep
    if (!isset($_SESSION['sklep_id'])) {
        http_response_code(403);
        echo json_encode(['error' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sklepId = (int) $_SESSION['sklep_id'];
    $query = (string)($_GET['q'] ?? '');
    $query = trim($query);

    if (strlen($query) < 2) {
        echo json_encode([]);
        exit;
    }

    // Zasada wyszukiwania:
    // - jeśli użytkownik wpisze pełną referencję (8 znaków) => dopasowanie dokładne (referencja/EAN)
    // - jeśli wpisze krócej => dopasowanie po początku (prefix) dla referencja/EAN
    // - dodatkowo dla krótszych zapytań: dopasowanie po fragmencie opisu (LIKE '%query%')
    $isExact = (strlen($query) === 8);

    // Pobierz dane tylko dla wybranego sklepu
    $stmt = $pdo->prepare("
        SELECT referencja, opis, ean, cena, rozmiar
        FROM zaslony
        WHERE sklep_id = ?
          AND (
            (? = 1 AND (referencja = ? OR ean = ?))
            OR
            (? = 0 AND (referencja LIKE ? OR ean LIKE ? OR opis LIKE ?))
          )
        ORDER BY opis ASC
        LIMIT 20
    ");
    $stmt->execute([
        $sklepId,
        $isExact ? 1 : 0,
        $query,
        $query,
        $isExact ? 1 : 0,
        $query . '%',
        $query . '%',
        '%' . $query . '%',
    ]);

    $results = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($results, JSON_UNESCAPED_UNICODE);

} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Błąd połączenia z bazą'], JSON_UNESCAPED_UNICODE);
}
