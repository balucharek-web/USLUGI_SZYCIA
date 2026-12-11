<?php
header('Content-Type: application/json');
require __DIR__ . "/db.php";

session_start();
if (!isset($_SESSION['role']) || !in_array($_SESSION['role'], ['admin', 'store'], true)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Brak dostępu']);
    exit;
}

try {
    $data = json_decode(file_get_contents('php://input'), true);
    
    if (!isset($data['typ']) || !isset($data['styl']) || !isset($data['nazwa']) || !isset($data['wzor'])) {
        throw new Exception('Brak wymaganych danych (typ, styl, nazwa, wzor)');
    }

    $typ = trim((string)$data['typ']);
    $styl = trim((string)$data['styl']);
    $nazwa = trim((string)$data['nazwa']);

    $wzor = (string)$data['wzor'];
    $wzor = trim($wzor);
    $wzor = preg_replace('/;+\s*$/u', '', $wzor);
    $wzor = preg_replace('/\r\n|\r|\n/u', ' ', $wzor);
    $wzor = preg_replace('/\s+/u', ' ', $wzor);
    $wzor = trim($wzor);

    // Migracja czytelnej nazwy: ilosc -> ilosc_w_paczce (tylko jako osobny identyfikator)
    $wzor = preg_replace('/\bilosc\b/u', 'ilosc_w_paczce', $wzor);

    // Migracja stałej: (8/1.4) -> kolka_na_metr (również warianty ze spacjami)
    $wzor = preg_replace('/\(\s*8\s*\/\s*1\.4\s*\)/u', 'kolka_na_metr', $wzor);
    $wzor = preg_replace('/\b8\s*\/\s*1\.4\b/u', 'kolka_na_metr', $wzor);

    // Migracja jednostek: /100 -> / cm_na_metr (centymetry na metry)
    $wzor = preg_replace('/\/\s*100\b/u', '/ cm_na_metr', $wzor);

    if ($typ === '' || $styl === '' || $nazwa === '') {
        throw new Exception('Typ, styl i nazwa nie mogą być puste');
    }
    if ($wzor === '') {
        throw new Exception('Wzór nie może być pusty');
    }

    // domyślnie aktualny sklep z sesji (fallback 0)
    $sklepId = isset($_SESSION['sklep_id']) ? (int)$_SESSION['sklep_id'] : 0;
    if ($sklepId === 0 && isset($data['sklep_id'])) {
        $sklepId = (int)$data['sklep_id'];
    }

    // Jeśli w DB masz unikalność po (typ,styl,nazwa), to tu warto sprawdzić duplikat.
    $newId = addFormula($pdo, $sklepId, $typ, $styl, $nazwa, $wzor);

    echo json_encode([
        'success' => true,
        'message' => 'Wzór dodany pomyślnie',
        'id' => (int)$newId,
        'typ' => $typ,
        'styl' => $styl,
        'nazwa' => $nazwa,
        'wzor' => $wzor
    ]);
    
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
}
?>