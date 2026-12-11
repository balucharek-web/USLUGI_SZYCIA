<?php
/**
 * pomoc.php — Strona pomocy responsywna z wieloma screenshotami per sekcja.
 */

$screenshots = [
    'install'   => [
        'images/install-one.jpeg',
        'images/install-two.jpg',
   
    ],
    'generate'  => [
        'images/GENERATE-ONE.png',
        'images/GENERATE-TWO.png',
        'images/generate-tree.png'
    ],
    'panel'     => [
        'images/panel-one.png',
        'images/panel-two.png',
        'images/panel-tree.png',
    ],
];   

$videos = [  
    [
        'title' => 'WYKONANIE PROJEKTU',
        'youtube_id' => '6klXrHMxlro',
    ],
    [
        'title' => 'ZARZĄDZANIE PRODUKTAMI',
        'youtube_id' => 'F0A66TpffE0',
    ],
];

function esc($v) { return htmlspecialchars((string)$v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
?>

<!doctype html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
  <meta name="description" content="Pomoc — instrukcje instalacji, generowania projektów i obsługi panelu aplikacji">
  <link rel="icon" type="image/png" href="images/ico.png" width="80" height="80">
  <title>Pomoc — Aplikacja Krawiecka</title>
  <style>
    :root{
      --bg:#ffffff; --fg:#111827; --muted:#6b7280; --accent:#0ea5a4; --card:#f9fafb;
      --radius:12px; --gap:16px; --max-width:1100px;
      --container-padding:18px;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial;
    }
    @media (prefers-color-scheme: dark){
      :root{ --bg:#0b1220; --fg:#e6eef6; --muted:#94a3b8; --accent:#34d399; --card:#081025; }
    }
    *{box-sizing:border-box;max-width:100%}
    html,body{height:100%;overflow-x:hidden}
    body{margin:0;background:var(--bg);color:var(--fg);line-height:1.45}

    .shell{max-width:var(--max-width);margin:28px auto;padding:var(--container-padding)}
    header{display:flex;align-items:center;gap:12px;margin-bottom:18px;flex-wrap:wrap}
    .brand{flex:1}
    .brand h1{margin:0;font-size:1.25rem}
    .brand p{margin:0;color:var(--muted);font-size:0.9rem}

    .layout{display:grid;grid-template-columns:280px 1fr;gap:20px}
    @media (max-width:880px){.layout{grid-template-columns:1fr}}

    nav.card{background:var(--card);padding:12px;border-radius:12px}
    .nav-list{list-style:none;padding:0;margin:0}
    .nav-list li{margin:6px 0}
    .nav-list a{display:block;padding:8px;border-radius:8px;color:var(--fg)}
    .nav-list a:hover{background:rgba(0,0,0,0.04)}

    .mobile-toggle{display:none}
    @media (max-width:880px){
      .mobile-toggle{display:inline-flex;margin-bottom:10px}
      nav.card{display:none}
      nav.card.open{display:block}
    }

    section.card{background:var(--card);padding:18px;border-radius:12px;margin-bottom:16px}
    h2{margin-top:0}

    .steps{counter-reset:step;list-style:none;padding:0;margin:0}
    .steps li{display:flex;gap:12px;padding:12px;border-radius:8px;margin-bottom:10px;background:linear-gradient(180deg,rgba(0,0,0,0.02),transparent);align-items:flex-start}
    .steps li::before{counter-increment:step;content:counter(step);min-width:36px;height:36px;border-radius:999px;background:var(--accent);color:white;display:inline-flex;align-items:center;justify-content:center;font-weight:600}

    .screenshot{max-width:100%;height:auto;border-radius:8px;border:1px solid rgba(0,0,0,0.06)}
    .screenshot-wrap{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px;margin-top:12px}

    .video-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:12px;margin-top:12px}
    .video-card{background:rgba(0,0,0,0.02);border:1px solid rgba(0,0,0,0.06);border-radius:10px;padding:12px}
    .video-title{margin:0 0 10px 0;font-weight:600}
    video.player{width:100%;height:auto;border-radius:8px;display:block;background:#000}

    .video-frame{position:relative;width:100%;padding-top:56.25%;border-radius:8px;overflow:hidden;background:#000}
    .video-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}

    footer{margin-top:18px;color:var(--muted);font-size:0.9rem}
  </style>
</head>
<body>
<div class="shell">
  <header>
    <div style="width:56px;height:56px;border-radius:10px;background:linear-gradient(135deg,var(--accent),#06b6d4);display:flex;align-items:center;justify-content:center;color:white;font-weight:700">A</div>
    <div class="brand">
      <h1>Pomoc — Aplikacja</h1>
      <p class="muted">Instrukcje instalacji, generowania projektów i obsługi panelu</p>
    </div>
    <div style="margin-left:auto">
      <button class="mobile-toggle" id="mobileMenuBtn">☰ Menu</button>
    </div>
  </header>

  <div class="layout">
    <nav id="sideNav" class="card">
      <ul class="nav-list">
        <li><a href="#installation">Instalacja aplikacji</a></li>
        <li><a href="#generation">Generowanie projektów</a></li>
        <li><a href="#panel">Obsługa panelu</a></li>
        <li><a href="#videos">Filmy instruktażowe</a></li>
        <li><a href="#faq">Kontakt</a></li>
      </ul>
    </nav>

    <main>
      <section id="installation" class="card">
        <h2>Instalacja aplikacji (urządzenia mobilne)</h2>
        <ol class="steps">
          <li>Otwórz na telefonie poniższy link<a href="https://projektuslugszycia.cba.pl/NOWYKALKULATOR/index.php"> SZYCIE + </a></li>
          <li>Kliknij zainstaluj w wyskakującym oknie</li>
          <li>Aplikacja zainstaluje się automatycznie i pojawi się na ekranie urządzenia</li>
        </ol>
        <div class="screenshot-wrap">
          <?php foreach($screenshots['install'] as $path): ?>
            <img src="<?= esc($path) ?>" class="screenshot" alt="Zrzut instalacji">
          <?php endforeach; ?>
        </div>
      </section>

      <section id="generation" class="card">
        <h2>Generowanie projektów</h2>
        <ol class="steps">
          <li>Wybierz z menu rodzaj projektu</li>
          <li>Wypełnij formularz i wygeneruj projekt</li>
          <li>WAŻNE! W FORMULARZU WPISUJEMY WARTOŚCI TAKIE JAKIE KLIENT CHCĘ NA GOTOWO!</li>
          <li>Żółte pola, możemy edytować po wygenerowaniu projektu, robimy to tylko w przypadku ze jakakolwiek cena nie zgadza się z ceną z Pyxis. UWAGA! Cena zmieni się tylko w projekcie, aby ją zmienić na stałe trzeba ja zmienić w panelu</li>
          <li>Drukujemy projekt w dwóch kopiach, jedna kopia dla klienta jedna dla krawcowej</li>
        </ol>
        <div class="screenshot-wrap">
          <?php foreach($screenshots['generate'] as $path): ?>
            <img src="<?= esc($path) ?>" class="screenshot" alt="Zrzut generowania">
          <?php endforeach; ?>
        </div>
      </section>

      <section id="panel" class="card">
        <h2>Obsługa panelu</h2>
        <ul>
          <li>Logujemy się na stronie głównej </li>
          <li>wybieramy z menu opcje która nas interesuje</li>
          <li>Zmiany w panelu zapisują się automatycznie</li>
        </ul>
        <div class="screenshot-wrap">
          <?php foreach($screenshots['panel'] as $path): ?>
            <img src="<?= esc($path) ?>" class="screenshot" alt="Zrzut panelu">
          <?php endforeach; ?>
        </div>
      </section>

      <section id="videos" class="card">
        <h2>Filmy instruktażowe</h2>
        <div class="video-grid">
          <?php foreach($videos as $v): ?>
            <div class="video-card">
              <p class="video-title"><?= esc($v['title'] ?? 'Film instruktażowy') ?></p>
              <?php if(!empty($v['youtube_id'])): ?>
                <div class="video-frame">
                  <iframe
                    src="https://www.youtube-nocookie.com/embed/<?= esc($v['youtube_id']) ?>"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowfullscreen
                    title="<?= esc($v['title'] ?? 'Film instruktażowy') ?>"
                  ></iframe>
                </div>
              <?php else: ?>
                <video class="player" controls playsinline preload="metadata">
                  <source src="<?= esc($v['src'] ?? '') ?>" type="<?= esc($v['type'] ?? 'video/mp4') ?>">
                  Twoja przeglądarka nie wspiera odtwarzania wideo.
                </video>
              <?php endif; ?>
            </div>
          <?php endforeach; ?>
        </div>
      </section>

      <section id="faq" class="card">
        <h2>Kontakt</h2>
        <ul>
          <li>W razie problemów wyślij email pod abaluch@leroymerlin.pl lub zadzwoń pod numer <br>512 - 489 -469</li>
        </ul>
      </section>

      <footer>
        <div class="muted">Wersja dokumentu: 1.3</div>
      </footer>
    </main>
  </div>
</div>

<script>
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const sideNav = document.getElementById('sideNav');
  mobileBtn.addEventListener('click', ()=>{
    sideNav.classList.toggle('open');
  });
</script>
</body>
</html>		