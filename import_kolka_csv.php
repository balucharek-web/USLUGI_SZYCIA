<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

if (!isset($_SESSION['sklep_id'])) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
    exit;
}
$sklepId = (int)$_SESSION['sklep_id'];

require_once __DIR__ . '/db.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Dozwolone tylko POST'], JSON_UNESCAPED_UNICODE);
    exit;
}

if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Brak pliku'], JSON_UNESCAPED_UNICODE);
    exit;
}

$file = $_FILES['file'];
if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Błąd uploadu pliku'], JSON_UNESCAPED_UNICODE);
    exit;
}

function parsePrice($raw) {
    $raw = trim((string)$raw);
    $raw = trim($raw, " \t\n\r\0\x0B\"");
    $raw = str_replace(',', '.', $raw);
    if ($raw === '' || !is_numeric($raw)) return null;
    return (float)$raw;
}

function cleanText($s) {
    $s = trim((string)$s);
    $s = preg_replace('/\s+/u', ' ', $s);
    return $s;
}

function extractIlosc($opis) {
    $opisU = mb_strtoupper($opis, 'UTF-8');

    // 8SZT, 8 SZT., -8SZT.
    if (preg_match('/(?:^|[^0-9])([0-9]{1,3})\s*SZT\.?/u', $opisU, $m)) {
        return (int)$m[1];
    }

    // 8 KÓŁEK / 8 KOLEK
    if (preg_match('/(?:^|[^0-9])([0-9]{1,3})\s*(?:K[ÓO]ŁEK|KOLEK)\b/u', $opisU, $m)) {
        return (int)$m[1];
    }

    // Jeśli opis zaczyna się od liczby
    if (preg_match('/^\s*([0-9]{1,3})\b/u', $opisU, $m)) {
        return (int)$m[1];
    }

    return null;
}

function extractKolor($opis) {
    $opisU = mb_strtoupper($opis, 'UTF-8');

    // KOL.CZARNY / KOL. CZARNY / KOL CZARNY
    if (preg_match_all('/\bKOL\b\.?\s*([A-ZĄĆĘŁŃÓŚŹŻ0-9\- ]+)/u', $opisU, $matches) && !empty($matches[1])) {
        $kolor = trim((string)end($matches[1]));
        $kolor = preg_replace('/[\.,;]+$/u', '', $kolor);
        $kolor = preg_replace('/\s*\-\s*/u', '-', $kolor);
        $kolor = preg_replace('/\s+/u', ' ', $kolor);
        return $kolor !== '' ? $kolor : null;
    }

    // Format: "... 35MM MOSIĄDZ MAT KAR." -> kolor po MM, bez końcówek typu KAR/KART/KARTEN
    if (preg_match('/\b[0-9]{1,3}\s*MM\b\s*(.+)$/u', $opisU, $m)) {
        $kolor = trim($m[1]);
        $kolor = preg_replace('/\b(KAR\.?|KARTEN|KART)\b\.?$/u', '', $kolor);
        $kolor = trim($kolor);
        $kolor = preg_replace('/[\.,;]+$/u', '', $kolor);
        $kolor = preg_replace('/\s*\-\s*/u', '-', $kolor);
        $kolor = preg_replace('/\s+/u', ' ', $kolor);
        return $kolor !== '' ? $kolor : null;
    }

    return null;
}

$inserted = 0;
$updated = 0;
$skipped = 0;
$errors = [];

$tmpPath = $file['tmp_name'];
$handle = fopen($tmpPath, 'r');
if (!$handle) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Nie można odczytać pliku CSV'], JSON_UNESCAPED_UNICODE);
    exit;
}

$header = null;
$headerIndex = [];

while (($row = fgetcsv($handle, 0, ',')) !== false) {
    if (!$row) continue;

    // Szukamy wiersza nagłówka
    if ($header === null) {
        $joined = mb_strtolower(implode(' ', $row), 'UTF-8');
        if (strpos($joined, 'referencja') !== false && strpos($joined, 'opis') !== false) {
            $header = $row;
            foreach ($header as $i => $name) {
                $name = mb_strtolower(trim((string)$name), 'UTF-8');
                if ($name !== '') $headerIndex[$name] = $i;
            }
        }
        continue;
    }

    $refIdx = $headerIndex['referencja'] ?? null;
    $eanIdx = $headerIndex['kod ean'] ?? null;
    $opisIdx = $headerIndex['opis'] ?? null;
    $cenaIdx = $headerIndex['cs pln'] ?? null;

    if ($refIdx === null || $opisIdx === null) {
        fclose($handle);
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Nie znaleziono wymaganych kolumn (Referencja, Opis)'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $referencja = cleanText($row[$refIdx] ?? '');
    if ($referencja === '') {
        $skipped++;
        continue;
    }

    $ean = cleanText($row[$eanIdx] ?? '');
    if ($ean === '') $ean = null;

    $opis = cleanText($row[$opisIdx] ?? '');
    $cena = $cenaIdx !== null ? parsePrice($row[$cenaIdx] ?? '') : null;

    $ilosc = extractIlosc($opis);
    $kolor = extractKolor($opis);

    try {
        $stmt = $pdo->prepare('SELECT id FROM kolkadozaslon WHERE sklep_id = ? AND referencja = ? LIMIT 1');
        $stmt->execute([$sklepId, $referencja]);
        $existingId = $stmt->fetchColumn();

        if ($existingId) {
            $upd = $pdo->prepare('UPDATE kolkadozaslon SET ean = ?, opis = ?, cena = ?, ilosc = ?, kolor = ? WHERE id = ? AND sklep_id = ?');
            $upd->execute([$ean, $opis, $cena, $ilosc, $kolor, (int)$existingId, $sklepId]);
            $updated++;
        } else {
            $ins = $pdo->prepare('INSERT INTO kolkadozaslon (sklep_id, referencja, ean, opis, cena, ilosc, kolor) VALUES (?, ?, ?, ?, ?, ?, ?)');
            $ins->execute([$sklepId, $referencja, $ean, $opis, $cena, $ilosc, $kolor]);
            $inserted++;
        }
    } catch (Exception $e) {
        $errors[] = 'Błąd przy referencji ' . $referencja;
        $skipped++;
    }
}

fclose($handle);

echo json_encode([
    'success' => true,
    'inserted' => $inserted,
    'updated' => $updated,
    'skipped' => $skipped,
    'errors' => $errors,
], JSON_UNESCAPED_UNICODE);
