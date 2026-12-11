<?php
// 🔹 init.php
// Ten plik wczytuje globalne nagłówki bezpieczeństwa i ustawienia dla wszystkich podstron

// Ścieżka do pliku security_headers.php
// Jeśli init.php i security_headers.php są w tym samym katalogu, użyj:
require_once __DIR__ . '/security_headers.php';

// Jeśli security_headers.php jest w katalogu wyżej lub innym, dopasuj ścieżkę np.
// require_once __DIR__ . '/../security_headers.php';
?>
