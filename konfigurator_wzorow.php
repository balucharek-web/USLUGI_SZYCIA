<?php
header('Content-Type: text/html; charset=utf-8');
session_start();
if (!isset($_SESSION['role']) || !in_array($_SESSION['role'], ['admin', 'store'], true)) {
    http_response_code(403);
    exit('Brak dostępu');
}

$sklepId = isset($_SESSION['sklep_id']) ? (int)$_SESSION['sklep_id'] : 0;

if ($_SESSION['role'] !== 'admin' && $sklepId === 0) {
    http_response_code(400);
    exit('Brak wybranego sklepu');
}

require __DIR__ . "/db.php";

try {
    $scope = isset($_GET['scope']) ? (string)$_GET['scope'] : 'effective';
    if ($_SESSION['role'] !== 'admin') {
        $scope = 'effective';
    }

    if ($scope === 'global') {
        $stmt = safeQuery(
            $pdo,
            "SELECT * FROM wzory_obliczen WHERE sklep_id = 0 ORDER BY typ, styl, nazwa"
        );
        $wzory = $stmt->fetchAll();
    } else {
        $stmt = safeQuery(
            $pdo,
            "SELECT * FROM wzory_obliczen WHERE sklep_id IN (0, ?) ORDER BY typ, styl, nazwa, sklep_id DESC",
            [$sklepId]
        );
        $rowsRaw = $stmt->fetchAll();

        // preferuj sklepowe nad globalnymi (unikalne po typ+styl+nazwa)
        $byKey = [];
        foreach ($rowsRaw as $r) {
            $key = (string)$r['typ'] . '|' . (string)$r['styl'] . '|' . (string)$r['nazwa'];
            if (!isset($byKey[$key])) {
                $byKey[$key] = $r;
            }
        }

        $wzory = array_values($byKey);
    }
} catch (Exception $e) {
    error_log("Błąd podczas pobierania wzorów: " . $e->getMessage());
    $wzory = [];
}

$grupowaneWzory = [];
foreach ($wzory as $w) {
    $typ = $w['typ'];
    $styl = $w['styl'];
    
    if (!isset($grupowaneWzory[$typ])) {
        $grupowaneWzory[$typ] = [];
    }
    if (!isset($grupowaneWzory[$typ][$styl])) {
        $grupowaneWzory[$typ][$styl] = [];
    }
    
    $grupowaneWzory[$typ][$styl][] = $w;
}

function extractVariablesFromFormula($formula) {
    $availableVariables = [
        'szerokosc', 'wysokosc', 'obszycie', 'ilosc',
        'cm_na_metr',
        'kolka_na_metr',
        'ilosc_w_paczce',
        'rozmiar_tasma', 'marszczenie_tasma',
        'obszycieGora', 'szerokosc_szelki', 'wysokosc_szelki',
        'typ', 'IloscKolek', 'cenaKolka',
        'wysokosc_tunelu'
    ];
    
    $usedVariables = [];
    foreach ($availableVariables as $variable) {
        if (preg_match('/\b' . preg_quote($variable, '/') . '\b/', $formula)) {
            $usedVariables[] = $variable;
        }
    }
    
    return $usedVariables;
}

