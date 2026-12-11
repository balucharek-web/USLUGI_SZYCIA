<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
  exit;
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Metoda niedozwolona'], JSON_UNESCAPED_UNICODE);
  exit;
}

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Brak pliku'], JSON_UNESCAPED_UNICODE);
  exit;
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Błąd uploadu pliku'], JSON_UNESCAPED_UNICODE);
  exit;
}

$tmpPath = (string)($file['tmp_name'] ?? '');
if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Nieprawidłowy plik'], JSON_UNESCAPED_UNICODE);
  exit;
}

$fh = fopen($tmpPath, 'rb');
if (!$fh) {
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Nie można odczytać pliku'], JSON_UNESCAPED_UNICODE);
  exit;
}

$normalizeHeader = static function (string $h): string {
  $h = trim($h);
  $h = mb_strtolower($h, 'UTF-8');
  $h = preg_replace('/\s+/', ' ', $h);
  return $h;
};

$parsePrice = static function (string $raw): float {
  $raw = trim($raw);
  if ($raw === '') return 0.0;
  $raw = trim($raw, " \t\n\r\0\x0B\"");
  $raw = str_replace([' ', "\u{00A0}"], '', $raw);
  $raw = str_replace(',', '.', $raw);
  $raw = preg_replace('/[^0-9.\-]/', '', $raw);
  if ($raw === '' || $raw === '.' || $raw === '-' || $raw === '-.') return 0.0;
  return (float)$raw;
};

$extractKolorNumeric = static function (string $opis): ?string {
  $opis = trim($opis);
  if ($opis === '') return null;

  // Specjalny przypadek: MIX
  if (preg_match('/\bMIX\b/ui', $opis)) {
    return 'MIX';
  }

  // Bierzemy ostatni kod koloru będący osobnym "słowem" (3-5 cyfr)
  // Przykłady: "... 838 UNI", "... 799 CZARNY", "... 8067 UNI", "... 7601 UNI"
  // Ważne: NIE złapie "200" z "200M" (bo to nie jest osobne słowo)
  if (preg_match_all('/\b(\d{3,5})\b/u', $opis, $m) && !empty($m[1])) {
    $val = (string)end($m[1]);
    $val = preg_replace('/\D+/', '', $val);
    return $val === '' ? null : $val;
  }
  return null;
};

$lineNo = 0;
$header = null;
$colIndex = [];

$inserted = 0;
$updated = 0;
$skipped = 0;
$errors = [];

try {
  $pdo->beginTransaction();

  while (($row = fgetcsv($fh, 0, ',', '"', '"')) !== false) {
    $lineNo++;

    $allEmpty = true;
    foreach ($row as $v) {
      if (trim((string)$v) !== '') { $allEmpty = false; break; }
    }
    if ($allEmpty) continue;

    if ($header === null) {
      $normalized = array_map(static fn($c) => trim((string)$c), $row);
      $joined = implode('|', $normalized);
      if (stripos($joined, 'Referencja') !== false && stripos($joined, 'Opis') !== false) {
        $header = $normalized;
        foreach ($header as $i => $name) {
          $colIndex[$normalizeHeader((string)$name)] = $i;
        }
      }
      continue;
    }

    $get = static function (array $r, array $idx, string $key) use ($normalizeHeader): string {
      $k = $normalizeHeader($key);
      if (!isset($idx[$k])) return '';
      $i = (int)$idx[$k];
      return isset($r[$i]) ? trim((string)$r[$i]) : '';
    };

    $referencja = trim($get($row, $colIndex, 'Referencja'));
    if ($referencja === '') {
      $skipped++;
      continue;
    }

    $eanRaw = trim($get($row, $colIndex, 'Kod EAN'));
    if ($eanRaw === '') $eanRaw = trim($get($row, $colIndex, 'kod ean'));
    $eanDigits = preg_replace('/\D+/', '', $eanRaw);
    $ean = $eanDigits === '' ? null : $eanDigits;

    $opis = trim($get($row, $colIndex, 'Opis'));

    $kolor = $extractKolorNumeric($opis);

    $priceRaw = $get($row, $colIndex, 'CS PLN');
    if ($priceRaw === '') $priceRaw = $get($row, $colIndex, 'CS zł');
    $cena = $parsePrice($priceRaw);

    $stmt = $pdo->prepare('SELECT id FROM nici WHERE sklep_id = ? AND referencja = ? LIMIT 1');
    $stmt->execute([$sklepId, $referencja]);
    $existingId = $stmt->fetchColumn();

    if ($existingId) {
      $stmt = $pdo->prepare('UPDATE nici SET ean = ?, opis = ?, cena = ?, kolor = ? WHERE id = ? AND sklep_id = ?');
      $stmt->execute([$ean, $opis, $cena, $kolor, (int)$existingId, $sklepId]);
      $updated++;
    } else {
      $stmt = $pdo->prepare('INSERT INTO nici (sklep_id, referencja, ean, opis, cena, kolor) VALUES (?, ?, ?, ?, ?, ?)');
      $stmt->execute([$sklepId, $referencja, $ean, $opis, $cena, $kolor]);
      $inserted++;
    }
  }

  if ($header === null) {
    throw new Exception('Nie znaleziono w pliku wiersza nagłówków (Referencja/Opis)');
  }

  $pdo->commit();
  fclose($fh);

  echo json_encode([
    'success' => true,
    'version' => 'import_nici_csv:ean_v1',
    'inserted' => $inserted,
    'updated' => $updated,
    'skipped' => $skipped,
    'errors' => $errors,
  ], JSON_UNESCAPED_UNICODE);

} catch (Exception $e) {
  if ($pdo->inTransaction()) $pdo->rollBack();
  fclose($fh);
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'version' => 'import_nici_csv:ean_v1',
    'error' => $e->getMessage(),
    'inserted' => $inserted,
    'updated' => $updated,
    'skipped' => $skipped,
    'errors' => $errors,
  ], JSON_UNESCAPED_UNICODE);
}
