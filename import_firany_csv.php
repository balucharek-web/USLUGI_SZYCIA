<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  echo json_encode(['success' => false, 'error' => 'Brak wybranego sklepu']);
  exit;
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
  http_response_code(405);
  echo json_encode(['success' => false, 'error' => 'Metoda niedozwolona']);
  exit;
}

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Brak pliku']);
  exit;
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Błąd uploadu pliku']);
  exit;
}

$tmpPath = (string)($file['tmp_name'] ?? '');
if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
  http_response_code(400);
  echo json_encode(['success' => false, 'error' => 'Nieprawidłowy plik']);
  exit;
}

$fh = fopen($tmpPath, 'rb');
if (!$fh) {
  http_response_code(500);
  echo json_encode(['success' => false, 'error' => 'Nie można odczytać pliku']);
  exit;
}

$lineNo = 0;
$header = null;
$colIndex = [];

$inserted = 0;
$updated = 0;
$skipped = 0;
$errors = [];

$normalizeHeader = static function (string $h): string {
  $h = trim($h);
  $h = mb_strtolower($h, 'UTF-8');
  $h = preg_replace('/\s+/', ' ', $h);
  return $h;
};

$extractSize = static function (string $opis): string {
  $opis = trim($opis);
  if ($opis === '') return '0';

  if (preg_match('/\bTK\s*\/\s*MB\s*(\d{2,3})\b/ui', $opis, $m)) {
    return (string)(int)$m[1];
  }
  if (preg_match('/\b(\d{2,3})\s*cm\b/ui', $opis, $m)) {
    return (string)(int)$m[1];
  }
  if (preg_match('/(\d{2,3})\s*$/u', $opis, $m)) {
    return (string)(int)$m[1];
  }

  return '0';
};

$parsePrice = static function (string $raw): float {
  $raw = trim($raw);
  if ($raw === '') return 0.0;
  $raw = str_replace([' ', "\u{00A0}"], '', $raw);
  $raw = str_replace(',', '.', $raw);
  $raw = preg_replace('/[^0-9.\-]/', '', $raw);
  if ($raw === '' || $raw === '.' || $raw === '-' || $raw === '-.') return 0.0;
  return (float)$raw;
};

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

    $ean = trim($get($row, $colIndex, 'kod EAN'));
    $ean = ($ean === '') ? null : $ean;

    $opis = trim($get($row, $colIndex, 'Opis'));
    $rozmiar = $extractSize($opis);
    $cena = $parsePrice($get($row, $colIndex, 'CS zł'));

    $stmt = $pdo->prepare('SELECT id FROM firany WHERE sklep_id = ? AND referencja = ? LIMIT 1');
    $stmt->execute([$sklepId, $referencja]);
    $existingId = $stmt->fetchColumn();

    if ($existingId) {
      $stmt = $pdo->prepare('UPDATE firany SET ean = ?, opis = ?, cena = ?, rozmiar = ? WHERE id = ? AND sklep_id = ?');
      $stmt->execute([$ean, $opis, $cena, $rozmiar, (int)$existingId, $sklepId]);
      $updated++;
    } else {
      $stmt = $pdo->prepare('INSERT INTO firany (sklep_id, referencja, ean, opis, cena, rozmiar) VALUES (?, ?, ?, ?, ?, ?)');
      $stmt->execute([$sklepId, $referencja, $ean, $opis, $cena, $rozmiar]);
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
    'inserted' => $inserted,
    'updated' => $updated,
    'skipped' => $skipped,
    'errors' => $errors,
  ]);

} catch (Exception $e) {
  if ($pdo->inTransaction()) $pdo->rollBack();
  fclose($fh);
  http_response_code(400);
  echo json_encode([
    'success' => false,
    'error' => $e->getMessage(),
    'inserted' => $inserted,
    'updated' => $updated,
    'skipped' => $skipped,
    'errors' => $errors,
  ]);
}