$variableConfig = [
    'szerokosc' => ['label' => 'Szerokość', 'icon' => 'arrows-alt-h', 'default' => 200],
    'wysokosc' => ['label' => 'Wysokość', 'icon' => 'arrows-alt-v', 'default' => 150],
    'obszycie' => ['label' => 'Obszycie', 'icon' => 'cut', 'default' => 5],
    'cm_na_metr' => ['label' => 'Cm na metr', 'icon' => 'ruler', 'default' => 100],
    'kolka_na_metr' => ['label' => 'Kółka na metr', 'icon' => 'ruler-horizontal', 'default' => 6],
    'ilosc' => ['label' => 'Ilość (legacy)', 'icon' => 'hashtag', 'default' => 10],
    'ilosc_w_paczce' => ['label' => 'Ilość w paczce', 'icon' => 'box', 'default' => 10],
    'cenaKolka' => ['label' => 'Cena kółka', 'icon' => 'euro-sign', 'default' => 2.5],
    'rozmiar_tasma' => ['label' => 'Rozmiar taśmy', 'icon' => 'ruler', 'default' => 3],
    'marszczenie_tasma' => ['label' => 'Marszczenie taśmy', 'icon' => 'compress-arrows-alt', 'default' => 2],
    'szerokosc_szelki' => ['label' => 'Szerokość szelki', 'icon' => 'arrows-alt-h', 'default' => 10],
    'wysokosc_szelki' => ['label' => 'Wysokość szelki', 'icon' => 'arrows-alt-v', 'default' => 10],
    'obszycieGora' => ['label' => 'Obszycie góra', 'icon' => 'cut', 'default' => 5],
    'wysokosc_tunelu' => ['label' => 'Wysokość tunelu', 'icon' => 'arrows-alt-v', 'default' => 8],
    'typ' => ['label' => 'Typ', 'icon' => 'cog', 'default' => 1],
    'IloscKolek' => ['label' => 'Ilość kółek', 'icon' => 'circle', 'default' => 20]
];

function getStyleIcon($style) {
    switch($style) {
        case 'kółka': return '○';
        case 'szelki': return '|||';
        case 'taśma': return '═';
        case 'zabki': return '▲';
        case 'tunel': return '□';
        default: return '●';
    }
}
?>

