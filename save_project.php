<?php
session_start();
header('Content-Type: application/json; charset=utf-8');

try {
    if (!isset($_SESSION['sklep_id'])) {
        http_response_code(403);
        echo json_encode(['success' => false, 'error' => 'Brak wybranego sklepu'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $sklepId = (int)$_SESSION['sklep_id'];

    if (!isset($_POST['order_number'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Brak numeru zamówienia'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $orderNumberRaw = (string)$_POST['order_number'];
    $orderNumberRaw = trim($orderNumberRaw);
    if ($orderNumberRaw === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Numer zamówienia jest wymagany'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if (!isset($_POST['type']) || !isset($_POST['style'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Brak typu lub stylu projektu'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $type = trim((string)$_POST['type']);
    $style = trim((string)$_POST['style']);

    if (!isset($_POST['html']) || !is_string($_POST['html'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Brak danych projektu (HTML)'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $html = $_POST['html'];
    if (strlen($html) > 2 * 1024 * 1024) {
        http_response_code(413);
        echo json_encode(['success' => false, 'error' => 'Dane projektu są za duże (max 2MB)'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Opcjonalne: dane formularza (JSON) do późniejszego wgrania
    $formData = [];
    if (isset($_POST['form_data']) && is_string($_POST['form_data'])) {
        $decoded = json_decode($_POST['form_data'], true);
        if (is_array($decoded)) {
            $formData = $decoded;
        }
    }

    $sanitizeFolderPart = function (string $s): string {
        $s = trim($s);
        if ($s === '') return '';

        // małe litery (z polskimi znakami)
        if (function_exists('mb_strtolower')) {
            $s = mb_strtolower($s, 'UTF-8');
        } else {
            $s = strtolower($s);
        }

        // spacje i separatory na '-'
        $s = preg_replace('/[\s]+/u', '-', $s);

        // zostawiamy litery (w tym PL), cyfry oraz - i _
        $s = preg_replace('/[^\p{L}\p{N}_-]+/u', '-', $s);

        // normalizacja wielokrotnych separatorów
        $s = preg_replace('/[-_]{2,}/u', '-', $s);
        $s = trim($s, "-_ ");
        return $s;
    };

    // Sanitizacja numeru zamówienia do nazwy folderu
    $safeOrder = $sanitizeFolderPart($orderNumberRaw);
    if ($safeOrder === '') {
        $safeOrder = 'zamowienie';
    }

    $safeType = $sanitizeFolderPart($type);
    $safeStyle = $sanitizeFolderPart($style);

    $timestamp = date('Y-m-d_H-i-s');

    $folderName = implode('-', array_filter([$safeOrder, $safeType, $safeStyle, $timestamp]));

    // Katalog bazowy i docelowy
    $baseDir = realpath(__DIR__ . '/..');
    if ($baseDir === false) {
        throw new RuntimeException('Nie można ustalić katalogu bazowego');
    }

    $projectsRoot = $baseDir . DIRECTORY_SEPARATOR . 'projekty';
    $storeDir = $projectsRoot . DIRECTORY_SEPARATOR . $sklepId;
    $projectDir = $storeDir . DIRECTORY_SEPARATOR . $folderName;

    if (!is_dir($projectsRoot)) {
        if (!mkdir($projectsRoot, 0775, true) && !is_dir($projectsRoot)) {
            throw new RuntimeException('Nie można utworzyć katalogu projekty');
        }
    }

    if (!is_dir($storeDir)) {
        if (!mkdir($storeDir, 0775, true) && !is_dir($storeDir)) {
            throw new RuntimeException('Nie można utworzyć katalogu sklepu');
        }
    }

    if (!is_dir($projectDir)) {
        if (!mkdir($projectDir, 0775, true) && !is_dir($projectDir)) {
            throw new RuntimeException('Nie można utworzyć katalogu projektu');
        }
    }

    // Zapisujemy index.html (gotowy widok do otwarcia)
    $indexPath = $projectDir . DIRECTORY_SEPARATOR . 'index.html';
    $htmlWritten = file_put_contents($indexPath, $html);
    if ($htmlWritten === false) {
        throw new RuntimeException('Nie udało się zapisać index.html');
    }

    // Zapisujemy projekt.json (dane do ewentualnego importu/edycji)
    $projektData = [
        'order_number' => $orderNumberRaw,
        'type' => $type,
        'style' => $style,
        'sklep_id' => $sklepId,
        'created_at' => date('c'),
        'html_file' => 'index.html',
        'form_data' => $formData, // pełne dane formularza do wgrania
    ];

    $jsonPath = $projectDir . DIRECTORY_SEPARATOR . 'projekt.json';
    $jsonWritten = file_put_contents($jsonPath, json_encode($projektData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE));
    if ($jsonWritten === false) {
        throw new RuntimeException('Nie udało się zapisać projekt.json');
    }

    // Opcjonalny URL do podglądu (jeśli katalog projekty jest w webroot)
    $baseUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https' : 'http')
        . '://' . ($_SERVER['HTTP_HOST'] ?? '');

    $scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');
    $appRoot = preg_replace('#/backend$#', '', $scriptDir);
    $relativeUrl = $appRoot . '/projekty/' . rawurlencode((string)$sklepId) . '/' . rawurlencode($folderName) . '/index.html';

    echo json_encode([
        'success' => true,
        'folder' => $folderName,
        'path' => $projectDir,
        'url' => $baseUrl . $relativeUrl,
        'json_file' => 'projekt.json',
        'html_file' => 'index.html',
    ], JSON_UNESCAPED_UNICODE);

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Błąd serwera',
        'details' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
