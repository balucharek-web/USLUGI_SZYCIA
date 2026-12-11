<?php
require_once __DIR__ . '/security_headers.php';
require_once __DIR__ . '/init.php';
session_start();

if (!isset($_SESSION['csrf'])) {
    $_SESSION['csrf'] = bin2hex(random_bytes(32)); // bezpieczniejszy token
}
include("backend/db.php");

// Obsługa wyboru sklepu lub zmiany sklepu
if (isset($_POST['sklep_id'])) {
    $_SESSION['sklep_id'] = (int)$_POST['sklep_id'];
    header("Location: " . $_SERVER['PHP_SELF']);
    exit;
}

if (isset($_POST['change_store'])) {
    unset($_SESSION['sklep_id']);
    header("Location: " . $_SERVER['PHP_SELF']);
    exit;
}

// Pobranie listy sklepów
$sklepy = [];
try {
    $stmt = $pdo->query("SELECT id, numer, nazwa FROM sklepy WHERE role IS NULL OR role <> 'admin' ORDER BY numer ASC");
    $sklepy = $stmt->fetchAll(PDO::FETCH_ASSOC);
} catch (Exception $e) {
    error_log("Błąd pobierania sklepów: " . $e->getMessage());
}
?>

<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Aplikacja Krawiecka</title>
  <link rel="stylesheet" href="style/style.css?v=20260225_6" />
  <link rel="icon" type="image/png" href="images/ico.png" width="80" height="80">
  <link rel="manifest" href="manifest.json?v=20260225_6">
</head>
<body>
<?php if (!isset($_SESSION['sklep_id'])): ?>
  <div class="modal-overlay" id="storeSelectOverlay">
    <div class="modal-box">
      <span data-action="close-store-overlay" style="position:absolute; right:14px; top:10px; font-size:26px; line-height:1; cursor:pointer;">&times;</span>
      <h2>Wybierz sklep</h2>
      <form method="POST" style="height:50px; margin-top:20px;">
        <select name="sklep_id" required>
          <option value="">-- wybierz --</option>
          <?php foreach ($sklepy as $s): ?>
            <option value="<?= $s['id'] ?>">
              <?= htmlspecialchars($s['numer'] . " - " . $s['nazwa']) ?>
            </option>
          <?php endforeach; ?>
        </select>
        <button type="submit">OK</button>
      </form>
    </div>
  </div>
<?php endif; ?>

  <div class="app-container">
    <aside class="sidebar">
      <div class="logo-wrapper">
        <img src="images/logo.png" alt="Leroy Merlin logo" class="logo" />
        <?php if (isset($_SESSION['sklep_id'])): ?>
          <?php
            $sklepNazwa = '';
            foreach ($sklepy as $s) {
                if ($s['id'] == $_SESSION['sklep_id']) {
                    $sklepNazwa = htmlspecialchars($s['numer'] . " - " . $s['nazwa']);
                    break;
                }
            }
          ?>
          <p class="selected-store">Wybrany sklep: <?= $sklepNazwa ?></p>
        <?php endif; ?>
        <a href="pomoc.php" target="_blank" title="Pomoc" class="pomoc-link">
          Pomoc <img src="images/help.png" alt="Pomoc">
        </a>
      </div>

      <div class="sidebar-menu-wrapper">
        <nav class="menu" id="menu">
          <div class="menu-group toggleable">
            <button class="group-toggle">Firany</button>
            <div class="submenu">
              <button data-type="Firany" data-style="Kółka">Kółka</button>
              <button data-type="Firany" data-style="Żabki">Żabki</button>
              <button data-type="Firany" data-style="Szelki">Szelki</button>
              <button data-type="Firany" data-style="Taśma">Taśma</button>
              <button data-type="Firany" data-style="Tunel">Tunel</button>
            </div>
          </div>
          <div class="menu-group toggleable">
            <button class="group-toggle">Zasłony</button>
            <div class="submenu">
              <button data-type="Zasłony" data-style="Kółka">Kółka</button>
              <button data-type="Zasłony" data-style="Żabki">Żabki</button>
              <button data-type="Zasłony" data-style="Szelki">Szelki</button>
              <button data-type="Zasłony" data-style="Taśma">Taśma</button>
              <button data-type="Zasłony" data-style="Tunel">Tunel</button>
            </div>
          </div>
        </nav>
      </div>

      <?php if (isset($_SESSION['sklep_id'])): ?>
        <button class="projects-button" id="projects-button">Projekty</button>
        <form method="POST" id="formsklep">
          <input type="hidden" name="change_store" value="1">
          <button type="submit" class="change-store-button">Zmień sklep</button>
        </form>
      <?php endif; ?>

      <button class="login-button" id="login-button" data-action="open-login">Zaloguj</button>
    </aside>

    <main class="main-content">
      <h1 id="project-title">Wybierz projekt</h1>
      <div class="content-sections">
        <section class="form-section" id="form-container"></section>
        <section class="future-section"></section>
      </div>
    </main>
  </div>

  <div id="loginModal" class="modal">
    <div class="modal-content">
      <span data-action="close-login">&times;</span>
      <h2>Zaloguj się</h2>
      <form id="loginForm">
        <input type="text" placeholder="Login" name="login" id="login" required />
        <input type="password" placeholder="Hasło" name="password" id="password" required />
        <input type="hidden" name="csrf" value="<?php echo $_SESSION['csrf']; ?>">
        <button type="submit">Zaloguj</button>
      </form>
      <p id="loginError" class="error-message"></p>
    </div>
  </div>

  <script src="scripts/vendor/jspdf.umd.min.js?v=20260227_1"></script>
  <script src="scripts/vendor/jspdf.plugin.autotable.min.js?v=20260227_1"></script>
  <script src="scripts/script.js?v=20260227_2"></script>

  <div class="mobile-actions" id="mobileActions" aria-hidden="true">
    <button type="button" class="mobile-actions-toggle" id="mobileActionsToggle" aria-label="Menu" aria-expanded="false">≡</button>
    <div class="mobile-actions-menu" id="mobileActionsMenu" role="menu" aria-label="Akcje">
      <?php if (isset($_SESSION['sklep_id'])): ?>
        <button type="button" class="mobile-actions-item" data-action="projects" role="menuitem">Projekty</button>
        <button type="button" class="mobile-actions-item" data-action="change-store" role="menuitem">Zmień sklep</button>
      <?php endif; ?>
      <button type="button" class="mobile-actions-item" data-action="login" role="menuitem">Zaloguj</button>
    </div>
  </div>

<div id="installModal" class="install-modal">
  <div class="install-modal-content">
    <span id="closeInstallModal" class="install-modal-close">&times;</span>
    <h2>Zainstaluj aplikację</h2>
    <p>Dodaj aplikację do ekranu głównego, aby mieć szybki dostęp i korzystać jak z natywnej aplikacji.</p>
    <button id="installBtn" class="install-modal-btn">Zainstaluj</button>
  </div>
</div>



</body>
</html>