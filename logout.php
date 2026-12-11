<?php
declare(strict_types=1);
header('Content-Type: application/json');

// Bezpieczne ustawienia ciasteczek sesji
session_set_cookie_params([
  'lifetime' => 0,
  'path' => '/',
  'secure' => isset($_SERVER['HTTPS']),
  'httponly' => true,
  'samesite' => 'Strict'
]);

session_start();

// Zachowaj sklep_id, jeśli istnieje
$sklepId = $_SESSION['sklep_id'] ?? null;

// Wyczyść wszystkie dane sesji, ale nie niszcz sesji całkowicie
$_SESSION = [];

// Odtwórz sklep_id
if ($sklepId !== null) {
    $_SESSION['sklep_id'] = $sklepId;
}

// Zwrócenie odpowiedzi JSON
echo json_encode([
    'success' => true,
    'message' => 'Wylogowano pomyślnie'
]);
