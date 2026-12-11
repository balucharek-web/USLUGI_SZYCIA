<?php
require_once __DIR__ . "/db.php";
session_start();

if (!isset($_SESSION['role']) || $_SESSION['role'] !== 'admin') {
    http_response_code(403);
    exit("Brak dostępu");
}

$action = $_POST['action'] ?? $_GET['action'] ?? '';

// Ten plik jest ładowany przez loadModule() jako HTML (bez action), a następnie
// UI jest budowane w przeglądarce przez scripts/uzytkownicy.js.
if ($action === '') {
    header('Content-Type: text/html; charset=utf-8');
    echo '<div></div>';
    exit;
}

header('Content-Type: application/json; charset=utf-8');

try {
    if ($action === 'list') {
        $stmt = $pdo->query("SELECT id, numer, nazwa, role FROM sklepy ORDER BY numer ASC");
        echo json_encode($stmt->fetchAll());
        exit;
    }

    if ($action === 'add') {
        $numer = trim($_POST['numer'] ?? '');
        $nazwa = trim($_POST['nazwa'] ?? '');
        $password = (string)($_POST['password'] ?? '');
        $role = $_POST['role'] ?? 'store';

        if ($numer === '' || $nazwa === '' || $password === '') {
            throw new Exception("Numer, nazwa i hasło są wymagane");
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare("INSERT INTO sklepy (numer, nazwa, haslo, role) VALUES (?, ?, ?, ?)");
        $stmt->execute([$numer, $nazwa, $hash, $role]);

        echo json_encode(["success" => true]);
        exit;
    }

    if ($action === 'update') {
    $id = (int)($_POST['id'] ?? 0);
    $numer = trim($_POST['numer'] ?? '');
    $nazwa = trim($_POST['nazwa'] ?? '');
    $role = $_POST['role'] ?? 'store';
    $password = (string)($_POST['password'] ?? '');

    if ($id <= 0 || $numer === '' || $nazwa === '') throw new Exception("Nieprawidłowe dane");

    if ($password !== '') {
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $stmt = $pdo->prepare("UPDATE sklepy SET numer = ?, nazwa = ?, role = ?, haslo = ? WHERE id = ?");
        $stmt->execute([$numer, $nazwa, $role, $hash, $id]);
    } else {
        $stmt = $pdo->prepare("UPDATE sklepy SET numer = ?, nazwa = ?, role = ? WHERE id = ?");
        $stmt->execute([$numer, $nazwa, $role, $id]);
    }

    echo json_encode(["success" => true]);
    exit;
}

    
    if ($action === 'delete') {
        $id = (int)($_POST['id'] ?? 0);
        if ($id <= 0) throw new Exception("Nieprawidłowe ID");

        if (isset($_SESSION['uid']) && (int)$_SESSION['uid'] === $id) {
            throw new Exception("Nie można usunąć aktualnie zalogowanego admina");
        }

        $stmt = $pdo->prepare("SELECT role FROM sklepy WHERE id = ? LIMIT 1");
        $stmt->execute([$id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) throw new Exception("Nie znaleziono rekordu");

        if (($row['role'] ?? '') === 'admin') {
            $stmt = $pdo->prepare("SELECT COUNT(*) FROM sklepy WHERE role = 'admin' AND id <> ?");
            $stmt->execute([$id]);
            $count = (int)$stmt->fetchColumn();
            if ($count === 0) {
                throw new Exception("Nie można usunąć ostatniego admina");
            }
        }

        $stmt = $pdo->prepare("DELETE FROM sklepy WHERE id = ?");
        $stmt->execute([$id]);

        echo json_encode(["success" => true]);
        exit;
    }

    echo json_encode(["error" => "Nieznana akcja"]);
} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(["error" => $e->getMessage()]);
}
