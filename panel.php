<?php
header('Content-Type: text/html; charset=utf-8');


session_start();
if (!isset($_SESSION['role'])) {
    header("Location: ../index.php");
    exit;
}

$isAdmin = ($_SESSION['role'] === 'admin');

require_once __DIR__ . '/db.php';

// Admin może przełączać sklep w panelu
if ($isAdmin && isset($_POST['admin_set_store_id'])) {
    $_SESSION['sklep_id'] = (int)$_POST['admin_set_store_id'];
    header('Location: ' . $_SERVER['PHP_SELF']);
    exit;
}

if (!$isAdmin && !isset($_SESSION['sklep_id'])) {
    header("Location: ../index.php"); // brak sklepu -> wróć do wyboru
    exit;
}

$sklepId = isset($_SESSION['sklep_id']) ? (int)$_SESSION['sklep_id'] : null;

// Lista sklepów (dla admina)
$sklepy = [];
try {
    $stmt = $pdo->query("SELECT id, numer, nazwa FROM sklepy WHERE role IS NULL OR role <> 'admin' ORDER BY numer ASC");
    $sklepy = $stmt->fetchAll(PDO::FETCH_ASSOC);
} catch (Exception $e) {
    error_log('Błąd pobierania sklepów w panelu: ' . $e->getMessage());
}

// Nazwa wybranego sklepu do wyświetlania
$sklepLabel = $isAdmin ? 'ADMIN' : '';
if ($sklepId !== null) {
    foreach ($sklepy as $s) {
        if ((int)$s['id'] === $sklepId) {
            $sklepLabel = (string)$s['numer'] . ' - ' . (string)$s['nazwa'];
            break;
        }
    }
    if ($sklepLabel === '' || $sklepLabel === 'ADMIN') {
        $sklepLabel = (string)$sklepId;
    }
}





?>

<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css">
  
  <script src="https://cdnjs.cloudflare.com/ajax/libs/mathjs/11.8.0/math.min.js"></script>
  <link rel="icon" type="image/png" href="/NOWYKALKULATOR/images/ico.png">
  <title>Panel użytkownika</title>
  <style>
    body {
      font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
      margin: 0; padding: 0;
      background: #f9f9f9;
    }
    nav {
      display: flex;
      background: #007BFF;
      padding: 0.5rem 1rem;
      flex-wrap: wrap;
    }
    
    
    
    
.shopwyb {
    display: inline-flex;       /* zachowuje się jak przycisk */
    align-items: center;        /* wyśrodkowanie pionowe */
    justify-content: center;    /* wyśrodkowanie poziome */
    background: transparent;    /* zachowanie koloru tła */
    border: none;
    color: black;               /* tekst czarny */
    font-weight: 600;
    padding: 0.7rem 1.2rem;
    margin: 0.3rem 0.3rem 0.3rem 0.3rem; /* marginesy jak przycisk */
    border-radius: 5px;
    transition: background 0.3s ease;
    min-width: 120px;
    max-width: 400px;
    text-align: center;
    float: right;               /* tak jak wcześniej */
    cursor: default;            /* nieklikalny */
}
    
    
    
    
    

@media (max-width: 600px) {
  nav button {
    flex: 1 1 100%;
    font-size: 16px;
  }
  nav button,
  .logout-form {
    flex: 1 1 100%;
  }
  
  
  .shopwyb {
        float: none;            /* usuwa float */
        width: calc(100% - 0.6rem); /* pełna szerokość minus marginesy */
        max-width: 100%;
        text-align: center;     
        box-sizing: border-box; /* padding wliczany do szerokości */
    }
  
  
  
  
  
  
  
}

.logout-form {
  flex: 1 1 120px;
  margin: 0.3rem;
}
.logout-form button {
  width: 100%;
  background: #FF0000;
  border: none;
  color: white;
  font-weight: 600;
  padding: 0.7rem 1.2rem;
  border-radius: 5px;
  transition: background 0.3s ease;
  font-size: 16px;
  cursor: pointer;
}
.logout-form button:hover {
  background: #0056b3;
}

    nav button {
      background: transparent;
      border: none;
      color: white;
      font-weight: 600;
      padding: 0.7rem 1.2rem;
      margin: 0.3rem;
      cursor: pointer;
      border-radius: 5px;
      transition: background 0.3s ease;
      flex-grow: 1;
      min-width: 120px;
    }
    nav button:hover,
    nav button:focus {
      background: #0056b3;
      outline: none;
    }

    main {
      padding: 1rem;
    }
  </style>
