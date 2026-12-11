<?php
declare(strict_types=1);
header('Content-Type: application/json');
session_start();

// --- Połączenie z bazą ---
require_once __DIR__ . '/db.php';

// --- Walidacja danych wejściowych ---
$login    = trim((string)($_POST['login'] ?? ''));
$password = $_POST['password'] ?? '';
$csrf     = $_POST['csrf'] ?? '';

if ($login === '' || $password === '') {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Brak danych logowania']);
    exit;
}

// --- Weryfikacja CSRF ---
if (!isset($_SESSION['csrf']) || $_SESSION['csrf'] !== $csrf) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'Nieprawidłowy token bezpieczeństwa']);
    exit;
}

try {
    $loginRaw = $login;
    $loginCandidates = [$loginRaw];

    // Normalizacja dla numerów sklepów z zerami wiodącymi (np. 075)
    if ($loginRaw !== '' && ctype_digit($loginRaw)) {
        $loginCandidates[] = ltrim($loginRaw, '0');
        $loginCandidates[] = str_pad($loginRaw, 3, '0', STR_PAD_LEFT);
    }

    // Normalizacja dla admina: dopasowanie bez względu na wielkość liter
    $loginUpper = strtoupper($loginRaw);
    $loginCandidates[] = $loginUpper;

    // Unikalne i bez pustych
    $loginCandidates = array_values(array_unique(array_filter($loginCandidates, static fn($v) => $v !== '')));

    // --- Pobranie konta z tabeli sklepy ---
    // TRIM po stronie DB na wypadek przypadkowych spacji w kolumnie numer
    $placeholders = implode(',', array_fill(0, count($loginCandidates), '?'));
    $stmt = $pdo->prepare("SELECT id, numer, haslo, role FROM sklepy WHERE UPPER(TRIM(numer)) IN ($placeholders) LIMIT 1");
    $stmt->execute(array_map(static fn($v) => strtoupper((string)$v), $loginCandidates));
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$row) {
        error_log('login.php: Nie znaleziono numer dla loginu=' . $loginRaw . ' candidates=' . json_encode($loginCandidates));
    } else {
        error_log('login.php: znaleziono id=' . (string)$row['id'] . ' numer=' . (string)$row['numer'] . ' role=' . (string)($row['role'] ?? ''));
    }

    if (!$row) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Nie znaleziono konta dla podanego numeru']);
        exit;
    }

    if (!password_verify($password, (string)$row['haslo'])) {
        http_response_code(401);
        echo json_encode(['success' => false, 'message' => 'Błędne hasło']);
        exit;
    }

    $role = (string)($row['role'] ?? 'store');

    // Sklep musi mieć wybrany sklep_id i musi to być jego własne konto
    if ($role !== 'admin') {
        if (!isset($_SESSION['sklep_id'])) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Najpierw wybierz sklep']);
            exit;
        }

        $sklepId = (int)$_SESSION['sklep_id'];
        if ((int)$row['id'] !== $sklepId) {
            http_response_code(403);
            echo json_encode(['success' => false, 'message' => 'Login nie pasuje do wybranego sklepu']);
            exit;
        }
    }

    session_regenerate_id(true);
    $_SESSION['uid'] = (int)$row['id'];
    $_SESSION['login'] = (string)$row['numer'];
    $_SESSION['role'] = $role;

    // --- Nowy CSRF token do formularzy ---
    $_SESSION['csrf'] = bin2hex(random_bytes(32));

    echo json_encode(['success' => true]);

} catch (Exception $e) {
    error_log("Błąd login.php: " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Błąd serwera']);
}
