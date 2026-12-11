<?php
header('Content-Type: application/json');
require_once 'db.php'; // zakładam, że tu tworzysz $pdo (PDO)

session_start();
if (!isset($_SESSION['role']) || !in_array($_SESSION['role'], ['admin', 'store'], true)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'error' => 'Brak dostępu']);
    exit;
}

try {
    if (!isset($_GET['id'])) {
        echo json_encode(['success' => false, 'error' => 'Brak ID wzoru']);
        exit;
    }
    
    $id = intval($_GET['id']);

    $sklepId = isset($_SESSION['sklep_id']) ? (int)$_SESSION['sklep_id'] : 0;
    $row = getFormulaById($pdo, $id);
    if (!$row) {
        echo json_encode(['success' => false, 'error' => 'Nie znaleziono wzoru']);
        exit;
    }

    $rowSklepId = (int)$row['sklep_id'];
    $typ = (string)$row['typ'];
    $styl = (string)$row['styl'];
    $nazwa = (string)$row['nazwa'];

    // globalny kontekst (admin może usuwać globalne)
    if ($sklepId === 0) {
        $stmt = $pdo->prepare('DELETE FROM wzory_obliczen WHERE id = ?');
        $result = $stmt->execute([$id]);
        if ($result && $stmt->rowCount() > 0) {
            echo json_encode(['success' => true, 'message' => "Usunięto wzór ID: $id"]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Nie znaleziono wzoru']);
        }
        exit;
    }

    // usuń tylko wzór sklepu
    if ($rowSklepId === $sklepId) {
        $stmt = $pdo->prepare('DELETE FROM wzory_obliczen WHERE id = ?');
        $result = $stmt->execute([$id]);
        if ($result && $stmt->rowCount() > 0) {
            echo json_encode(['success' => true, 'message' => "Usunięto wzór sklepu ID: $id"]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Nie znaleziono wzoru']);
        }
        exit;
    }

    // jeśli kliknięto globalny, usuń ewentualny override sklepu
    if ($rowSklepId === 0) {
        $stmtFind = $pdo->prepare('SELECT id FROM wzory_obliczen WHERE sklep_id = ? AND typ = ? AND styl = ? AND nazwa = ? LIMIT 1');
        $stmtFind->execute([$sklepId, $typ, $styl, $nazwa]);
        $overrideId = $stmtFind->fetchColumn();
        if (!$overrideId) {
            echo json_encode(['success' => false, 'error' => 'Brak wzoru sklepowego do usunięcia']);
            exit;
        }

        $stmt = $pdo->prepare('DELETE FROM wzory_obliczen WHERE id = ?');
        $result = $stmt->execute([(int)$overrideId]);
        if ($result && $stmt->rowCount() > 0) {
            echo json_encode(['success' => true, 'message' => "Usunięto override sklepu ID: $overrideId"]);
        } else {
            echo json_encode(['success' => false, 'error' => 'Nie znaleziono wzoru']);
        }
        exit;
    }

    echo json_encode(['success' => false, 'error' => 'Nieprawidłowy sklep dla tego wzoru']);
    
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
?>
