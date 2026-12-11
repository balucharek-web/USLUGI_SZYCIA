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
    $q = (string)($_GET['q'] ?? '');
    $q = trim($q);
    // Uwaga: na części hostingów mbstring może być wyłączony, więc nie używamy mb_strlen.
    if (strlen($q) < 2) {
        echo json_encode([], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Zasada wyszukiwania:
    // - jeśli użytkownik wpisze pełną referencję (8 znaków) => dopasowanie dokładne (referencja/EAN)
    // - jeśli wpisze krócej => dopasowanie po początku (prefix) dla referencja/EAN
    // - dodatkowo dla krótszych zapytań: dopasowanie po fragmencie opisu (LIKE '%q%')
    $isExact = (strlen($q) === 8);

    // Pobierz dane tylko dla wybranego sklepu
    $stmt = $pdo->prepare("
        SELECT referencja, opis, ean, cena, rozmiar
        FROM firany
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
        $q,
        $q,
        $isExact ? 1 : 0,
        $q . '%',
        $q . '%',
        '%' . $q . '%',
    ]);

    $firany = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($firany, JSON_UNESCAPED_UNICODE);
    exit;

} catch (Throwable $e) {
    http_response_code(500);
    $debug = (string)($_GET['debug'] ?? '');
    if ($debug === '1') {
        echo json_encode([
            'error' => 'Błąd serwera',
            'details' => $e->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
    } else {
        echo json_encode(['error' => 'Błąd serwera'], JSON_UNESCAPED_UNICODE);
    }
    exit;
}
