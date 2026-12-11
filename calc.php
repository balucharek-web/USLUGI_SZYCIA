<?php
header('Content-Type: application/json');
require_once 'db.php';
require_once 'SafeMathParser.php';

session_start();

try {
    if (!isset($_GET['type']) || !isset($_GET['style']) || !isset($_GET['inputs'])) {
        echo json_encode(["error" => "Brak wymaganych parametrów (type, style, inputs)"]);
        exit;
    }

    $type   = $_GET['type'];
    $style  = $_GET['style'];
    $inputs = json_decode($_GET['inputs'], true);
    $expr    = $_GET['expr'] ?? null;
    $formula = $_GET['formula'] ?? null;
    $all     = $_GET['all'] ?? null;

    // ✅ Aktualny sklep (fallback na globalne wzory sklep_id=0)
    $sklepId = isset($_SESSION['sklep_id']) ? (int)$_SESSION['sklep_id'] : 0;

    if (!is_array($inputs)) {
        echo json_encode(["error" => "Nieprawidłowe dane wejściowe"]);
        exit;
    }

    // ✅ Przygotowanie zmiennych wejściowych
    $data = [];
    foreach ($inputs as $key => $value) {
        $data[$key] = floatval($value);
    }

    // ✅ Kompatybilność: ilosc (legacy) == ilosc_w_paczce (czytelna nazwa)
    if (array_key_exists('ilosc', $data) && !array_key_exists('ilosc_w_paczce', $data)) {
        $data['ilosc_w_paczce'] = $data['ilosc'];
    }
    if (array_key_exists('ilosc_w_paczce', $data) && !array_key_exists('ilosc', $data)) {
        $data['ilosc'] = $data['ilosc_w_paczce'];
    }

    // ✅ Domyślna stała: ile kółek na 1 metr
    if (!array_key_exists('kolka_na_metr', $data)) {
        $data['kolka_na_metr'] = 6;
    }

    // ✅ Domyślna stała jednostkowa: ile centymetrów w 1 metrze
    if (!array_key_exists('cm_na_metr', $data)) {
        $data['cm_na_metr'] = 100;
    }

    // 🔹 DEBUG: pokaż wszystkie zmienne wejściowe w logach
    error_log("DEBUG calc.php - wejściowe zmienne: " . print_r($data, true));

    // ✅ Tryb EXPR = policz podane wyrażenie (dla konfiguratora: test/walidacja)
    if ($expr !== null && $expr !== '') {
        $parser = new SafeMathParser($data);
        $wynik = $parser->evaluate($expr);
        echo json_encode([
            "wynik" => $wynik,
            "debug_inputs" => $data,
            "debug_expr" => $expr
        ]);
        exit;
    }

    // ✅ Tryb ALL = zwróć wszystkie wzory dla danego typu i stylu
    if ($all) {
        $stmt = $pdo->prepare("
            SELECT nazwa, wzor, sklep_id
            FROM wzory_obliczen 
            WHERE LOWER(typ) = LOWER(?) 
              AND LOWER(styl) = LOWER(?)
              AND sklep_id IN (0, ?)
            ORDER BY nazwa ASC, sklep_id DESC
        ");
        $stmt->execute([$type, $style, $sklepId]);
        $rowsRaw = $stmt->fetchAll();

        // Preferuj wzory sklepowe nad globalnymi (unikalne po nazwa)
        $byName = [];
        foreach ($rowsRaw as $r) {
            $n = (string)$r['nazwa'];
            if (!isset($byName[$n])) {
                $byName[$n] = $r;
            }
        }
        $rows = array_values($byName);

        if (!$rows) {
            echo json_encode(["error" => "Brak wzorów w bazie dla typ='$type', styl='$style'"]);
            exit;
        }

        $wyniki = [];
        foreach ($rows as $row) {
            try {
                $parser = new SafeMathParser($data);
                $resultValue = $parser->evaluate($row['wzor']);

                // 🔹 DEBUG: pokaż każdy wzór i wynik
                error_log("DEBUG wzór: " . $row['nazwa'] . " => " . $row['wzor'] . " = " . $resultValue);

                $wyniki[$row['nazwa']] = $resultValue;
            } catch (Exception $e) {
                $wyniki[$row['nazwa']] = "Błąd: " . $e->getMessage();
            }
        }

        echo json_encode(["wyniki" => $wyniki, "debug_inputs" => $data]);
        exit;
    }

    // ✅ Tryb FORMULA = zwróć jeden konkretny wzór
    if (!$formula) {
        echo json_encode(["error" => "Brak parametru formula"]);
        exit;
    }

    $stmt = $pdo->prepare("
        SELECT wzor 
        FROM wzory_obliczen 
        WHERE LOWER(typ) = LOWER(?) 
          AND LOWER(styl) = LOWER(?) 
          AND nazwa = ?
          AND sklep_id IN (0, ?)
        ORDER BY sklep_id DESC
        LIMIT 1
    ");
    $stmt->execute([$type, $style, $formula, $sklepId]);
    $wzor = $stmt->fetchColumn();

    if (!$wzor) {
        echo json_encode(["error" => "Brak wzoru w bazie dla typ='$type', styl='$style', formula='$formula'"]);
        exit;
    }

    $parser = new SafeMathParser($data);
    $wynik = $parser->evaluate($wzor);

    // 🔹 DEBUG: pokaż wzór i wynik
    error_log("DEBUG calc.php - wzór: $formula => $wzor = $wynik");

    echo json_encode(["wynik" => $wynik, "debug_inputs" => $data, "debug_formula" => $wzor]);
} catch (Exception $e) {
    echo json_encode(["error" => "Błąd serwera: " . $e->getMessage()]);
}