<div class="konfigurator-wzorow-root" data-sklep-id="<?= (int)$sklepId ?>" data-role="<?= htmlspecialchars((string)$_SESSION['role']) ?>">
<div class="calculator-container">
    <h2><i class="fas fa-calculator"></i> Konfigurator wzorów</h2>

    <?php if (isset($_SESSION['role']) && $_SESSION['role'] === 'admin'): ?>
    <?php $scopeUi = isset($_GET['scope']) ? (string)$_GET['scope'] : 'effective'; ?>
    <div class="scope-toggle" style="display:flex; gap:10px; justify-content:center; margin: 0 0 18px 0; flex-wrap:wrap;">
        <button type="button" class="action-btn" data-scope="effective" style="max-width:320px;" <?= $scopeUi !== 'global' ? 'data-active="1"' : '' ?>>Sklepowe</button>
        <button type="button" class="action-btn" data-scope="global" style="max-width:320px;" <?= $scopeUi === 'global' ? 'data-active="1"' : '' ?>>Globalne</button>
    </div>
    <?php endif; ?>
    
    <div class="search-container">
        <div class="search-box">
            <i class="fas fa-search search-icon"></i>
            <input type="text" id="searchInput" placeholder="Szukaj wzorów według typu, stylu, nazwy lub formuły..." class="search-input">
            <button id="clearSearch" class="clear-search-btn" style="display: none;">
                <i class="fas fa-times"></i>
            </button>
        </div>
        <div class="search-stats" id="searchStats" style="display: none;"></div>
    </div>
    
    <div id="wzoryContainer">
        <?php foreach ($grupowaneWzory as $typ => $style): ?>
            <div class="type-group expanded" data-type="<?= htmlspecialchars($typ) ?>">
                <div class="type-header" onclick="KonfiguratorWzorowModule.toggleTypeGroup(this)">
                    <div class="type-info">
                        <i class="fas fa-chevron-down type-chevron"></i>
                        <span class="type-icon"><?= $typ === 'zasłony' ? '🪟' : '🌿' ?></span>
                        <h2 class="type-title"><?= htmlspecialchars($typ) ?></h2>
                        <span class="type-count"><?= count(array_merge(...array_values($style))) ?> wzorów</span>
                    </div>
                </div>
                
                <div class="type-content">
                    <?php foreach ($style as $styl => $wzory_stylu): ?>
                        <div class="style-group" data-style="<?= htmlspecialchars($styl) ?>">
                            <div class="style-header" onclick="KonfiguratorWzorowModule.toggleStyleGroup(this)">
                                <div class="style-info">
                                    <i class="fas fa-chevron-right style-chevron"></i>
                                    <span class="style-icon"><?= getStyleIcon($styl) ?></span>
                                    <h3 class="style-title"><?= htmlspecialchars($styl) ?></h3>
                                    <span class="style-count"><?= count($wzory_stylu) ?></span>
                                </div>
                                <button class="add-formula-to-style" onclick="event.stopPropagation(); KonfiguratorWzorowModule.addFormulaToStyle('<?= htmlspecialchars($typ) ?>', '<?= htmlspecialchars($styl) ?>')" title="Dodaj wzór">
                                    <i class="fas fa-plus"></i>
                                </button>
                            </div>
                            
                            <div class="style-content">
                                <?php foreach ($wzory_stylu as $w): ?>
                                    <?php $usedVariables = extractVariablesFromFormula($w['wzor']); ?>
                                    <div class="wzor-card"
                                         data-id="<?= (int)$w['id'] ?>"
                                         data-formula="<?= htmlspecialchars($w['wzor']) ?>"
                                         data-variables='<?= json_encode($usedVariables) ?>'
                                         data-typ="<?= htmlspecialchars($w['typ']) ?>"
                                         data-styl="<?= htmlspecialchars($w['styl']) ?>"
                                         data-nazwa="<?= htmlspecialchars($w['nazwa']) ?>"
                                         data-sklep-id="<?= (int)$w['sklep_id'] ?>">
                                        <div class="wzor-header">
                                            <h3>
                                                <span class="wzor-name"><?= htmlspecialchars($w['nazwa']) ?></span>
                                            </h3>
                                            <div class="wzor-actions-header">
                                                <button class="toggle-wzor-btn" onclick="KonfiguratorWzorowModule.toggleWzorCard(this)" title="Rozwiń/Zwiń">
                                                    <i class="fas fa-chevron-down"></i>
                                                </button>
                                                <button class="delete-btn" data-id="<?= $w['id'] ?>" title="Usuń">
                                                    <i class="fas fa-trash"></i>
                                                </button>
                                            </div>
                                        </div>

                                        <div class="wzor-content">
                                            <div class="calculator-display">
                                                <div class="formula-display" contenteditable="true"><?= htmlspecialchars($w['wzor']) ?></div>
                                                <div class="formula-preview"></div>
                                            </div>

                                            <div class="calculator-grid">
                                                <button class="calc-btn number" data-value="7">7</button>
                                                <button class="calc-btn number" data-value="8">8</button>
                                                <button class="calc-btn number" data-value="9">9</button>
                                                <button class="calc-btn operator" data-value="/">/</button>
                                                <button class="calc-btn function clear-btn" data-action="clear">
                                                    <i class="fas fa-trash-alt"></i>
                                                </button>

                                                <button class="calc-btn number" data-value="4">4</button>
                                                <button class="calc-btn number" data-value="5">5</button>
                                                <button class="calc-btn number" data-value="6">6</button>
                                                <button class="calc-btn operator" data-value="*">Ă—</button>
                                                <button class="calc-btn function backspace-btn" data-action="backspace">
                                                    <i class="fas fa-backspace"></i>
                                                </button>

                                                <button class="calc-btn number" data-value="1">1</button>
                                                <button class="calc-btn number" data-value="2">2</button>
                                                <button class="calc-btn number" data-value="3">3</button>
                                                <button class="calc-btn operator" data-value="-">-</button>
                                                <button class="calc-btn function test-btn" data-action="test" title="Test">
                                                    <i class="fas fa-play"></i>
                                                </button>

                                                <button class="calc-btn number wide" data-value="0">0</button>
                                                <button class="calc-btn number" data-value=".">.</button>
                                                <button class="calc-btn operator" data-value="+">+</button>
                                                <button class="calc-btn function save-btn" data-action="save">
                                                    <i class="fas fa-save"></i>
                                                </button>

                                                <button class="calc-btn operator" data-value="(">(</button>
                                                <button class="calc-btn operator" data-value=")">)</button>
                                                <button class="calc-btn operator" data-value="^">^</button>
                                                <button class="calc-btn function" data-value="sqrt">âš</button>
                                                <button class="calc-btn function history-btn" data-action="history" title="Historia">
                                                    <i class="fas fa-history"></i>
                                                </button>

                                                <div class="variables-section">
                                                    <div class="variables-label">Zmienne:</div>
                                                    <div class="variables-grid">
                                                        <?php foreach ($usedVariables as $variable): ?>
                                                            <?php $config = $variableConfig[$variable]; ?>
                                                            <button class="calc-btn variable" data-value="<?= $variable ?>" title="<?= $config['label'] ?>">
                                                                <i class="fas fa-<?= $config['icon'] ?>"></i><br>
                                                                <span class="var-label"><?= htmlspecialchars($variable) ?></span>
                                                            </button>
                                                        <?php endforeach; ?>
                                                    </div>
                                                </div>
                                            </div>

                                            <div class="test-panel" style="display: none;">
                                                <h4><i class="fas fa-flask"></i> Test wzoru</h4>
                                                <div class="test-inputs">
                                                    <?php foreach ($usedVariables as $variable): ?>
                                                        <?php $config = $variableConfig[$variable]; ?>
                                                        <div class="test-input">
                                                            <label><?= htmlspecialchars($config['label']) ?></label>
                                                            <input type="number" 
                                                                   data-var="<?= $variable ?>" 
                                                                   value="<?= $config['default'] ?>">
                                                        </div>
                                                    <?php endforeach; ?>
                                                </div>
                                                <div class="test-result">
                                                    <strong>Wynik: <span class="result-value">-</span></strong>
                                                </div>
                                                <button class="calc-test-btn">Oblicz</button>
                                            </div>

                                            <div class="history-panel" style="display: none;">
                                                <h4><i class="fas fa-history"></i> Historia</h4>
                                                <div class="history-list"></div>
                                                <button class="clear-history-btn">Wyczyść</button>
                                            </div>

                                            <div class="wzor-actions">
                                                <button class="action-btn save-final" data-id="<?= $w['id'] ?>">
                                                    <i class="fas fa-save"></i> Zapisz
                                                </button>
                                                <button class="action-btn validate-formula">
                                                    <i class="fas fa-check-circle"></i> Sprawdź
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                <?php endforeach; ?>
                            </div>
                        </div>
                    <?php endforeach; ?>
                </div>
            </div>
        <?php endforeach; ?>
    </div>

    <div class="add-formula-container">
        <button class="add-formula-btn" onclick="KonfiguratorWzorowModule.openAddFormulaModal()">
            <i class="fas fa-plus"></i> Dodaj wzór
        </button>
    </div>
