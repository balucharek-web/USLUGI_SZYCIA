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
    
    if (!isset($data['id']) || !isset($data['wzor'])) {
        throw new Exception('Brak wymaganych danych (id, wzor)');
    }
    
    $id = intval($data['id']);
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
    
    if (empty($wzor)) {
        throw new Exception('Wzór nie może być pusty');
    }
    
    $sklepId = isset($_SESSION['sklep_id']) ? (int)$_SESSION['sklep_id'] : 0;

    // Najpierw sprawdź czy wzór istnieje
    $existing = getFormulaById($pdo, $id);
    if (!$existing) {
        error_log("Wzór ID $id nie istnieje w bazie");
        throw new Exception('Wzór o podanym ID nie istnieje');
    }
    
    error_log("Próba zapisu wzoru ID: $id, stary: '{$existing['wzor']}', nowy: '{$wzor}'");
    
    $targetId = $id;
    $targetSklepId = (int)$existing['sklep_id'];

    // Jeśli pracujemy w kontekście sklepu != 0, to zapis ma dotyczyć tego sklepu.
    if ($sklepId !== 0) {
        // edycja istniejącego wzoru sklepowego
        if ((int)$existing['sklep_id'] === $sklepId) {
            $targetId = $id;
            $targetSklepId = $sklepId;
        } elseif ((int)$existing['sklep_id'] === 0) {
            // edycja globalnego -> upsert override sklepu po (typ, styl, nazwa)
            $typ = (string)$existing['typ'];
            $styl = (string)$existing['styl'];
            $nazwa = (string)$existing['nazwa'];

            $stmtFind = safeQuery(
                $pdo,
                'SELECT id FROM wzory_obliczen WHERE sklep_id = ? AND typ = ? AND styl = ? AND nazwa = ? LIMIT 1',
                [$sklepId, $typ, $styl, $nazwa]
            );
            $overrideId = $stmtFind->fetchColumn();

            if ($overrideId) {
                $targetId = (int)$overrideId;
                $targetSklepId = $sklepId;
            } else {
                $targetId = (int)addFormula($pdo, $sklepId, $typ, $styl, $nazwa, $wzor);
                $targetSklepId = $sklepId;
            }
        } else {
            throw new Exception('Nieprawidłowy sklep dla tego wzoru');
        }
    }

    $result = updateFormula($pdo, $targetId, $wzor);
    
    error_log("Wynik updateFormula: " . ($result ? 'true' : 'false'));
    
    if ($result) {
        echo json_encode([
            'success' => true,
            'message' => 'Wzór zapisany pomyślnie',
            'id' => $targetId,
            'sklep_id' => $targetSklepId,
            'wzor' => $wzor
        ]);
    } else {
        // Jeśli rowCount() == 0, sprawdź czy to dlatego że wartości są takie same
        if ((string)$existing['wzor'] === $wzor) {
            echo json_encode([
                'success' => true,
                'message' => 'Wzór bez zmian (wartości identyczne)',
                'id' => $targetId,
                'sklep_id' => $targetSklepId,
                'wzor' => $wzor
            ]);
        } else {
            error_log("Błąd zapisu - rowCount() == 0 ale wartości się różnią");
            throw new Exception('Nie udało się zapisać wzoru - błąd bazy danych');
        }
    }
    
} catch (Exception $e) {
    http_response_code(400);
    if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') {
        echo json_encode([
            'success' => false,
            'error' => 'Brak dostępu'
        ]);
    } else {
        echo json_encode([
            'success' => false,
            'error' => $e->getMessage()
        ]);
    }
}
?>