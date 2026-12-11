<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

require_once __DIR__ . '/db.php';

if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  echo json_encode(["success" => false, "error" => "Brak wybranego sklepu"], JSON_UNESCAPED_UNICODE);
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

$allowedFields = ['referencja', 'ean', 'opis', 'cena', 'kolor'];
if (!in_array($field, $allowedFields, true)) {
  http_response_code(400);
  echo json_encode(["success" => false, "error" => "Nieprawidłowe pole"], JSON_UNESCAPED_UNICODE);
  exit;
}

if ($field === 'cena') {
  $value = str_replace(',', '.', $value);
}

if ($field === 'kolor') {
  $raw = trim((string)$value);
  $rawU = mb_strtoupper($raw, 'UTF-8');
  if ($rawU === 'MIX') {
    $value = 'MIX';
  } else {
    $digits = preg_replace('/\D+/', '', $raw);
    $value = $digits === '' ? null : $digits;
  }
}

if ($field === 'ean') {
  $digits = preg_replace('/\D+/', '', (string)$value);
  $value = $digits === '' ? null : $digits;
}

try {
  $stmt = $pdo->prepare("UPDATE nici SET `$field` = ? WHERE id = ? AND sklep_id = ?");
  $stmt->execute([$value, $id, $sklep_id]);
  echo json_encode(["success" => true], JSON_UNESCAPED_UNICODE);
} catch (Exception $e) {
  http_response_code(500);
  echo json_encode(["success" => false, "error" => "Błąd zapisu"], JSON_UNESCAPED_UNICODE);
}