</head>
<body>

<nav>
  <button id="zaslony">ZASŁONY</button>
  <button id="firany">FIRANY</button>
  <button id="tasmy">TAŚMY</button>
  <button id="nici">NICI</button>
  <button id="kolkaDoZaslon">KÓŁKA DO ZASŁON</button>
  <button id="tasmaDoKolek">TAŚMY DO KÓŁEK</button>
  <button id="opcjeceny">CENY</button>
  <button id="konfiguratorWzorow">KONFIGURATOR WZORÓW</button>
  
  <?php if (isset($_SESSION['role']) && $_SESSION['role'] === 'admin'): ?>
  <button id="userManagement">UŻYTKOWNICY</button>
<?php endif; ?>
  
  
  <button onclick="logout()" class="logout-button" title="Wyloguj">
    <i class="fas fa-power-off"></i> WYLOGUJ
  </button>
  
</nav>
<div class="shopwyb" id="selectedShop">
    Wybrany sklep: <?php echo htmlspecialchars((string)$sklepLabel); ?>
  </div>

<?php if ($isAdmin): ?>
  <div id="adminStoreModalOverlay" style="display:none; position:fixed; inset:0; background: rgba(0,0,0,0.45); z-index: 999;">
    <div id="adminStoreModal" style="position:absolute; top:50%; left:50%; transform: translate(-50%, -50%); background:#fff; border-radius:12px; width:min(520px, calc(100vw - 32px)); box-shadow: 0 10px 30px rgba(0,0,0,0.25); padding: 18px 18px 16px;">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom: 12px;">
        <div style="font-weight:700; font-size: 16px;">Zmień sklep</div>
        <button type="button" id="adminStoreModalClose" style="border:none; background:transparent; font-size: 22px; line-height: 1; cursor:pointer; padding: 6px 8px;">&times;</button>
      </div>
      <form method="POST" style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
        <label for="admin_store" style="font-weight:600;">Sklep:</label>
        <select id="admin_store" name="admin_set_store_id" required style="flex: 1; min-width: 220px; padding: 10px; border-radius: 10px; border: 1px solid #d1d5db;">
          <option value="">-- wybierz sklep --</option>
          <?php foreach ($sklepy as $s): ?>
            <option value="<?= (int)$s['id'] ?>" <?= ($sklepId !== null && (int)$s['id'] === $sklepId) ? 'selected' : '' ?>>
              <?= htmlspecialchars($s['numer'] . ' - ' . $s['nazwa']) ?>
            </option>
          <?php endforeach; ?>
        </select>
        <button type="submit" style="padding: 10px 14px; border-radius: 10px; border: 1px solid #111827; background: #111827; color: #fff; cursor: pointer;">Ustaw</button>
      </form>
      <div style="margin-top: 10px; color: #6b7280; font-size: 12px;">Szybko: kliknij w nazwę sklepu w menu, wybierz sklep i zatwierdź.</div>
    </div>
  </div>

  <?php if ($sklepId === null): ?>
    <div style="padding:0 1rem; color:#b91c1c; font-weight:600;">
      Wybierz sklep, aby wyświetlać dane produktów.
    </div>
  <?php endif; ?>
<?php endif; ?>

<main id="content">
  <h1>Witaj!</h1>
  <p>Wybierz kategorię z menu, aby zobaczyć dane.</p>
</main>

