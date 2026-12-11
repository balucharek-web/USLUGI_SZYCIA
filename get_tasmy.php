<?php
session_start(); 
header('Content-Type: application/json; charset=utf-8');

// Dane logowania do bazy
$host = "localhost";
$db   = "dekoracje";
$user = "abaluch";
$pass = "Dekoracje1";

try {
    $pdo = new PDO("mysql:host=$host;dbname=$db;charset=utf8mb4", $user, $pass);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    // Sprawdź czy w sesji jest sklep_id
    if (!isset($_SESSION['sklep_id'])) {
        echo json_encode(["error" => "Brak wybranego sklepu"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sklepId = (int) $_SESSION['sklep_id'];

    // Pobierz dane tylko dla wybranego sklepu
    $stmt = $pdo->prepare("
        SELECT referencja, opis, ean, cena, rozmiar
        FROM tasmykolka
        WHERE sklep_id = :sklep_id
        ORDER BY opis ASC
    ");
    $stmt->execute(['sklep_id' => $sklepId]);
    $tasmy = $stmt->fetchAll(PDO::FETCH_ASSOC);

    echo json_encode($tasmy, JSON_UNESCAPED_UNICODE);

} catch (PDOException $e) {
    echo json_encode(["error" => "Błąd połączenia z bazą: " . $e->getMessage()], JSON_UNESCAPED_UNICODE);
}
