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

    if (!isset($_FILES['pdf']) || !is_array($_FILES['pdf'])) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Brak pliku PDF'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $file = $_FILES['pdf'];
    if (!isset($file['error']) || $file['error'] !== UPLOAD_ERR_OK) {
        http_response_code(400);
        $err = $file['error'] ?? 'unknown';
        echo json_encode(['success' => false, 'error' => 'Błąd uploadu PDF: ' . $err], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $tmpName = (string)($file['tmp_name'] ?? '');
    if ($tmpName === '' || !is_uploaded_file($tmpName)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Nieprawidłowy plik tymczasowy'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $size = (int)($file['size'] ?? 0);
    // Limit 10MB na projekt PDF
    if ($size <= 0 || $size > 10 * 1024 * 1024) {
        http_response_code(413);
        echo json_encode(['success' => false, 'error' => 'Plik PDF jest za duży (max 10MB)'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Prosta walidacja MIME (nie 100% pewna, ale pomaga)
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($tmpName);
    if ($mime !== 'application/pdf') {
        http_response_code(400);
        echo json_encode(['success' => false, 'error' => 'Nieprawidłowy typ pliku (wymagany PDF)'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $type = trim((string)($_POST['type'] ?? ''));
    $style = trim((string)($_POST['style'] ?? ''));

    // Sanitizacja do nazwy pliku
    $safeOrder = preg_replace('/[^a-zA-Z0-9_-]+/', '_', $orderNumberRaw);
    $safeOrder = trim($safeOrder, '_');
    if ($safeOrder === '') {
        $safeOrder = 'ZAMOWIENIE';
    }

    $safeType = preg_replace('/[^a-zA-Z0-9_-]+/', '_', $type);
    $safeType = trim($safeType, '_');
    $safeStyle = preg_replace('/[^a-zA-Z0-9_-]+/', '_', $style);
    $safeStyle = trim($safeStyle, '_');

    $timestamp = date('Y-m-d_H-i-s');

    $nameParts = [];
    $nameParts[] = 'ZAM';
    $nameParts[] = $safeOrder;
    if ($safeType !== '') $nameParts[] = $safeType;
    if ($safeStyle !== '') $nameParts[] = $safeStyle;
    $nameParts[] = $timestamp;

    $fileName = implode('__', $nameParts) . '.pdf';

    // Docelowy folder: /projekty/<sklep_id>/
    $baseDir = realpath(__DIR__ . '/..');
    if ($baseDir === false) {
        throw new RuntimeException('Nie można ustalić katalogu bazowego');
    }

    $projectsRoot = $baseDir . DIRECTORY_SEPARATOR . 'projekty';
    $storeDir = $projectsRoot . DIRECTORY_SEPARATOR . $sklepId;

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

    $targetPath = $storeDir . DIRECTORY_SEPARATOR . $fileName;

    if (!move_uploaded_file($tmpName, $targetPath)) {
        throw new RuntimeException('Nie udało się zapisać pliku PDF');
    }

    // Opcjonalny URL (jeśli katalog projekty jest w webroot)
    $baseUrl = (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ? 'https' : 'http')
        . '://' . ($_SERVER['HTTP_HOST'] ?? '');

    $scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');
    // backend/.. => root aplikacji
    $appRoot = preg_replace('#/backend$#', '', $scriptDir);
    $relativeUrl = $appRoot . '/projekty/' . rawurlencode((string)$sklepId) . '/' . rawurlencode($fileName);

    echo json_encode([
        'success' => true,
        'file' => $fileName,
        'path' => $targetPath,
        'url' => $baseUrl . $relativeUrl,
    ], JSON_UNESCAPED_UNICODE);

} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Błąd serwera',
        'details' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
