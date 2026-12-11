<?php
session_start();

if (!isset($_SESSION['sklep_id'])) {
  http_response_code(403);
  exit("Brak wybranego sklepu");
}

$sklepId = (int)$_SESSION['sklep_id'];

$host = "localhost";
$user = "abaluch";
$pass = "Dekoracje1";
$db = "dekoracje";

$conn = new mysqli($host, $user, $pass, $db);
if ($conn->connect_error) {
  die("Błąd połączenia: " . $conn->connect_error);
}

$conn->set_charset("utf8mb4");

$q = $_GET['q'] ?? '';
$q = $conn->real_escape_string($q);

$sql = "SELECT * FROM zaslony WHERE sklep_id = $sklepId AND (referencja LIKE '%$q%' OR opis LIKE '%$q%' OR ean LIKE '%$q%')";
$result = $conn->query($sql);

if ($result->num_rows > 0) {
  echo "<div style='display: flex; flex-direction: column; gap: 10px;'>";

  while ($row = $result->fetch_assoc()) {
    echo "<div style='border: 1px solid #ccc; border-radius: 10px; padding: 10px; background-color: #f9f9f9;'>";

    echo "<input type='text' value='" . htmlspecialchars($row['referencja']) . "' data-id='{$row['id']}' data-field='referencja' onblur='saveChange(this)' />";
    echo "<input type='text' value='" . htmlspecialchars($row['ean']) . "' data-id='{$row['id']}' data-field='ean' onblur='saveChange(this)' />";
    echo "<input type='text' value='" . htmlspecialchars($row['opis']) . "' data-id='{$row['id']}' data-field='opis' onblur='saveChange(this)' />";
    echo "<input type='text' value='" . htmlspecialchars($row['rozmiar']) . "' data-id='{$row['id']}' data-field='rozmiar' onblur='saveChange(this)' />";
    echo "<input type='text' value='" . htmlspecialchars($row['cena']) . "' data-id='{$row['id']}' data-field='cena' onblur='saveChange(this)' />";

    echo "</div>";
  }

  echo "</div>";
} else {
  echo "<p style='color: #888;'>Brak wyników dla zapytania: <strong>" . htmlspecialchars($q) . "</strong></p>";
}

$conn->close();
?>
