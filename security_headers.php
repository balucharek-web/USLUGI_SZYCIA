<?php
// 🔒 Nagłówki bezpieczeństwa

// Blokada sniffowania MIME
header("X-Content-Type-Options: nosniff");

// Wymuszenie HTTPS (HSTS)
header("Strict-Transport-Security: max-age=31536000; includeSubDomains; preload");

// Polityka przekierowania referrera
header("Referrer-Policy: no-referrer");

// Ochrona przed clickjackingiem
header("X-Frame-Options: SAMEORIGIN");

// Ochrona XSS dla starszych przeglądarek
header("X-XSS-Protection: 1; mode=block");

// Ograniczenie dostępu do funkcji przeglądarki
header("Permissions-Policy: geolocation=(), microphone=(), camera=(), fullscreen=()");

// Polityka bezpieczeństwa treści (CSP)
// — styl inline dozwolony, inne źródła ograniczone
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self';");

// 🚫 Blokada metody TRACE (zabezpieczenie przed Cross Site Tracing)
if ($_SERVER['REQUEST_METHOD'] === 'TRACE') {
    http_response_code(405);
    exit("Method Not Allowed");
}

// 🛡️ Zabezpieczenia sesji (jeśli używasz PHP sesji)
ini_set('session.cookie_httponly', 1);
ini_set('session.cookie_secure', 1);
ini_set('session.use_strict_mode', 1);
?>