</div>

<div id="addFormulaModal" class="modal">
    <div class="modal-content">
        <span class="close" onclick="KonfiguratorWzorowModule.closeAddFormulaModal()">&times;</span>
        <h3>Dodaj nowy wzór</h3>
        <form id="addFormulaForm">
            <select name="typ" required>
                <option value="">Wybierz typ</option>
                <option value="zasłony">Zasłony</option>
                <option value="firany">Firany</option>
            </select>
            <select name="styl" required>
                <option value="">Wybierz styl</option>
                <option value="kółka">Kółka</option>
                <option value="szelki">Szelki</option>
                <option value="taśma">Taśma</option>
                <option value="zabki">Zabki</option>
                <option value="tunel">Tunel</option>
            </select>
            <input type="text" name="nazwa" placeholder="Nazwa wzoru" required>
            <textarea name="wzor" placeholder="Wzór matematyczny" required></textarea>
            <div class="available-variables">
                <small>Dostępne zmienne: szerokosc, wysokosc, obszycie, cm_na_metr, kolka_na_metr, ilosc_w_paczce, cenaKolka, rozmiar_tasma, marszczenie_tasma, szerokosc_szelki, wysokosc_szelki, obszycieGora, wysokosc_tunelu, typ, IloscKolek</small>
            </div>
            <button type="submit">Dodaj</button>
        </form>
    </div>
</div>

<div id="notification" class="notification"></div>


</div>