<script>
document.addEventListener("DOMContentLoaded", function () {
  const isAdmin = <?php echo $isAdmin ? 'true' : 'false'; ?>;
  if (isAdmin) {
    const selectedShop = document.getElementById('selectedShop');
    const overlay = document.getElementById('adminStoreModalOverlay');
    const modal = document.getElementById('adminStoreModal');
    const closeBtn = document.getElementById('adminStoreModalClose');
    const select = document.getElementById('admin_store');

    function openAdminStoreModal() {
      if (!overlay) return;
      overlay.style.display = 'block';
      setTimeout(() => {
        select?.focus();
      }, 0);
    }

    function closeAdminStoreModal() {
      if (!overlay) return;
      overlay.style.display = 'none';
    }

    if (selectedShop && overlay && modal) {
      selectedShop.style.cursor = 'pointer';
      selectedShop.title = 'Kliknij, aby zmienić sklep';

      selectedShop.addEventListener('click', (e) => {
        e.preventDefault();
        openAdminStoreModal();
      });

      closeBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        closeAdminStoreModal();
      });

      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeAdminStoreModal();
      });

      document.addEventListener('keydown', (e) => {
        if (overlay.style.display === 'none') return;
        if (e.key === 'Escape') closeAdminStoreModal();
      });
    }
  }

  document.getElementById("zaslony")?.addEventListener("click", () => {
    loadModule("zaslony", "ZaslonyModule", "../scripts/zaslony.js", "../style/zaslony.css");
  });

  document.getElementById("firany")?.addEventListener("click", () => {
    loadModule("firany", "FiranyModule", "../scripts/firany.js", "../style/zaslony.css");
  });

  document.getElementById("kolkaDoZaslon")?.addEventListener("click", () => {
    loadModule("kolkadozaslon", "KolkaModule", "../scripts/kolka.js", "../style/zaslony.css");
  });

  document.getElementById("tasmaDoKolek")?.addEventListener("click", () => {
    loadModule("tasmykolek", "TasmyKolkaModule", "../scripts/tasmykolka.js", "../style/zaslony.css");
  });

  // NOWOŚĆ: przycisk "TAŚMY" obsługuje tasmymarszczace
  document.getElementById("tasmy")?.addEventListener("click", () => {
    loadModule("tasmymarszczace", "TasmyMarszczaceModule", "../scripts/tasmy_marszczace.js", "../style/zaslony.css");
  });

  document.getElementById("nici")?.addEventListener("click", () => {
    loadModule("nici", "NiciModule", "../scripts/nici.js", "../style/zaslony.css");
  });
  
  document.getElementById("opcjeceny")?.addEventListener("click", () => {
    loadModule("opcjeceny", "OpcjeCenyModule", "../scripts/opcjeceny.js", "../style/zaslony.css");
});

document.getElementById("konfiguratorWzorow")?.addEventListener("click", () => {
  loadModule("konfigurator_wzorow", "KonfiguratorWzorowModule", "../scripts/konfigurator_wzorow.js", "../style/konfigurator_wzorow.css");
});


document.getElementById("userManagement")?.addEventListener("click", () => {
  loadModule("uzytkownicy", "UserModule", "../scripts/uzytkownicy.js", "../style/uzytkownicy.css");
});



  function loadModule(phpFile, moduleName, jsFilePath, cssFilePath) {
    fetch(phpFile + ".php")
      .then(res => res.text())
      .then(html => {
        document.getElementById("content").innerHTML = html;

        const existingLink = document.querySelector("link[data-module-style]");
        if (existingLink) existingLink.remove();

        if (cssFilePath) {
          const link = document.createElement("link");
          link.rel = "stylesheet";
          link.href = cssFilePath + "?v=" + Date.now();
          link.setAttribute("data-module-style", "true");
          document.head.appendChild(link);
        }

        const existingScript = document.querySelector("script[src='" + jsFilePath + "']");
        if (existingScript) existingScript.remove();

        const script = document.createElement("script");
        script.src = jsFilePath + "?v=" + Date.now();
        script.onload = () => {
          if (typeof window[moduleName]?.initSearchListener === "function")
            window[moduleName].initSearchListener();
          if (typeof window[moduleName]?.initAddProductModal === "function")
            window[moduleName].initAddProductModal();
          if (typeof window[moduleName]?.initProductInputs === "function")
            window[moduleName].initProductInputs();
          if (typeof window[moduleName]?.initDeleteButtons === "function")
            window[moduleName].initDeleteButtons();
          if (typeof window[moduleName]?.initBuilder === "function")
            window[moduleName].initBuilder();
        };
        document.body.appendChild(script);
      });
  }
});

async function logout() {
  try {
    const response = await fetch('/NOWYKALKULATOR/backend/logout.php', {
      method: 'POST'
    });
    const result = await response.json();

    if (result.success) {
      console.log(result.message);
      window.location.href = '/NOWYKALKULATOR/index.php';
    } else {
      console.error("Błąd wylogowania:", result.message);
    }
  } catch (err) {
    console.error("Błąd sieci podczas wylogowania:", err);
  }
}
</script>

</body>
</html>
