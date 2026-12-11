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

$parsePrice = static function (string $raw): float {
  $raw = trim($raw);
  if ($raw === '') return 0.0;
  $raw = str_replace([' ', "\u{00A0}"], '', $raw);
  $raw = str_replace(',', '.', $raw);
  $raw = preg_replace('/[^0-9.\-]/', '', $raw);
  if ($raw === '' || $raw === '.' || $raw === '-' || $raw === '-.') return 0.0;
  return (float)$raw;
};

$toFloatOrNull = static function (string $raw): ?float {
  $raw = trim($raw);
  if ($raw === '') return null;
  $raw = str_replace(',', '.', $raw);
  $raw = preg_replace('/[^0-9.\-]/', '', $raw);
  if ($raw === '' || $raw === '.' || $raw === '-' || $raw === '-.') return null;
  return (float)$raw;
};

$extractRozmiar = static function (string $opis) use ($toFloatOrNull): ?float {
  $opis = trim($opis);
  if ($opis === '') return null;

  // np. 2,5CM / 5CM / 25MM
  if (preg_match('/\b(\d+(?:[\.,]\d+)?)\s*(cm|mm)\b/ui', $opis, $m)) {
    $val = $toFloatOrNull((string)$m[1]);
    if ($val === null) return null;
    $unit = mb_strtolower((string)$m[2], 'UTF-8');
    if ($unit === 'mm') {
      return $val / 10.0;
    }
    return $val;
  }

  return null;
};

$extractMarszczenie = static function (string $opis) use ($toFloatOrNull): ?float {
  $opis = trim($opis);
  if ($opis === '') return null;

  // Format 1:2 / 1:2,5 / 1:1,5 -> bierzemy to po ':'
  if (preg_match('/\b1\s*:\s*(\d+(?:[\.,]\d+)?)\b/u', $opis, $m)) {
    return $toFloatOrNull((string)$m[1]);
  }

  // Format procentowy: 200% / 250% / 150%
  if (preg_match('/\b(\d{3})\s*%\b/u', $opis, $m)) {
    $p = (int)$m[1];
    if ($p > 0) return $p / 100.0;
  }

  // Format bez %: 200 / 150 / 250 (w opisach często oznacza 200%)
  if (preg_match('/\b(\d{3})\b/u', $opis, $m)) {
    $p = (int)$m[1];
    // sensowne wartości marszczenia w tym zapisie to zwykle 150/200/250/300
    if (in_array($p, [100, 120, 130, 140, 150, 160, 170, 180, 190, 200, 220, 230, 240, 250, 260, 270, 280, 290, 300], true)) {
      return $p / 100.0;
    }
  }

  return null;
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

    $eanRaw = trim($get($row, $colIndex, 'kod EAN'));
    $ean = null;
    if ($eanRaw !== '') {
      $eanDigits = preg_replace('/\D/', '', $eanRaw);
      if ($eanDigits !== '') {
        $ean = $eanDigits; // bigint może przekroczyć zakres int w PHP
      }
    }

    $opis = trim($get($row, $colIndex, 'Opis'));
    $cena = $parsePrice($get($row, $colIndex, 'CS zł'));

    $rozmiar = $extractRozmiar($opis);
    $marszczenie = $extractMarszczenie($opis);

    $stmt = $pdo->prepare('SELECT id FROM tasmymarszczce WHERE sklep_id = ? AND referencja = ? LIMIT 1');
    $stmt->execute([$sklepId, $referencja]);
    $existingId = $stmt->fetchColumn();

    if ($existingId) {
      $stmt = $pdo->prepare('UPDATE tasmymarszczce SET ean = ?, opis = ?, cena = ?, rozmiar = ?, marszczenie = ? WHERE id = ? AND sklep_id = ?');
      $stmt->execute([$ean, $opis, $cena, $rozmiar, $marszczenie, (int)$existingId, $sklepId]);
      $updated++;
    } else {
      $stmt = $pdo->prepare('INSERT INTO tasmymarszczce (sklep_id, referencja, ean, opis, cena, rozmiar, marszczenie) VALUES (?, ?, ?, ?, ?, ?, ?)');
      $stmt->execute([$sklepId, $referencja, $ean, $opis, $cena, $rozmiar, $marszczenie]);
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
