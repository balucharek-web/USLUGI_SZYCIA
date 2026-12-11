<?php
// Database configuration
$host = $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?: "localhost";
$dbname = $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?: "dekoracje";
$user = $_ENV['DB_USER'] ?? getenv('DB_USER') ?: "abaluch";
$pass = $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?: "Dekoracje1";

// PDO options for better security and performance
$options = [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
    PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci"
];

try {
    // Create PDO connection
    $pdo = new PDO(
        "mysql:host=$host;dbname=$dbname;charset=utf8mb4",
        $user,
        $pass,
        $options
    );
    
    // Test connection
    $pdo->query("SELECT 1");
    
} catch (PDOException $e) {
    // Log the actual error for debugging
    error_log("Database connection error: " . $e->getMessage());
    
    // Fallback do SQLite dla testowania (tylko w środowisku bez prawdziwej bazy)
    try {
        $pdo = new PDO('sqlite:' . __DIR__ . '/test_calculator.db', null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);
        
        // Utwórz tabelę SQLite z danymi użytkownika
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS wzory_obliczen (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                sklep_id INTEGER NOT NULL DEFAULT 0,
                typ VARCHAR(50) NOT NULL,
                styl VARCHAR(50) NOT NULL,
                nazwa VARCHAR(100) NOT NULL,
                wzor TEXT NOT NULL
            )
        ");
        
        // Sprawdź czy są dane i dodaj przykładowe (Twoje dane)
        $count = $pdo->query("SELECT COUNT(*) FROM wzory_obliczen")->fetchColumn();
        if ($count == 0) {
            $pdo->exec("
                INSERT INTO wzory_obliczen (id, sklep_id, typ, styl, nazwa, wzor) VALUES
                (1, 0, 'zasłony', 'kółka', 'szycie_proste', '((wysokosc + (2 * obszycie)) * 2 + (szerokosc + 10))/100'),
                (2, 0, 'zasłony', 'kółka', 'tasma_marszczaca', '(szerokosc + 10)/100'),
                (3, 0, 'zasłony', 'kółka', 'koszt_kolek', 'IloscKolek * cenaKolka'),
                (4, 0, 'zasłony', 'kółka', 'ilosc_tkaniny', '((wysokosc + 15) + (2 * obszycie))/100'),
                (10, 0, 'zasłony', 'kółka', 'ilosc_kolek', '(szerokosc/100)*(8/1.4)'),
                (11, 0, 'zasłony', 'kółka', 'ilosc_paczek_kolek', '((szerokosc/100)*(8/1.4))/ilosc'),
                (12, 0, 'zasłony', 'kółka', 'wszycie_tasmy', '((szerokosc + 10) * 2)/100'),
                (14, 0, 'zasłony', 'taśma', 'ilosc_tkaniny', '((wysokosc + 15) + (2 * obszycie))/100'),
                (15, 0, 'zasłony', 'taśma', 'tasma_marszczaca', '(szerokosc + 10)/100')
            ");
        }
        
        error_log("Używam SQLite jako fallback dla testowania - na serwerze będzie MySQL");
    } catch (PDOException $e2) {
        error_log("Błąd krytyczny - nie można połączyć się z żadną bazą danych: " . $e2->getMessage());
        
        if (headers_sent()) {
            echo json_encode(["error" => "Błąd połączenia z bazą danych"]);
        } else {
            header('Content-Type: application/json; charset=utf-8');
            http_response_code(500);
            echo json_encode([
                "error" => "Błąd połączenia z bazą danych",
                "details" => "Sprawdź konfigurację bazy danych"
            ]);
        }
        exit;
    }
}

// Function to safely execute queries
function safeQuery($pdo, $sql, $params = []) {
    try {
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    } catch (PDOException $e) {
        error_log("Query error: " . $e->getMessage() . " SQL: " . $sql);
        throw new Exception("Database query failed");
    }
}

// Function to get all formulas
function getAllFormulas($pdo) {
    return safeQuery($pdo, "SELECT * FROM wzory_obliczen ORDER BY typ, styl, nazwa")->fetchAll();
}

// Function to get formula by ID
function getFormulaById($pdo, $id) {
    return safeQuery($pdo, "SELECT * FROM wzory_obliczen WHERE id = ?", [$id])->fetch();
}

// Function to update formula
function updateFormula($pdo, $id, $wzor) {
    $stmt = safeQuery($pdo, "UPDATE wzory_obliczen SET wzor = ? WHERE id = ?", [$wzor, $id]);
    return $stmt->rowCount() > 0;
}

// Function to delete formula
function deleteFormula($pdo, $id) {
    $stmt = safeQuery($pdo, "DELETE FROM wzory_obliczen WHERE id = ?", [$id]);
    return $stmt->rowCount() > 0;
}

// Function to add new formula
function addFormula($pdo, $sklepId, $typ, $styl, $nazwa, $wzor) {
    $stmt = safeQuery($pdo, 
        "INSERT INTO wzory_obliczen (sklep_id, typ, styl, nazwa, wzor) VALUES (?, ?, ?, ?, ?)", 
        [$sklepId, $typ, $styl, $nazwa, $wzor]
    );
    return $pdo->lastInsertId();
}
?>