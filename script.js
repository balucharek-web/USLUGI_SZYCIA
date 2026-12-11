document.addEventListener('DOMContentLoaded', () => {
  const debugEnabled = (() => {
    try {
      return new URLSearchParams(window.location.search).has('debug');
    } catch (e) {
      return false;
    }
  })();

  const ensureDebugOverlay = () => {
    if (!debugEnabled) return null;
    let el = document.getElementById('layoutDebug');
    if (!el) {
      el = document.createElement('div');
      el.id = 'layoutDebug';
      el.style.position = 'fixed';
      el.style.left = '8px';
      el.style.right = '8px';
      el.style.bottom = '8px';
      el.style.zIndex = '2147483647';
      el.style.background = 'rgba(0,0,0,0.85)';
      el.style.color = '#fff';
      el.style.fontSize = '12px';
      el.style.lineHeight = '1.3';
      el.style.padding = '8px 10px';
      el.style.borderRadius = '8px';
      el.style.fontFamily = 'monospace';
      el.style.whiteSpace = 'pre-wrap';
      el.style.maxHeight = '40vh';
      el.style.overflow = 'auto';
      el.style.pointerEvents = 'none';
      document.body.appendChild(el);
    }
    return el;
  };

  const applyDeviceLayoutClasses = () => {
    const root = document.documentElement;
    const ua = navigator.userAgent || '';
    const uaDataMobile = (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean')
      ? navigator.userAgentData.mobile
      : null;

    const isLikelyPhoneUA = /Mobi|Android|iPhone|iPod|Windows Phone/i.test(ua);
    const isPhone = (uaDataMobile === true) || (uaDataMobile === null && isLikelyPhoneUA);

    const hasCoarsePointer = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const isPortrait = window.matchMedia && window.matchMedia('(orientation: portrait)').matches;
    const vw = Math.min(window.innerWidth || 0, window.innerHeight || 0);
    const isTablet = !isPhone && hasCoarsePointer && vw > 599 && vw <= 1024;

    root.classList.toggle('is-phone', Boolean(isPhone));
    root.classList.toggle('is-tablet-portrait', Boolean(isTablet && isPortrait));

    const overlay = ensureDebugOverlay();
    if (overlay) {
      const app = document.querySelector('.app-container');
      const sections = document.querySelector('.content-sections');
      const sidebar = document.querySelector('.sidebar');
      const appCS = app ? getComputedStyle(app) : null;
      const sectionsCS = sections ? getComputedStyle(sections) : null;
      const sidebarCS = sidebar ? getComputedStyle(sidebar) : null;

      overlay.textContent = [
        '[layout-debug] (add ?debug=1 to URL)',
        `url=${window.location.href}`,
        `inner=${window.innerWidth}x${window.innerHeight}`,
        `orientation=${isPortrait ? 'portrait' : 'landscape'}`,
        `uaDataMobile=${uaDataMobile}`,
        `isPhone=${isPhone} isTablet=${isTablet} coarse=${hasCoarsePointer}`,
        `html.class=${root.className}`,
        '',
        `.app-container: display=${appCS?.display || 'n/a'} flexDir=${appCS?.flexDirection || 'n/a'} width=${appCS?.width || 'n/a'}`,
        `.content-sections: display=${sectionsCS?.display || 'n/a'} flexDir=${sectionsCS?.flexDirection || 'n/a'}`,
        `.sidebar: width=${sidebarCS?.width || 'n/a'} position=${sidebarCS?.position || 'n/a'}`,
      ].join('\n');
    }

    try {
      console.log('[layout]', {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        orientation: isPortrait ? 'portrait' : 'landscape',
        uaDataMobile,
        isPhone,
        isTablet,
        hasCoarsePointer,
        classes: root.className
      });
    } catch (e) {
    }
  };

  applyDeviceLayoutClasses();
  window.addEventListener('resize', applyDeviceLayoutClasses);
  window.addEventListener('orientationchange', applyDeviceLayoutClasses);

  const formContainer = document.getElementById('form-container');
  const title = document.getElementById('project-title');

  const normalizeNiciText = (raw) => String(raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');

  let niciCache = null;
  async function loadNiciList() {
    if (Array.isArray(niciCache)) return niciCache;
    const res = await fetch('backend/get_nici.php');
    const data = await res.json();
    niciCache = Array.isArray(data) ? data : [];
    return niciCache;
  }

  function renderNiciSelectedList(form, items) {
    const container = form.querySelector('[data-nici-selected]');
    const hidden = form.querySelector('input[name="nici_items"]');
    if (!container || !hidden) return;
    hidden.value = JSON.stringify(items);
    container.innerHTML = '';

    items.forEach((it, idx) => {
      const row = document.createElement('div');
      row.className = 'nici-selected-row';

      const label = document.createElement('div');
      label.className = 'nici-selected-label';
      const kolor = (it.kolor ?? '').toString().trim();
      label.textContent = `${it.referencja || ''} | ${it.ean || ''} | ${it.opis || ''}${kolor ? ' | ' + kolor : ''}`;

      const qty = document.createElement('input');
      qty.type = 'number';
      qty.min = '0';
      qty.step = '1';
      qty.value = String(it.qty ?? 1);
      qty.className = 'nici-selected-qty';
      qty.addEventListener('input', () => {
        const n = Math.max(0, parseInt(qty.value || '0', 10) || 0);
        items[idx].qty = n;
        hidden.value = JSON.stringify(items);
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'nici-remove-btn';
      del.textContent = 'Usuń';
      del.addEventListener('click', () => {
        items.splice(idx, 1);
        renderNiciSelectedList(form, items);
      });

      row.appendChild(label);
      row.appendChild(qty);
      row.appendChild(del);
      container.appendChild(row);
    });
  }

  async function setupNiciPicker(form) {
    const searchInput = form.querySelector('input[name="nici_search"]');
    const suggestionBox = form.querySelector('[data-nici-suggestions]');
    const hidden = form.querySelector('input[name="nici_items"]');
    if (!searchInput || !suggestionBox || !hidden) return;

    let items = [];
    try {
      const raw = hidden.value ? JSON.parse(hidden.value) : [];
      if (Array.isArray(raw)) items = raw;
    } catch (e) {
    }
    renderNiciSelectedList(form, items);

    const nicis = await loadNiciList();

    const closeSuggestions = () => {
      suggestionBox.innerHTML = '';
      suggestionBox.classList.remove('open');
    };

    searchInput.addEventListener('input', () => {
      const q = normalizeNiciText(searchInput.value);
      if (q.length < 2) {
        closeSuggestions();
        return;
      }

      const matches = nicis.filter(n => {
        const ref = normalizeNiciText(n.referencja);
        const ean = normalizeNiciText(n.ean);
        const opis = normalizeNiciText(n.opis);
        const kolor = normalizeNiciText(n.kolor);
        return ref.includes(q) || ean.includes(q) || opis.includes(q) || kolor.includes(q);
      }).slice(0, 30);

      suggestionBox.innerHTML = '';
      matches.forEach(n => {
        const item = document.createElement('div');
        item.style.padding = '6px 8px';
        item.style.cursor = 'pointer';
        item.style.borderBottom = '1px solid #eee';
        const kolor = (n.kolor ?? '').toString().trim();
        item.textContent = `${n.referencja || ''} | ${n.ean || ''} | ${n.opis || ''}${kolor ? ' | ' + kolor : ''}`;
        item.addEventListener('click', () => {
          items.push({
            id: n.id,
            referencja: n.referencja,
            ean: n.ean,
            opis: n.opis,
            cena: n.cena,
            kolor: n.kolor,
            qty: 1,
          });
          renderNiciSelectedList(form, items);
          searchInput.value = '';
          closeSuggestions();
        });
        suggestionBox.appendChild(item);
      });

      suggestionBox.classList.toggle('open', Boolean(matches.length));
    });

    document.addEventListener('click', (e) => {
      if (!form.contains(e.target)) return;
      if (e.target === searchInput || suggestionBox.contains(e.target)) return;
      closeSuggestions();
    });
  }

  // Toggle sekcji grupowych
 document.querySelectorAll('.group-toggle').forEach(toggle => {
  toggle.addEventListener('click', () => {
    const group = toggle.parentElement;
    const allGroups = document.querySelectorAll('.group-toggle');

    // zamknij wszystkie inne grupy
    allGroups.forEach(t => {
      if (t.parentElement !== group) {
        t.parentElement.classList.remove('open');
      }
    });

    // przełącz aktualną
    group.classList.toggle('open');
  });
});




let deferredPrompt;
const installModal = document.getElementById('installModal');
const installBtn = document.getElementById('installBtn');
const closeInstallModal = document.getElementById('closeInstallModal');

// Funkcja sprawdzająca urządzenie mobilne
function isMobile() {
  return /Mobi|Android/i.test(navigator.userAgent);
}

// Wyświetl modal tylko na mobilnych i jeśli modal wyboru sklepu nie jest aktywny
window.addEventListener('beforeinstallprompt', (e) => {
  if (!isMobile()) return;

  const storeModal = document.querySelector('.modal-overlay');
  if (storeModal) return; // nie pokazuj jeśli modal sklepu jest aktywny

  e.preventDefault();
  deferredPrompt = e;
  installModal.classList.add('show'); // animacja wysunięcia
});

// Kliknięcie "Zainstaluj"
installBtn.addEventListener('click', async () => {
  installModal.classList.remove('show');
  if (deferredPrompt) {
    deferredPrompt.prompt();
    const choiceResult = await deferredPrompt.userChoice;
    console.log(`Użytkownik wybrał: ${choiceResult.outcome}`);
    deferredPrompt = null;
  }
});

// Zamknięcie modala bez instalacji
closeInstallModal.addEventListener('click', () => {
  installModal.classList.remove('show');
});

// Kliknięcie poza modal – zamknięcie
window.addEventListener('click', (e) => {
  if (e.target === installModal) {
    installModal.classList.remove('show');
  }
});

// Rejestracja Service Workera
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/NOWYKALKULATOR/sw.js')
      .then(() => console.log('Service Worker zarejestrowany'))
      .catch(err => console.log('Błąd rejestracji SW:', err));
  });
}







// Obsługa przycisków wyboru typu i stylu
document.querySelectorAll('.submenu button').forEach(button => {
  button.addEventListener('click', () => {
    const type = button.getAttribute('data-type');
    const style = button.getAttribute('data-style');
    title.textContent = `Projekt: ${type} na ${style.toLowerCase()}`;
    loadForm(type, style);

    // 🔽 Zamknij całe menu po kliknięciu podopcji
    document.querySelectorAll('.group-toggle').forEach(t => {
      t.parentElement.classList.remove('open');
    });
  });
});




  // Funkcja tworząca tabelę wyników jeśli brak
  function createResultTableIfNeeded(formKey) {
    let section = document.querySelector('.future-section');
    let tableId = `table-${formKey}`;
    let existingTable = section.querySelector(`#${tableId}`);

    if (!existingTable) {
      const container = document.createElement('div');
     

      const table = document.createElement('table');
      table.id = tableId;
      table.style.borderCollapse = 'collapse';
      table.style.width = '100%';
      table.style.marginTop = '10px';
      table.style.border = '1px solid #000';
      table.innerHTML = `
        <thead>
          <tr>
            <th style="border: 1px solid #000; padding: 4px;">Referencja</th>
            <th style="border: 1px solid #000; padding: 4px;">Opis</th>
            <th style="border: 1px solid #000; padding: 4px;">Cena jedostkowa</th>
            <th style="border: 1px solid #000; padding: 4px;">Ilość (mb)</th>
            <th style="border: 1px solid #000; padding: 4px;">Suma</th>
          </tr>
        </thead>
        <tbody></tbody>
      `;

      
      container.appendChild(table);
      section.appendChild(container);
    }
  }

  function normalizeResultTableStyles(table) {
    if (!table) return;
    try {
      table.querySelectorAll('th, td').forEach(cell => {
        const bg = cell.style.backgroundColor;
        cell.style.border = '';
        cell.style.padding = '';
        cell.style.fontSize = '';
        cell.style.textAlign = '';
        cell.style.whiteSpace = '';
        cell.style.backgroundColor = bg;
      });
    } catch (e) {
    }
  }
  
  
  
  
  
  
  
function drawCurtainSVGFromInputs(form, container, style, type) {

  const getNum = (name, defaultVal = null) => {
    const el = form.querySelector(`[name="${name}"]`);
    if (!el) return defaultVal;
    const raw = el.value;
    if (raw === '' || raw == null) return defaultVal;
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : defaultVal;
  };

  const szerokosc = parseFloat(form.querySelector('[name="szerokosc"]').value) || 200;
  const wysokosc = parseFloat(form.querySelector('[name="wysokosc"]').value) || 300;
  const obszycie  = getNum('obszycie', null);
  const zawieszenie = form.querySelector('[name="zawieszenie"]')?.value || "gora";
  const obszycieGora = parseFloat(form.querySelector('[name="obszycie_gora"]')?.value || 0);
  const kryza = form.querySelector('[name="kryza"]')?.value || '';

  const svgWidth = 400;
  const svgHeight = 500;

  const rectX = 73;
  const rectY = 67;
  const rectWidth = 250;
  const rectHeight = 300;

  const kolkaCount = 12;
  const kolkaSpacing = 20;
  const koloRadius = 5;
  const kolkaHeight = 12;
  const visibleWidth = (kolkaCount - 1) * kolkaSpacing;
  const centerOffset = (rectWidth - visibleWidth) / 2;
  const firstKoloX = rectX + centerOffset - koloRadius;
  const kolkaBottomY = rectY + kolkaHeight + koloRadius;

  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${svgWidth} ${svgHeight}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.style.width = "100%";
  svg.style.height = "auto";
  svg.style.maxWidth = "500px";

  // Markery strzałek
  const defs = document.createElementNS(svg.namespaceURI, "defs");
  defs.innerHTML = `
    <marker id="arrow-right" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto">
      <path d="M0,0 L10,5 L0,10 Z" fill="black"/>
    </marker>
    <marker id="arrow-left" markerWidth="10" markerHeight="10" refX="5" refY="5" orient="auto">
      <path d="M10,0 L0,5 L10,10 Z" fill="black"/>
    </marker>
  `;
  svg.appendChild(defs);

  // Prostokąt zasłony
  if (style === 'Szelki') {
    const lines = [
      [rectX, rectY, rectX, rectY + rectHeight],
      [rectX + rectWidth, rectY, rectX + rectWidth, rectY + rectHeight],
      [rectX, rectY + rectHeight, rectX + rectWidth, rectY + rectHeight]
    ];
    lines.forEach(([x1, y1, x2, y2]) => {
      const line = document.createElementNS(svg.namespaceURI, "line");
      line.setAttribute("x1", x1);
      line.setAttribute("y1", y1);
      line.setAttribute("x2", x2);
      line.setAttribute("y2", y2);
      line.setAttribute("stroke", "black");
      line.setAttribute("stroke-width", 2);
      svg.appendChild(line);
    });
  } else {
    const rect = document.createElementNS(svg.namespaceURI, "rect");
    rect.setAttribute("x", rectX);
    rect.setAttribute("y", rectY);
    rect.setAttribute("width", rectWidth);
    rect.setAttribute("height", rectHeight);
    rect.setAttribute("fill", "white");
    rect.setAttribute("stroke", "black");
    rect.setAttribute("stroke-width", 2);
    svg.appendChild(rect);
  }

  // Obszycie dolne – rect zawsze
  const obszycieRect = document.createElementNS(svg.namespaceURI, "rect");
  obszycieRect.setAttribute("x", rectX);
  obszycieRect.setAttribute("y", rectY + rectHeight);
  obszycieRect.setAttribute("width", rectWidth);
  obszycieRect.setAttribute("height", 20);
  obszycieRect.setAttribute("fill", "white");
  obszycieRect.setAttribute("stroke", "black");
  obszycieRect.setAttribute("stroke-width", 2);
  svg.appendChild(obszycieRect);



const curtainType = (type || '').toString().trim().toLowerCase();

if (curtainType !== 'firany' && obszycie !== null) {
  const obszycieText = document.createElementNS(svg.namespaceURI, "text");
  obszycieText.setAttribute("font-size", "12");
  obszycieText.setAttribute("text-anchor", "middle");
  obszycieText.setAttribute("x", rectX + rectWidth / 2);
  obszycieText.setAttribute("y", rectY + rectHeight + 15);
  obszycieText.textContent = `Obszycie dolne: ${obszycie} cm`;
  svg.appendChild(obszycieText);
}

  // Linia szerokości
  const liniaW = document.createElementNS(svg.namespaceURI, "line");
  liniaW.setAttribute("x1", rectX + 7);
  liniaW.setAttribute("x2", rectX + rectWidth - 7);
  liniaW.setAttribute("y1", rectY - 10);
  liniaW.setAttribute("y2", rectY - 10);
  liniaW.setAttribute("stroke", "black");
  liniaW.setAttribute("marker-start", "url(#arrow-left)");
  liniaW.setAttribute("marker-end", "url(#arrow-right)");
  svg.appendChild(liniaW);

  const liniaP = document.createElementNS(svg.namespaceURI, "line");
  liniaP.setAttribute("x1", rectX);
  liniaP.setAttribute("x2", rectX + rectWidth);
  liniaP.setAttribute("y1", rectY + 25);
  liniaP.setAttribute("y2", rectY + 25);
  liniaP.setAttribute("stroke", "black");
  svg.appendChild(liniaP);

  // Pozycje linii wysokości i przerywanych
  let lineTopY;
  let dashLines;

  if (style === 'Szelki') {
    if (zawieszenie === "dol") {
      lineTopY = kolkaBottomY + 7;
      dashLines = [
        [rectX - 20, lineTopY, firstKoloX, lineTopY],
        [rectX, rectY, rectX, rectY - 20],
        [rectX + rectWidth, rectY, rectX + rectWidth, rectY - 20],
        [rectX, rectY + rectHeight + 20, rectX - 20, rectY + rectHeight + 20]
      ];
    } else {
      lineTopY = rectY;
      dashLines = [
        [rectX, rectY, rectX - 20, rectY],
        [rectX, rectY, rectX, rectY - 20],
        [rectX + rectWidth, rectY, rectX + rectWidth, rectY - 20],
        [rectX, rectY + rectHeight + 20, rectX - 20, rectY + rectHeight + 20]
      ];
    }
  } else if (style === 'Taśma') {
    if (zawieszenie === "dol") {
      lineTopY = kolkaBottomY + 7;
      dashLines = [
        [rectX - 20, lineTopY, firstKoloX, lineTopY],
        [rectX, rectY, rectX, rectY - 20],
        [rectX + rectWidth, rectY, rectX + rectWidth, rectY - 20],
        [rectX, rectY + rectHeight + 20, rectX - 20, rectY + rectHeight + 20]
      ];
    } else {
      lineTopY = rectY;
      dashLines = [
        [rectX, rectY, rectX - 20, rectY],
        [rectX, rectY, rectX, rectY - 20],
        [rectX + rectWidth, rectY, rectX + rectWidth, rectY - 20],
        [rectX, rectY + rectHeight + 20, rectX - 20, rectY + rectHeight + 20]
      ];
    }
  } else {
    if (zawieszenie === "dol") {
      lineTopY = kolkaBottomY;
      dashLines = [
        [rectX - 20, lineTopY, firstKoloX, lineTopY],
        [rectX, rectY, rectX, rectY - 20],
        [rectX + rectWidth, rectY, rectX + rectWidth, rectY - 20],
        [rectX, rectY + rectHeight + 20, rectX - 20, rectY + rectHeight + 20]
      ];
    } else {
      lineTopY = rectY;
      dashLines = [
        [rectX, rectY, rectX - 20, rectY],
        [rectX, rectY, rectX, rectY - 20],
        [rectX + rectWidth, rectY, rectX + rectWidth, rectY - 20],
        [rectX, rectY + rectHeight + 20, rectX - 20, rectY + rectHeight + 20]
      ];
    }
  }

  // Linie przerywane
  dashLines.forEach(([x1, y1, x2, y2]) => {
    const line = document.createElementNS(svg.namespaceURI, "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    line.setAttribute("stroke", "black");
    line.setAttribute("stroke-dasharray", "3.5");
    line.setAttribute("stroke-width", "2");
    svg.appendChild(line);
  });

  // Linia wysokości
  const liniaH = document.createElementNS(svg.namespaceURI, "line");
  liniaH.setAttribute("x1", rectX - 10);
  liniaH.setAttribute("x2", rectX - 10);
  liniaH.setAttribute("y1", lineTopY + 7);
  liniaH.setAttribute("y2", rectY + rectHeight + 12);
  liniaH.setAttribute("stroke", "black");
  liniaH.setAttribute("marker-start", "url(#arrow-left)");
  liniaH.setAttribute("marker-end", "url(#arrow-right)");
  svg.appendChild(liniaH);

  // Tekst szerokości
  const widthText = document.createElementNS(svg.namespaceURI, "text");
  widthText.setAttribute("text-anchor", "middle");
  widthText.setAttribute("font-size", "12");
  widthText.setAttribute("x", rectX + rectWidth / 2);
  widthText.setAttribute("y", rectY - 20);
  widthText.textContent = `Szerokość: ${szerokosc} cm`;
  svg.appendChild(widthText);

  // Tekst wysokości
  const heightText = document.createElementNS(svg.namespaceURI, "text");
  heightText.setAttribute("font-size", "12");
  heightText.setAttribute("text-anchor", "middle");
  heightText.setAttribute("transform", `rotate(-90)`);
  heightText.setAttribute("x", -1 * (lineTopY + (rectY + rectHeight - lineTopY) / 2));
  heightText.setAttribute("y", rectX - 20);
  heightText.textContent = `Wysokość: ${wysokosc} cm`;
  svg.appendChild(heightText);

  // Środkowy tekst – ilość sztuk
  const ilosc = parseInt(form.querySelector('[name="ilosc"]')?.value || '1');

  function odmianaSztuka(n) {
    if (n === 1) return '1 sztuka';
    if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) return `${n} sztuki`;
    return `${n} sztuk`;
  }

  const textMiddle = document.createElementNS(svg.namespaceURI, "text");
  textMiddle.setAttribute("text-anchor", "middle");
  textMiddle.setAttribute("font-size", "14");
  textMiddle.setAttribute("x", rectX + rectWidth / 2);
  textMiddle.setAttribute("y", rectY + rectHeight / 2);
  textMiddle.textContent = odmianaSztuka(ilosc);
  svg.appendChild(textMiddle);

  // Dodatki dla stylów
  if (style === 'Kółka') drawKolka(svg, rectX, rectY, rectWidth);
  if (style === 'Taśma') drawIksy(svg, rectX, rectY, rectWidth);

  if (style === 'Żabki') {
    const obszycieTextTop = document.createElementNS(svg.namespaceURI, "text");
    obszycieTextTop.setAttribute("font-size", "12");
    obszycieTextTop.setAttribute("text-anchor", "middle");
    obszycieTextTop.setAttribute("x", rectX + rectWidth / 2);
    obszycieTextTop.setAttribute("y", rectY + 17);
    obszycieTextTop.textContent = `Obszycie górne: ${obszycieGora} cm`;
    svg.appendChild(obszycieTextTop);
  }

  if (style === 'Szelki') {
    const szerokoscSzelki = 15;
    const wysokoscSzelki = 25;
    const iloscSzelek = 8;
    const startX = rectX;
    const spacing = (rectWidth - szerokoscSzelki) / (iloscSzelek - 1);
    const posY = rectY - 1;
    for (let i = 0; i < iloscSzelek; i++) {
      const x = startX + i * spacing;
      const szelka = document.createElementNS(svg.namespaceURI, "rect");
      szelka.setAttribute("x", x);
      szelka.setAttribute("y", posY);
      szelka.setAttribute("width", szerokoscSzelki);
      szelka.setAttribute("height", wysokoscSzelki);
      szelka.setAttribute("fill", "black");
      svg.appendChild(szelka);
    }
  }

  if (style === 'Tunel') {
    const wysokoscTunelu = parseFloat(form.querySelector('[name="wysokosc_tunelu"]')?.value || 0);
    const tunelText = document.createElementNS(svg.namespaceURI, "text");
    tunelText.setAttribute("font-size", "12");
    tunelText.setAttribute("text-anchor", "middle");
    tunelText.setAttribute("x", rectX + rectWidth / 2);
    tunelText.setAttribute("y", rectY + 17);
    tunelText.textContent = `Tunel: ${wysokoscTunelu} cm`;
    svg.appendChild(tunelText);
  }

  if (kryza && zawieszenie === 'dol' && style === 'Taśma') {
    const kryzaText = document.createElementNS(svg.namespaceURI, "text");
    kryzaText.setAttribute("font-size", "14");
    kryzaText.setAttribute("text-anchor", "middle");
    kryzaText.setAttribute("x", rectX + rectWidth / 2);
    kryzaText.setAttribute("y", rectY + 17);
    kryzaText.textContent = `KRYZA: ${kryza} cm`;
    svg.appendChild(kryzaText);
  }

  container.innerHTML = '';
  container.appendChild(svg);
}

// Funkcje pomocnicze
function drawKolka(svg, rectX, rectY, rectWidth) {
  const kolkaCount = 12;
  const kolkaSpacing = 20;
  const koloRadius = 5;
  const visibleWidth = (kolkaCount - 1) * kolkaSpacing;
  const centerOffset = (rectWidth - visibleWidth) / 2;
  const koloY = rectY + 12;
  for (let i = 0; i < kolkaCount; i++) {
    const circle = document.createElementNS(svg.namespaceURI, "circle");
    const cx = rectX + centerOffset + i * kolkaSpacing;
    circle.setAttribute("cx", cx);
    circle.setAttribute("cy", koloY);
    circle.setAttribute("r", koloRadius);
    circle.setAttribute("stroke", "black");
    circle.setAttribute("fill", "none");
    svg.appendChild(circle);
  }
}

function drawIksy(svg, rectX, rectY, rectWidth) {
  const iksyCount = 12;
  const iksySpacing = 20;
  const iksySize = 12;
  const visibleWidth = (iksyCount - 1) * iksySpacing;
  const centerOffset = (rectWidth - visibleWidth) / 2;
  const posY = rectY + 12;
  for (let i = 0; i < iksyCount; i++) {
    const cx = rectX + centerOffset + i * iksySpacing;
    const line1 = document.createElementNS(svg.namespaceURI, "line");
    line1.setAttribute("x1", cx - iksySize / 2);
    line1.setAttribute("y1", posY - iksySize / 2);
    line1.setAttribute("x2", cx + iksySize / 2);
    line1.setAttribute("y2", posY + iksySize / 2);
    line1.setAttribute("stroke", "black");
    line1.setAttribute("stroke-width", "2");
    const line2 = document.createElementNS(svg.namespaceURI, "line");
    line2.setAttribute("x1", cx + iksySize / 2);
    line2.setAttribute("y1", posY - iksySize / 2);
    line2.setAttribute("x2", cx - iksySize / 2);
    line2.setAttribute("y2", posY + iksySize / 2);
    line2.setAttribute("stroke", "black");
    line2.setAttribute("stroke-width", "2");
    svg.appendChild(line1);
    svg.appendChild(line2);
  }
}







 function loadForm(type, style) {
  const form = document.createElement('form');
  const formKey = `${type}-${style}`;
  form.dataset.formKey = formKey;
  form.id = `form-${formKey.toLowerCase()}`;
  form.style.position = 'relative';

  document.querySelector('.future-section').innerHTML = '';

  let inputs = '';

  switch (style) {
    case 'Kółka':
      inputs = `
        <input type="number" step="0.1" min="0" placeholder="Szerokość (cm)" name="szerokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Wysokość (cm)" name="wysokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Obszycie od dołu (cm)" name="obszycie" required />
        <select name="tasma" id="select-tasma" required>
          <option value="">Wybierz rodzaj taśmy</option>
        </select>
        <select name="kolor_kolek" id="select-kolka" required>
          <option value="">Wybierz kolor kółek</option>
        </select>
        <select name="zawieszenie" required>
          <option value="">Wybierz rodzaj zawieszenia</option>
          <option value="gora">Od góry</option>
          <option value="dol">od kółka</option>
        </select>
        <div class="app-suggest-wrap">
          <input type="text" placeholder="Wpisz referencję tkaniny" name="referencja" required pattern=".{2,}" title="Podaj przynajmniej 2 znaki" />
          <div class="suggestion-box" style="display: none;"></div>
        </div>
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid #ccc; padding: 6px 10px; border-radius: 4px; background: #fff;">
        <label style="margin-right: 4px;">Ilość sztuk:</label>
        <button type="button" class="decrease" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">−</button>
        <input type="number" name="ilosc" min="1" value="1" style="width: 50px; text-align: center; border: none; outline: none; font-size: 16px;" />
        <button type="button" class="increase" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">+</button>
        </div>


        <button type="submit" class="btn-submit">Wyślij</button>
      `;
      break;
    case 'Żabki':
      inputs = `
        <input type="number" step="0.1" min="0" placeholder="Szerokość (cm)" name="szerokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Wysokość (cm)" name="wysokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Obszycie od góry (cm)" name="obszycie_gora" required />
        <input type="number" step="0.1" min="0" placeholder="Obszycie od dołu (cm)" name="obszycie" required />
          <select name="zawieszenie" required>
          <option value="">Wybierz rodzaj zawieszenia</option>
          <option value="gora">Od góry</option>
          <option value="dol">od żabki</option>
        </select>
        <div class="app-suggest-wrap">
          <input type="text" placeholder="Wpisz referencję tkaniny" name="referencja" required pattern=".{2,}" title="Podaj przynajmniej 2 znaki" />
          <div class="suggestion-box" style="display: none;"></div>
        </div>
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid #ccc; padding: 6px 10px; border-radius: 4px; background: #fff;">
        <label style="margin-right: 4px;">Ilość sztuk:</label>
        <button type="button" class="decrease" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">−</button>
        <input type="number" name="ilosc" min="1" value="1" style="width: 50px; text-align: center; border: none; outline: none; font-size: 16px;" />
        <button type="button" class="increase" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">+</button>
        </div>
        <button type="submit" class="btn-submit">Wyślij</button>
      `;
      break;
    case 'Szelki':
      inputs = `
        <input type="number" step="0.1" min="0" placeholder="Szerokość (cm)" name="szerokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Wysokość (cm)" name="wysokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Obszycie od dołu (cm)" name="obszycie" required />
        <input type="number" step="0.1" min="0" placeholder="Szerokość szelki (cm)" name="szerokosc_szelki" required />
        <input type="number" step="0.1" min="0" placeholder="Wysokość szelki (cm)" name="wysokosc_szelki" required />
        <select name="zawieszenie" required>
            <option value="">Wybierz rodzaj zawieszenia</option>
            <option value="gora">Od góry</option>
            <option value="dol">Od dołu</option>
        </select>
        <div class="app-suggest-wrap">
          <input type="text" placeholder="Wpisz referencję tkaniny" name="referencja" required pattern=".{2,}" title="Podaj przynajmniej 2 znaki" />
          <div class="suggestion-box" style="display: none;"></div>
        </div>
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid #ccc; padding: 6px 10px; border-radius: 4px; background: #fff;">
        <label style="margin-right: 4px;">Ilość sztuk:</label>
        <button type="button" class="decrease" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">−</button>
        <input type="number" name="ilosc" min="1" value="1" style="width: 50px; text-align: center; border: none; outline: none; font-size: 16px;" />
        <button type="button" class="increase" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">+</button>
        </div>
        <button type="submit" class="btn-submit">Wyślij</button>
      `;
      break;
    case 'Taśma':
      inputs = `
        <input type="number" step="0.1" min="0" placeholder="Szerokość (cm)" name="szerokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Wysokość (cm)" name="wysokosc" required />
        <input type="number" step="0.1" min="0" placeholder="Obszycie od dołu (cm)" name="obszycie" required />

        <select name="zawieszenie" required>
            <option value="">Wybierz rodzaj zawieszenia</option>
            <option value="gora">Od góry</option>
            <option value="dol">Od dołu</option>
        </select>
        
        <div id="kryza-container" style="display:none;">
          <input type="text" name="kryza" placeholder="Podaj kryzę" style="width:100%;" />
        </div>

        <div class="app-suggest-wrap">
          <input type="text" placeholder="Wpisz referencję tkaniny" name="referencja" required pattern=".{2,}" title="Podaj przynajmniej 2 znaki" />
          <div class="suggestion-box" id="suggestion-referencja" style="display: none;"></div>
        </div>

        <div class="app-suggest-wrap">
          <input type="text" placeholder="Wyszukaj taśmę marszczącą" name="tasma_marszczaca" required pattern=".{2,}" title="Podaj przynajmniej 2 znaki" />
          <div class="suggestion-box" id="suggestion-tasma" style="display: none;"></div>
        </div>
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid #ccc; padding: 6px 10px; border-radius: 4px; background: #fff;">
        <label style="margin-right: 4px;">Ilość sztuk:</label>
        <button type="button" class="decrease" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">−</button>
        <input type="number" name="ilosc" min="1" value="1" style="width: 50px; text-align: center; border: none; outline: none; font-size: 16px;" />
        <button type="button" class="increase" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">+</button>
        </div>

        <button type="submit" class="btn-submit">Wyślij</button>
      `;
      break;
      
      case 'Tunel':
  inputs = `
    <input type="number" step="0.1" min="0" placeholder="Szerokość (cm)" name="szerokosc" required />
    <input type="number" step="0.1" min="0" placeholder="Wysokość (cm)" name="wysokosc" required />
    <input type="number" step="0.1" min="0" placeholder="Obszycie od dołu (cm)" name="obszycie" required />
    <input type="number" step="0.1" min="0" placeholder="Wysokość tunelu (cm)" name="wysokosc_tunelu" required />
    <select name="zawieszenie" required>
          <option value="">Wybierz rodzaj zawieszenia</option>
          <option value="gora">Od góry</option>
          <option value="dol">od żabki</option>
        </select>
    <div class="app-suggest-wrap">
      <input type="text" placeholder="Wpisz referencję tkaniny" name="referencja" required pattern=".{2,}" title="Podaj przynajmniej 2 znaki" />
      <div class="suggestion-box" style="display: none;"></div>
    </div>
    <div style="display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid #ccc; padding: 6px 10px; border-radius: 4px; background: #fff;">
      <label style="margin-right: 4px;">Ilość sztuk:</label>
      <button type="button" class="decrease" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">−</button>
      <input type="number" name="ilosc" min="1" value="1" style="width: 50px; text-align: center; border: none; outline: none; font-size: 16px;" />
      <button type="button" class="increase" style="border: none; background: none; font-size: 18px; cursor: pointer; padding: 0 6px;">+</button>
    </div>
    <button type="submit" class="btn-submit">Wyślij</button>
  `;
  break;

    default:
      inputs = `<p>Brak formularza dla tego stylu.</p>`;
      
      
   
      
      
      
  }
  

  form.innerHTML = inputs;

  const niciSection = document.createElement('div');
  niciSection.className = 'nici-section';
  niciSection.innerHTML = `
    <div class="nici-header">NICI (opcjonalnie)</div>
    <input type="hidden" name="nici_items" value="[]" />
    <div class="nici-search-row">
      <input class="nici-search" type="text" name="nici_search" placeholder=" Wpisz referencja/EAN/opis/kolor" />
      <div class="nici-suggestions" data-nici-suggestions></div>
    </div>
    <div class="nici-selected" data-nici-selected></div>
  `;

  const submitBtn = form.querySelector('.btn-submit');
  if (submitBtn) {
    submitBtn.insertAdjacentElement('beforebegin', niciSection);
  } else {
    form.appendChild(niciSection);
  }
  
  
  if (type.toLowerCase() === "firany") {
  form.querySelectorAll('input[name="obszycie"]').forEach(el => el.remove());
}



// 🔽 dodajemy przycisk drukowania do każdego formularza
form.innerHTML += `
  <button type="button" class="print-btn" disabled>Drukuj</button>
  <button type="button" class="save-btn" disabled>Zapisz projekt</button>
`;

formContainer.innerHTML = '';
formContainer.appendChild(form);

  setupNiciPicker(form);
  
  
  const inputIlosc = form.querySelector('input[name="ilosc"]');
  const btnPlus = form.querySelector('.increase');
  const btnMinus = form.querySelector('.decrease');

  btnPlus?.addEventListener('click', () => {
  const val = parseInt(inputIlosc.value) || 1;
  inputIlosc.value = val + 1;
  });

  btnMinus?.addEventListener('click', () => {
  const val = parseInt(inputIlosc.value) || 1;
  if (val > 1) inputIlosc.value = val - 1;
  });
  

  // === Obsługa podpowiedzi referencji tkaniny ===
  const inputReferencja = form.querySelector('input[name="referencja"]');
  const suggestionBox = form.querySelector('.suggestion-box');
  let zaslonyMap = {};

  inputReferencja?.addEventListener('input', async () => {
    const value = inputReferencja.value.trim();
    if (value.length < 2) {
      suggestionBox.innerHTML = '';
      suggestionBox.style.display = 'none';
      return;
    }
    let endpoint;
    const normalizedType = (type || '').trim().toLowerCase();
    if (normalizedType === 'zasłony') {
      endpoint = 'backend/search_zaslony_form.php';
    } else if (normalizedType === 'firany') {
      endpoint = 'backend/search_firany_form.php';
    } else {
      endpoint = 'backend/search_zaslony_form.php'; // fallback
    }

    try {
      const res = await fetch(`${endpoint}?q=${encodeURIComponent(value)}`);
      const results = await res.json();
      suggestionBox.innerHTML = '';
      zaslonyMap = {};
      if (Array.isArray(results) && results.length > 0) {
        results.forEach(item => {
          zaslonyMap[item.referencja] = item;
          const option = document.createElement('div');
          option.className = 'app-suggestion-item';
          const ref = String(item.referencja ?? '');
          const ean = String(item.ean ?? '');
          const sub = [ref ? `REF: ${ref}` : '', ean ? `EAN: ${ean}` : ''].filter(Boolean).join(' • ');
          option.innerHTML = `
            <div class="app-suggestion-main">${String(item.opis ?? '')}</div>
            <div class="app-suggestion-sub">${sub}</div>
          `;
          option.addEventListener('click', () => {
            inputReferencja.value = item.opis;
            form.dataset.referencjatkaniny = JSON.stringify(item);
            let hidden = form.querySelector('input[name="dane_referencja_tkaniny"]');
            if (!hidden) {
              hidden = document.createElement('input');
              hidden.type = 'hidden';
              hidden.name = 'dane_referencja_tkaniny';
              form.appendChild(hidden);
            }
            hidden.value = JSON.stringify(item);
            suggestionBox.style.display = 'none';
          });
          suggestionBox.appendChild(option);
        });
        suggestionBox.style.display = 'block';
      } else {
        suggestionBox.style.display = 'none';
      }
    } catch (e) {
      console.error('Błąd pobierania podpowiedzi:', e);
      suggestionBox.style.display = 'none';
    }
  });

  // Obsługa podpowiedzi TASMA MARSZCZĄCA
  const inputTasma = form.querySelector('input[name="tasma_marszczaca"]');
  const tasmaBox = form.querySelector('#suggestion-tasma');
  let tasmyMap = {};

  inputTasma?.addEventListener('input', async () => {
    const value = inputTasma.value.trim();
    if (value.length < 2) {
      tasmaBox.innerHTML = '';
      tasmaBox.style.display = 'none';
      return;
    }
    try {
      const res = await fetch(`backend/search_tasmy_marszczace.php?q=${encodeURIComponent(value)}`);
      const results = await res.json();
      tasmaBox.innerHTML = '';
      tasmyMap = {};
      if (Array.isArray(results) && results.length > 0) {
        results.forEach(item => {
          tasmyMap[item.referencja] = item;
          const option = document.createElement('div');
          option.className = 'app-suggestion-item';
          const ref = String(item.referencja ?? '');
          const ean = String(item.ean ?? '');
          const sub = [ref ? `REF: ${ref}` : '', ean ? `EAN: ${ean}` : ''].filter(Boolean).join(' • ');
          option.innerHTML = `
            <div class="app-suggestion-main">${String(item.opis ?? '')}</div>
            <div class="app-suggestion-sub">${sub}</div>
          `;
          option.addEventListener('click', () => {
              console.log("➡ Wybrana taśma marszcząca (pełny obiekt):", item);
            inputTasma.value = item.opis;
            form.dataset.tasmaMarszczaca = JSON.stringify(item);
            let hidden = form.querySelector('input[name="dane_tasma_marszczaca"]');
            if (!hidden) {
              hidden = document.createElement('input');
              hidden.type = 'hidden';
              hidden.name = 'dane_tasma_marszczaca';
              form.appendChild(hidden);
            }
            hidden.value = JSON.stringify(item);
            tasmaBox.style.display = 'none';
          });
          tasmaBox.appendChild(option);
        });
        tasmaBox.style.display = 'block';
      } else {
        tasmaBox.style.display = 'none';
      }
    } catch (err) {
      console.error('Błąd pobierania taśm marszczących:', err);
      tasmaBox.style.display = 'none';
    }
  });

  document.addEventListener('click', (e) => {
    if (suggestionBox && !suggestionBox.contains(e.target) && e.target !== inputReferencja) {
        suggestionBox.style.display = 'none';
    }
    if (tasmaBox && !tasmaBox.contains(e.target) && e.target !== inputTasma) {
        tasmaBox.style.display = 'none';
    }
});
  // ŁADOWANIE OPCJI SELECTÓW OD RAZU
  if (style === 'Kółka') {
    const selectTasma = form.querySelector('#select-tasma');
    const selectKolka = form.querySelector('#select-kolka');
    let tasmaMap = {};
    let kolkaMap = {};

    (async () => {
      try {
        const resTasma = await fetch('backend/get_tasmy.php');
        const tasmy = await resTasma.json();
        tasmy.forEach(tasma => {
          const option = document.createElement('option');
          option.value = tasma.referencja;
          option.textContent = tasma.opis;
          tasmaMap[tasma.referencja] = tasma;
          if (selectTasma) selectTasma.appendChild(option);
        });
      } catch (err) {
        console.error("Błąd pobierania taśm:", err);
      }

      try {
        const resKolka = await fetch('backend/get_kolka.php');
        const kolka = await resKolka.json();
        kolka.forEach(item => {
          const option = document.createElement('option');
          option.value = item.kolor;
          option.textContent = item.kolor.charAt(0).toUpperCase() + item.kolor.slice(1);
          kolkaMap[item.kolor] = item;
          if (selectKolka) selectKolka.appendChild(option);
        });
      } catch (err) {
        console.error("Błąd pobierania kółek:", err);
      }
    })();

    if (selectTasma) {
      selectTasma.addEventListener('change', () => {
        const selected = tasmaMap[selectTasma.value];
        if (selected) {
          form.dataset.tasma = JSON.stringify(selected);
          let hidden = form.querySelector('input[name="dane_tasmy"]');
          if (!hidden) {
            hidden = document.createElement('input');
            hidden.type = 'hidden';
            hidden.name = 'dane_tasmy';
            form.appendChild(hidden);
          }
          hidden.value = JSON.stringify(selected);
        }
      });
    }

    if (selectKolka) {
      selectKolka.addEventListener('change', () => {
        const selected = kolkaMap[selectKolka.value];
        if (selected) {
          form.dataset.kolka = JSON.stringify(selected);
          let hidden = form.querySelector('input[name="dane_kolki"]');
          if (!hidden) {
            hidden = document.createElement('input');
            hidden.type = 'hidden';
            hidden.name = 'dane_kolki';
            form.appendChild(hidden);
          }
          hidden.value = JSON.stringify(selected);
        }
      });
    }
    
    
    
    
    
    
    
  }
  

  
  

  // 👇 Dodane: obsługa pola kryza dla Taśmy
  if (style === 'Taśma') {
    const selectZawieszenie = form.querySelector('select[name="zawieszenie"]');
    const kryzaContainer = form.querySelector('#kryza-container');

    selectZawieszenie?.addEventListener('change', () => {
      if (selectZawieszenie.value === 'dol') {
        kryzaContainer.style.display = 'block';
      } else {
        kryzaContainer.style.display = 'none';
      }
    });
  }
  
  
  
  
    
  let opcjeCeny = [];

function loadOpcjeCeny() {
    return fetch("backend/get_all_opcjeceny.php")
        .then(res => res.json())
        .then(data => {
            opcjeCeny = data;
            console.log("Opcje ceny wczytane:", opcjeCeny);
        })
        .catch(err => console.error("Błąd pobierania opcjeCeny:", err));
}


loadOpcjeCeny().then(() => {
    // Tutaj możesz już korzystać z danych opcjeCeny
});


function getOpcjaPoNazwie(nazwa) {
    const normalize = (s) => String(s ?? "")
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');

    const target = normalize(nazwa);
    const exact = opcjeCeny.find(item => normalize(item.nazwa) === target);
    if (exact) return exact;

    // Fallback: czasem w bazie nazwa ma dopiski (np. "WBIJANIE KOLEK - ..."), więc robimy contains.
    const partial = opcjeCeny.find(item => {
      const n = normalize(item.nazwa);
      return n.includes(target) || target.includes(n);
    });
    return partial || null;
}
  














  // Submit formularza (zostaje bez zmian)
form.addEventListener('submit', async e => {
  e.preventDefault();
  
  
  

  
  
  
  const zawieszenie = form.querySelector('[name="zawieszenie"]').value;

// konwersja na liczby 0 lub 1
 const typ = (zawieszenie === "gora") ? 1 : 0;
  
 const szerokoscSzelkiEl = form.querySelector('[name="szerokosc_szelki"]');
const wysokoscSzelkiEl = form.querySelector('[name="wysokosc_szelki"]');
const szerokoscSzelki = szerokoscSzelkiEl ? parseFloat(szerokoscSzelkiEl.value || 0) : 0;
const wysokoscSzelki = wysokoscSzelkiEl ? parseFloat(wysokoscSzelkiEl.value || 0) : 0;
  const obszycieGoraEl = form.querySelector('[name="obszycie_gora"]');
  const obszycieGora = obszycieGoraEl ? parseFloat(obszycieGoraEl.value || 0) : 0;
  const referencjaTkaniny = JSON.parse(form.dataset.referencjatkaniny || '{}');
  const tasma = JSON.parse(form.dataset.tasma || '{}');
  const kolka = JSON.parse(form.dataset.kolka || '{}');
  const cenaKolka = kolka && kolka.cena ? parseFloat(kolka.cena) : 0;
  const tasmaMarszczaca = JSON.parse(form.dataset.tasmaMarszczaca || '{}');
  const formKey = form.dataset.formKey;
  let szerokosc = parseFloat(form.querySelector('[name="szerokosc"]').value || 0);
  const wysokosc = parseFloat(form.querySelector('[name="wysokosc"]').value || 0);
  const obszycieEl = form.querySelector('[name="obszycie"]');
const obszycie = obszycieEl ? parseFloat(obszycieEl.value || 0) : 0;
  let tkaninaWymagana = '';
  let tkaninaZaokraglona = '';
  const iloscZamowienia = parseInt(form.querySelector('[name="ilosc"]').value) || 1;
  let niciItems = [];
  try {
    const rawNici = form.querySelector('input[name="nici_items"]')?.value || '[]';
    const parsed = JSON.parse(rawNici);
    if (Array.isArray(parsed)) niciItems = parsed;
  } catch (e) {
  }
  let marszczenieTasma = "";
  let iloscSzelek = "";
  let iloscKolek = "";
  const wysokoscTuneluEl = form.querySelector('[name="wysokosc_tunelu"]');
  const wysokoscTunelu = wysokoscTuneluEl ? parseFloat(wysokoscTuneluEl.value || 0) : 0;

let rozmiarTasma = 0;
if (style === "Kółka") {
  rozmiarTasma = tasma.rozmiar || 0;
} else if (style === "Taśma") {
  rozmiarTasma = tasmaMarszczaca.rozmiar || 0;
  marszczenieTasma = tasmaMarszczaca.marszczenie || "";
}

const inputs = { 
  szerokosc, 
  wysokosc, 
  obszycie, 
  ilosc_w_paczce: kolka.ilosc || 1,   // ✅ ilość sztuk w paczce (np. 10)
  ilosc: kolka.ilosc || 1,
  kolka_na_metr: 6,
  cm_na_metr: 100,
  rozmiar_tasma: rozmiarTasma,
  marszczenie_tasma: marszczenieTasma,
  obszycieGora,
  szerokosc_szelki: szerokoscSzelki,
  wysokosc_szelki: wysokoscSzelki,
  typ,
  IloscKolek: iloscKolek,
  cenaKolka: cenaKolka,
  wysokosc_tunelu: wysokoscTunelu
};
  
  
  
await policzWszystko(type, style, inputs);

async function policzWszystko(type, style, inputs) {
    try {

        const response = await fetch(
            `backend/calc.php?type=${encodeURIComponent(type)}&style=${encodeURIComponent(style)}&all=1&inputs=${encodeURIComponent(JSON.stringify(inputs))}`
        );

        const result = await response.json();

        if (result.wyniki) {

            // ✅ przypisanie wyników do zmiennych globalnych
            IloscSzyciaProstego   = result.wyniki["szycie_proste"] ?? 0;
            IloscTasmyMarszczacej = result.wyniki["tasma_marszczaca"] ?? 0;
            IloscWbijaniaKolek    = result.wyniki["wbicie_kolek"] ?? 0;
            IloscKolek            = Number(result.wyniki["ilosc_kolek"] ?? 0);
            IloscPaczekKolek      = Number(result.wyniki["ilosc_paczek_kolek"] ?? 0);
            IloscTkaniny          = result.wyniki["ilosc_tkaniny"] ?? 0;
            IloscWszyciaTasmy     = result.wyniki["wszycie_tasmy"] ?? 0;
            iloscSzelek           = Math.ceil(result.wyniki["ilosc_szelek"] ?? 0);

            if (style === "Kółka") {
                console.log("▶ Wybrana taśma (Kółka):", tasma);
                console.log("▶ Rozmiar taśmy:", tasma?.rozmiar);
            } 
            else if (style === "Taśma") {
                console.log("▶ Wybrana taśma marszcząca:", tasmaMarszczaca);
                console.log("▶ Rozmiar taśmy marszczącej:", tasmaMarszczaca?.rozmiar);
                console.log("▶ Marszczenie:", tasmaMarszczaca?.marszczenie);
            }

            console.log("✅ Wyniki z bazy:", result.wyniki);

        } else {
            console.error("❌ Błąd liczenia:", result.error);
        }

    } catch (err) {
        console.error("❌ Błąd sieci:", err);
    }
}


  


  // ❗ WALIDACJA DANYCH – nie wysyłaj, jeśli brakuje zasłony
  if (!referencjaTkaniny.referencja) {
    alert('Wybierz tkaninę z podpowiedzi!');
    return;
  }

  createResultTableIfNeeded(formKey);

  const table = document.querySelector(`#table-${formKey}`);
  const tbody = table.querySelector('tbody');
  tbody.innerHTML = ''; // Wyczyść stare dane
  
  
  console.log("type:", type, "style:", style);
console.log("type lower:", type.toLowerCase(), "style lower:", style.toLowerCase());
 

 



  
  
  
// Funkcja licząca i wstawiająca sumę
function dodajWierszSumy(tbody) {
  // Usuń poprzedni wiersz sumy (jeśli istnieje)
  const oldSumRow = tbody.querySelector("tr[data-suma]");
  if (oldSumRow) {
    oldSumRow.remove();
  }

  let suma = 0;

  // Zsumuj wszystkie ostatnie komórki w <tr> (oprócz sumy)
  tbody.querySelectorAll("tr").forEach(tr => {
    if (!tr.hasAttribute("data-suma")) {
      const lastCell = tr.querySelector("td:last-child");
      if (lastCell) {
        const value = parseFloat(lastCell.textContent.replace(",", "."));
        if (!isNaN(value)) {
          suma += value;
        }
      }
    }
  });

  // Stwórz nowy wiersz sumy
  const rowSum = document.createElement("tr");
  rowSum.setAttribute("data-suma", "true"); // znacznik sumy
  rowSum.innerHTML = `
    <td data-label="Razem" colspan="4" style="border: 1px solid #000; padding: 4px; font-weight: bold; text-align: right;">
      Razem:
    </td>
    <td data-label="Suma" style="border: 1px solid #000; padding: 4px; font-weight: bold;">
      ${suma.toFixed(2)}
    </td>
  `;
  tbody.appendChild(rowSum);
}
  
  
  
  
  

  // ✅ Wiersz tkaniny

const row1 = document.createElement('tr');
row1.innerHTML = `
  <td data-label="Referencja">${referencjaTkaniny.referencja || ''}</td>
  <td data-label="Opis">${referencjaTkaniny.opis || ''}</td>
  <td data-label="Cena jednostkowa">${referencjaTkaniny.cena || ''}</td>
  <td data-label="Ilość (mb)">${(IloscTkaniny * iloscZamowienia).toFixed(2)}</td>
  <td data-label="Suma">${((IloscTkaniny || 0) * (parseFloat(referencjaTkaniny.cena) || 0) * iloscZamowienia).toFixed(2)}</td>
`;
tbody.appendChild(row1);




// Nowy wiersz dla szycia prostego
const szycie = getOpcjaPoNazwie("szycie proste");
const cenaSzyciaProstego = szycie ? parseFloat(szycie.cena) : 0;
const refSzyciaProstego = szycie ? szycie.referencja : '';
const nazSzyciaProstego = szycie ? szycie.nazwa : '';
const rowSzycie = document.createElement('tr');
rowSzycie.innerHTML = `
  <td data-label="Referencja">${refSzyciaProstego}</td>
  <td data-label="Opis">${nazSzyciaProstego}</td>
  <td data-label="Cena jednostkowa">${cenaSzyciaProstego}</td>
  <td data-label="Ilość (mb)">${(parseFloat(IloscSzyciaProstego) * iloscZamowienia).toFixed(2)} </td>
  <td data-label="Suma">${((IloscSzyciaProstego || 0) * (parseFloat(cenaSzyciaProstego) || 0) * iloscZamowienia).toFixed(2)}</td>
`;
tbody.appendChild(rowSzycie);



const wszycie = getOpcjaPoNazwie("WSZYCIE TASMY");
const cenaWszyciaTasmy = wszycie ? parseFloat(wszycie.cena) : 0;
const refWszyciaTasmy = wszycie ? wszycie.referencja : '';
const nazWszyciaTasmy = wszycie ? wszycie.nazwa : '';


const normalizedStyle = (style || '').toLowerCase();

// dodajemy wiersz wszycia taśmy tylko jeśli styl NIE jest "żabki"
if (normalizedStyle !== 'żabki' && normalizedStyle !== 'szelki' && normalizedStyle !== 'tunel') {
  const wszycie = getOpcjaPoNazwie("WSZYCIE TASMY");
  const cenaWszyciaTasmy = wszycie ? parseFloat(wszycie.cena) : 0;
  const refWszyciaTasmy = wszycie ? wszycie.referencja : '';
  const nazWszyciaTasmy = wszycie ? wszycie.nazwa : '';

  const rowWszycieTasmy = document.createElement("tr");
  rowWszycieTasmy.innerHTML = `
    <td data-label="Referencja" style="border: 1px solid #000; padding: 4px;">${refWszyciaTasmy}</td>
    <td data-label="Opis" style="border: 1px solid #000; padding: 4px;">${nazWszyciaTasmy}</td>
    <td data-label="Cena jednostkowa" style="border: 1px solid #000; padding: 4px;">${cenaWszyciaTasmy}</td>
    <td data-label="Ilość (mb)" style="border: 1px solid #000; padding: 4px;">${(parseFloat(IloscWszyciaTasmy) * iloscZamowienia).toFixed(2)}</td>
    <td data-label="Suma" style="border: 1px solid #000; padding: 4px;">${((IloscWszyciaTasmy || 0) * (parseFloat(cenaWszyciaTasmy) || 0) * iloscZamowienia).toFixed(2)}</td>
  `;
  tbody.appendChild(rowWszycieTasmy);
}


if (style === 'Taśma') {
  const tasma = JSON.parse(form.dataset.tasmaMarszczaca || '{}');

  const rowTasma = document.createElement('tr');
  rowTasma.innerHTML = `
    <td data-label="Referencja" style="border: 1px solid #000; padding: 4px;">${tasma.referencja || ''}</td>
    <td data-label="Opis" style="border: 1px solid #000; padding: 4px;">${tasma.opis || ''}</td>
    <td data-label="Cena jednostkowa" style="border: 1px solid #000; padding: 4px;">${tasma.cena || ''}</td>
    <td data-label="Ilość (mb)" style="border: 1px solid #000; padding: 4px;">${((parseFloat(IloscTasmyMarszczacej) || 0) * iloscZamowienia).toFixed(2)}</td>
    <td data-label="Suma" style="border: 1px solid #000; padding: 4px;">
      ${((IloscTasmyMarszczacej || 0) * (parseFloat(tasma.cena) || 0) * iloscZamowienia).toFixed(2)}
    </td>
  `;
  tbody.appendChild(rowTasma);
} 


if (style === 'Kółka') {
  const tasmaKolka = JSON.parse(form.dataset.tasma || '{}');

  const rowTasma = document.createElement('tr');
  rowTasma.innerHTML = `
    <td data-label="Referencja" style="border: 1px solid #000; padding: 4px;">${tasmaKolka.referencja || ''}</td>
    <td data-label="Opis" style="border: 1px solid #000; padding: 4px;">${tasmaKolka.opis || ''}</td>
    <td data-label="Cena jednostkowa" style="border: 1px solid #000; padding: 4px;">${tasmaKolka.cena || ''}</td>
    <td data-label="Ilość (mb)" style="border: 1px solid #000; padding: 4px;">${((parseFloat(IloscTasmyMarszczacej) || 0) * iloscZamowienia).toFixed(2)}</td>
    <td data-label="Suma" style="border: 1px solid #000; padding: 4px;">
      ${((IloscTasmyMarszczacej || 0) * (parseFloat(tasmaKolka.cena) || 0) * iloscZamowienia).toFixed(2)}
    </td>
  `;
  tbody.appendChild(rowTasma);


  const rowKolka = document.createElement('tr');
  rowKolka.setAttribute('data-row-type', 'kolka');
  const packSize = Number(kolka.ilosc || 1);
  rowKolka.setAttribute('data-pack-size', String(packSize));
  rowKolka.innerHTML = `
    <td data-label="Referencja" style="border: 1px solid #000; padding: 4px;">${kolka.referencja || ''}</td>
    <td data-label="Opis" style="border: 1px solid #000; padding: 4px;">${kolka.opis} ${kolka.kolor}</td>
    <td data-label="Cena jednostkowa" style="border: 1px solid #000; padding: 4px;">${kolka.cena || ''}</td>
    <td data-label="Ilość (mb)" style="border: 1px solid #000; padding: 4px;">
      <span class="kolka-szt" style="display:inline;">${Math.ceil(IloscKolek * iloscZamowienia)}</span>szt (
      <span class="kolka-opak">${Math.ceil(IloscPaczekKolek * iloscZamowienia)}</span> opak.)
    </td>
    <td data-label="Suma" style="border: 1px solid #000; padding: 4px;">${((Math.ceil(IloscPaczekKolek || 0)) * (parseFloat(kolka.cena) || 0) * iloscZamowienia).toFixed(2)}</td>
  `;
  tbody.appendChild(rowKolka);
  
  
  const wbijanieKolek = getOpcjaPoNazwie("WBIJANIE KÓŁEK");
  if (wbijanieKolek) {
    const cenaWbijaniaKolek = parseFloat(wbijanieKolek.cena) || 0;
    const refWbijaniaKolek = wbijanieKolek.referencja || '';
    const nazWbijaniaKolek = wbijanieKolek.nazwa || '';

    const rowWbijanie = document.createElement('tr');
    rowWbijanie.setAttribute('data-row-type', 'wbijanie-kolek');
    rowWbijanie.innerHTML = `
      <td data-label="Referencja" style="border: 1px solid #000; padding: 4px;">${refWbijaniaKolek}</td>
      <td data-label="Opis" style="border: 1px solid #000; padding: 4px;">${nazWbijaniaKolek}</td>
      <td data-label="Cena jednostkowa" style="border: 1px solid #000; padding: 4px;">${cenaWbijaniaKolek}</td>
      <td data-label="Ilość (mb)" style="border: 1px solid #000; padding: 4px;"> ${Math.ceil((IloscKolek || 0) * (iloscZamowienia || 0))} szt</td>
      <td data-label="Suma" style="border: 1px solid #000; padding: 4px;">
        ${(
          Math.ceil(IloscKolek || 0) *
          (cenaWbijaniaKolek || 0) *
          (parseFloat(iloscZamowienia) || 0)
        ).toFixed(2)}
      </td>
    `;
    tbody.appendChild(rowWbijanie);
  }
  
}


if (style === "Szelki") {
  const szelkiOpcja = getOpcjaPoNazwie("SZYCIE SZELEK");
  const refSzelek = szelkiOpcja ? szelkiOpcja.referencja : '';
  const cenaSzelek = szelkiOpcja ? parseFloat(szelkiOpcja.cena) : 0;
  const nazSzelek = szelkiOpcja ? szelkiOpcja.nazwa : 'SZYCIE SZELEK';

  const rowSzelki = document.createElement('tr');
  rowSzelki.innerHTML = `
      <td data-label="Referencja">${refSzelek}</td>
      <td data-label="Opis">${nazSzelek}</td>
      <td data-label="Cena jednostkowa">${cenaSzelek}</td>
      <td data-label="Ilość (szt)">${((parseFloat(iloscSzelek) || 0) * iloscZamowienia).toFixed(2)}</td>
      <td data-label="Suma">${((iloscSzelek || 0) * (cenaSzelek || 0) * iloscZamowienia).toFixed(2)}</td>
  `;
  tbody.appendChild(rowSzelki);
}

  if (Array.isArray(niciItems) && niciItems.length) {
    niciItems.forEach(n => {
      const ref = n.referencja || '';
      const ean = n.ean ? ` EAN:${n.ean}` : '';
      const kolor = n.kolor ? ` | ${n.kolor}` : '';
      const opis = `${n.opis || ''}${kolor}${ean}`;
      const cena = parseFloat(String(n.cena ?? 0).replace(',', '.')) || 0;
      const qty = parseFloat(String(n.qty ?? 0).replace(',', '.')) || 0;

      const rowNici = document.createElement('tr');
      rowNici.innerHTML = `
        <td data-label="Referencja">${ref}</td>
        <td data-label="Opis">${opis}</td>
        <td data-label="Cena jednostkowa">${cena}</td>
        <td data-label="Ilość (mb)">${qty.toFixed(0)}</td>
        <td data-label="Suma">${(qty * cena).toFixed(2)}</td>
      `;
      tbody.appendChild(rowNici);
    });
  }

dodajWierszSumy(tbody);

  normalizeResultTableStyles(table);
  
  
  
  
tbody.querySelectorAll("tr:not([data-suma]) td:nth-child(3)").forEach(td => {
  td.contentEditable = "true";
  td.style.backgroundColor = "#fffbe6"; // delikatny żółty, żeby było widać
  td.addEventListener("input", () => {
    // znajdź wiersz i przelicz sumę
    const row = td.closest("tr");
    const ilosc = parseFloat(row.cells[3].innerText) || 0;
    const cena = parseFloat(td.innerText.replace(",", ".")) || 0;
    row.cells[4].innerText = (ilosc * cena).toFixed(2);

    // po zmianie przelicz sumę całej tabeli
    dodajWierszSumy(tbody);
  });
});

// ✅ Edycja ilości (4 kolumna) + automatyczne przeliczenie sumy
tbody.querySelectorAll("tr:not([data-suma]) td:nth-child(4)").forEach(td => {
  const row = td.closest('tr');
  if (!row) return;

  // Specjalny przypadek: wiersz kółek (edytowalne tylko sztuki)
  if (row.getAttribute('data-row-type') === 'kolka') {
    td.contentEditable = 'false';
    return;
  }

  // Specjalny przypadek: wbijanie kółek (ilość nieedytowalna)
  if (row.getAttribute('data-row-type') === 'wbijanie-kolek') {
    td.contentEditable = 'false';
    return;
  }

  // Standard: pozwól edytować całą komórkę ilości (liczbę)
  td.contentEditable = 'true';
  td.style.backgroundColor = '#fffbe6';
  td.addEventListener('input', () => {
    const ilosc = parseFloat(String(td.innerText).replace(',', '.')) || 0;
    const cena = parseFloat(String(row.cells[2].innerText).replace(',', '.')) || 0;
    row.cells[4].innerText = (ilosc * cena).toFixed(2);
    dodajWierszSumy(tbody);
  });
});

          

  // === Renderuj SVG i umieść wszystko w wrapperze ===
  const section = document.querySelector('.future-section');
  const wrapperId = `result-wrapper-${formKey}`;
  let wrapper = document.getElementById(wrapperId);

  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.id = wrapperId;
    wrapper.className = 'result-wrapper';
    section.appendChild(wrapper);
  }

  const tableContainer = table.parentElement;
  tableContainer.classList.add('table-container');

  const svgId = `svg-${formKey}`;
  let svgContainer = document.getElementById(svgId);

  if (!svgContainer) {
    svgContainer = document.createElement('div');
    svgContainer.id = svgId;
  }
  svgContainer.className = 'svg-preview';
  svgContainer.innerHTML = '';

  wrapper.innerHTML = '';
  wrapper.appendChild(tableContainer);
  wrapper.appendChild(svgContainer);

  drawCurtainSVGFromInputs(form, svgContainer, style);
});


const printBtn = form.querySelector('.print-btn');
const saveBtn = form.querySelector('.save-btn');
if (printBtn) {
  printBtn.disabled = false;

  const ensureOrderModal = () => {
    let overlay = document.getElementById('orderPdfOverlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'orderPdfOverlay';
    overlay.style.position = 'fixed';
    overlay.style.left = '0';
    overlay.style.top = '0';
    overlay.style.right = '0';
    overlay.style.bottom = '0';
    overlay.style.background = 'rgba(0,0,0,0.55)';
    overlay.style.display = 'none';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.zIndex = '9999';

    const box = document.createElement('div');
    box.style.width = 'min(520px, 92vw)';
    box.style.background = '#fff';
    box.style.borderRadius = '12px';
    box.style.padding = '16px';
    box.style.boxShadow = '0 10px 30px rgba(0,0,0,0.25)';

    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
        <div style="font-weight:700; font-size:16px;">Zapisz projekt na serwerze</div>
        <button type="button" data-action="close" style="border:none; background:transparent; font-size:22px; line-height:1; cursor:pointer;">&times;</button>
      </div>
      <div style="margin-top:10px; font-size:13px; color:#333;">Podaj numer zamówienia klienta (wymagane), a projekt zapisze się na serwerze w folderze sklepu jako gotowy widok HTML + dane JSON.</div>
      <input type="text" data-field="order" placeholder="Numer zamówienia (6 cyfr)" inputmode="numeric" maxlength="6" pattern="\\d{6}" style="margin-top:12px; width:100%; padding:10px; border-radius:8px; border:1px solid #ccc;" />
      <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:12px;">
        <button type="button" data-action="cancel" style="padding:10px 12px; border-radius:8px; border:1px solid #bbb; background:#fff; cursor:pointer;">Anuluj</button>
        <button type="button" data-action="save" style="padding:10px 12px; border-radius:8px; border:1px solid #1b5e20; background:#2e7d32; color:#fff; cursor:pointer;">Zapisz projekt</button>
      </div>
      <div data-field="status" style="margin-top:10px; font-size:13px;"></div>
    `;

    overlay.appendChild(box);
    document.body.appendChild(overlay);

    const close = () => {
      overlay.style.display = 'none';
      const status = overlay.querySelector('[data-field="status"]');
      if (status) status.textContent = '';
      const inp = overlay.querySelector('[data-field="order"]');
      if (inp) inp.value = '';
    };

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });

    box.querySelector('[data-action="close"]')?.addEventListener('click', close);
    box.querySelector('[data-action="cancel"]')?.addEventListener('click', close);

    overlay._close = close;
    return overlay;
  };

  const saveProjectToServer = async ({ orderNumber, htmlContent }) => {
    const fd = new FormData();
    fd.append('order_number', orderNumber);
    fd.append('type', type);
    fd.append('style', style);
    fd.append('html', htmlContent);

    // Zbierz wszystkie dane formularza do późniejszego wgrania
    const formData = {};
    // Typ i styl
    formData.type = type;
    formData.style = style;
    // Wszystkie pola formularza (input, select, textarea)
    // UWAGA: na stronie jest kilka <form> (np. zmiana sklepu, login) — bierzemy tylko formularz projektu.
    const form = document.querySelector('#form-container form');
    if (form) {
      const inputs = form.querySelectorAll('input, select, textarea');
      inputs.forEach(input => {
        if (input.name) {
          if (input.type === 'checkbox' || input.type === 'radio') {
            formData[input.name] = input.checked;
          } else {
            formData[input.name] = input.value;
          }
        }
      });
    }
    // Ukryte dane (dataset)
    if (form) {
      formData.dataset = {};
      for (const key in form.dataset) {
        formData.dataset[key] = form.dataset[key];
      }
    }
    // Produkty (tabela)
    // Wyniki są renderowane do tabeli o ID: table-${formKey}
    formData.produkty = [];
    if (form) {
      const formKey = form.dataset.formKey;
      const table = formKey ? document.querySelector(`#table-${formKey}`) : null;
      const tbody = table ? table.querySelector('tbody') : null;
      if (tbody) {
        tbody.querySelectorAll('tr').forEach(tr => {
          if (tr.hasAttribute('data-suma')) return;
          const tds = tr.querySelectorAll('td');
          // Oczekiwany układ: Referencja | Opis | Cena | Ilość | Suma
          if (tds.length >= 5) {
            formData.produkty.push({
              referencja: (tds[0].textContent || '').trim(),
              opis: (tds[1].textContent || '').trim(),
              cena: (tds[2].textContent || '').trim(),
              ilosc: (tds[3].textContent || '').trim(),
              suma: (tds[4].textContent || '').trim(),
            });
          }
        });
      }
    }
    // Dodaj form_data jako JSON string
    fd.append('form_data', JSON.stringify(formData));

    const res = await fetch('backend/save_project.php', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data || !data.success) {
      const msg = (data && (data.error || data.message)) ? (data.error || data.message) : 'Błąd zapisu projektu';
      throw new Error(msg);
    }
    return data;
  };

  const openSavePdfModal = (payload) => {
    const overlay = ensureOrderModal();
    const status = overlay.querySelector('[data-field="status"]');
    const input = overlay.querySelector('[data-field="order"]');
    const saveBtn = overlay.querySelector('[data-action="save"]');

    if (input && !input._digitsOnlyBound) {
      input._digitsOnlyBound = true;
      input.addEventListener('input', () => {
        const digits = String(input.value || '').replace(/\D+/g, '').slice(0, 6);
        if (input.value !== digits) input.value = digits;
      });
    }

    overlay.style.display = 'flex';
    if (input) input.focus();

    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.onclick = async () => {
        const orderNumber = String(input?.value ?? '').trim();
        if (!/^\d{6}$/.test(orderNumber)) {
          if (status) status.textContent = 'Numer zamówienia musi mieć dokładnie 6 cyfr.';
          return;
        }

        try {
          saveBtn.disabled = true;

          if (!payload || !String(payload.htmlForPrint || '').trim()) {
            throw new Error('Brak danych projektu. Wygeneruj projekt ponownie.');
          }

          if (status) status.textContent = 'Zapisuję projekt na serwerze...';
          await saveProjectToServer({ orderNumber, htmlContent: payload.htmlForPrint });

          if (status) {
            status.textContent = `Zapisano projekt. Numer zamówienia: ${orderNumber}`;
          }
          setTimeout(() => overlay._close && overlay._close(), 900);
        } catch (err) {
          if (status) status.textContent = (err && err.message) ? err.message : 'Błąd zapisu';
          saveBtn.disabled = false;
        }
      };
    }
  };

  const getPrintPayload = () => {
    const svgEl = document.getElementById(`svg-${formKey}`)?.querySelector('svg');
    const tableEl = document.getElementById(`table-${formKey}`);
    if (!svgEl || !tableEl) return null;

    const svgClone = svgEl.outerHTML;
    const tableClone = tableEl.outerHTML;
    const dzisiaj = new Date().toLocaleDateString('pl-PL');

    const sklepLabel = (() => {
      const el = document.querySelector('.selected-store');
      const raw = (el?.textContent || '').trim();
      if (!raw) return '';
      const m = raw.match(/wybrany\s+sklep\s*:\s*(.*)$/i);
      const full = (m && m[1] ? m[1].trim() : raw);
      const withoutNumber = full.replace(/^\d+\s*-\s*/i, '').trim();
      const titleCased = withoutNumber
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return titleCased;
    })();

    const htmlForPrint = `
      <!doctype html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>Wydruk</title>
        <style>
          @page { size: A4; margin: 15mm; }
          body { font-family: Arial, sans-serif; font-size: 11px; }
          header, footer { width: 100%; display: flex; justify-content: space-between; align-items: center; }
          header { margin-bottom: 10px; }
          footer { margin-top: 15px; }
          .logo { height: 40px; }
          .city-date { text-align: right; font-weight: bold; }
          table {
            border-collapse: collapse;
            width: 100%;
            margin-top: 10px;
            font-size: 11px;
            page-break-inside: avoid;
          }
          th, td { border: 1px solid #000; padding: 3px; text-align: left; }
          svg {
            max-width: 90%;
            height: auto;
            display: block;
            margin: 10px auto;
            page-break-inside: avoid;
          }
          .signature { margin-top: 25px; font-style: italic; page-break-inside: avoid; }
          #print-scale-wrapper { transform-origin: top left; }
        </style>
      </head>
      <body>
        <div id="print-scale-wrapper">
          <header>
            <img src="images/logo.png" class="logo" alt="Logo" />
            <div class="city-date">${sklepLabel ? sklepLabel + ', ' : ''}${dzisiaj}</div>
          </header>
          ${svgClone}
          ${tableClone}
          <footer>
            <div class="signature">
              Potwierdzam zgodność podanych wymiarów z moimi oczekiwaniami<br/>
              <br/><br/>
              ..................................................<br/>
              Podpis klienta
            </div>
          </footer>
        </div>
      </body>
      </html>
    `;

    return { htmlForPrint };
  };

  printBtn.onclick = () => {
    const svgEl = document.getElementById(`svg-${formKey}`)?.querySelector('svg');
    const tableEl = document.getElementById(`table-${formKey}`);

    if (!svgEl || !tableEl) {
      alert('Brak danych do wydruku.');
      return;
    }

    // Klonujemy zawartość do wydruku
    const svgClone = svgEl.outerHTML;
    const tableClone = tableEl.outerHTML;

    // Aktualna data
    const dzisiaj = new Date().toLocaleDateString('pl-PL');

    const sklepLabel = (() => {
      const el = document.querySelector('.selected-store');
      const raw = (el?.textContent || '').trim();
      if (!raw) return '';
      const m = raw.match(/wybrany\s+sklep\s*:\s*(.*)$/i);
      const full = (m && m[1] ? m[1].trim() : raw);
      const withoutNumber = full.replace(/^\d+\s*-\s*/i, '').trim();
      const titleCased = withoutNumber
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return titleCased;
    })();

    // Tworzymy okno do druku
    const existingFrame = document.getElementById('print-iframe');
    if (existingFrame) existingFrame.remove();

    const printFrame = document.createElement('iframe');
    printFrame.id = 'print-iframe';
    printFrame.setAttribute('aria-hidden', 'true');
    printFrame.style.position = 'fixed';
    printFrame.style.right = '0';
    printFrame.style.bottom = '0';
    printFrame.style.width = '0';
    printFrame.style.height = '0';
    printFrame.style.border = '0';
    printFrame.style.visibility = 'hidden';
    document.body.appendChild(printFrame);

    const doc = printFrame.contentDocument || printFrame.contentWindow?.document;
    if (!doc) {
      alert('Nie udało się przygotować wydruku.');
      printFrame.remove();
      return;
    }

    const mmToPx = (mm) => mm * (96 / 25.4);
    const fitToOnePage = () => {
      const wrapper = doc.getElementById('print-scale-wrapper');
      if (!wrapper) return 1;

      const pageW = mmToPx(210);
      const pageH = mmToPx(297);
      const margin = mmToPx(15);

      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;

      wrapper.style.transform = 'none';

      const rect = wrapper.getBoundingClientRect();
      const contentW = Math.max(wrapper.scrollWidth, rect.width);
      const contentH = Math.max(wrapper.scrollHeight, rect.height);

      if (!contentW || !contentH) return 1;

      const scaleW = availW / contentW;
      const scaleH = availH / contentH;
      const scale = Math.min(1, scaleW, scaleH);

      wrapper.style.transformOrigin = 'top left';
      wrapper.style.transform = `scale(${scale})`;
      return scale;
    };

    doc.open();
    doc.write(`
      <html>
      <head>
        <title>Wydruk</title>
        <style>
         @page { size: A4; margin: 15mm; }
body { font-family: Arial, sans-serif; font-size: 11px; }
header, footer { width: 100%; display: flex; justify-content: space-between; align-items: center; }
header { margin-bottom: 10px; }
footer { margin-top: 15px; }
.logo { height: 40px; }
.city-date { text-align: right; font-weight: bold; }
table { 
  border-collapse: collapse; 
  width: 100%; 
  margin-top: 10px; 
  font-size: 11px;
  page-break-inside: avoid; /* nie dziel tabeli w połowie */
}
th, td { border: 1px solid #000; padding: 3px; text-align: left; }
svg { 
  max-width: 90%; 
  height: auto; 
  display: block; 
  margin: 10px auto; 
  page-break-inside: avoid;
}
.signature { margin-top: 25px; font-style: italic; page-break-inside: avoid; }

/* Fit-to-one-page wrapper */
#print-scale-wrapper { transform-origin: top left; }

        </style>
      </head>
      <body>
        <div id="print-scale-wrapper">
          <header>
            <img src="images/logo.png" class="logo" alt="Logo" />
            <div class="city-date">${sklepLabel ? sklepLabel + ', ' : ''}${dzisiaj}</div>
          </header>

          ${svgClone}
          ${tableClone}

          <footer>
            <div class="signature">
              Potwierdzam zgodność podanych wymiarów z moimi oczekiwaniami<br/>
              <br/><br/>
              ..................................................<br/>
              Podpis klienta
            </div>
          </footer>
        </div>
      </body>
      </html>
    `);

    doc.close();

    const cleanup = () => {
      try { printFrame.remove(); } catch (e) { }
    };

    try {
      if (printFrame.contentWindow) {
        printFrame.contentWindow.onafterprint = () => {
          cleanup();
        };
      }
    } catch (e) {
    }

    const startPrint = () => {
      try { fitToOnePage(); } catch (e) { }
      setTimeout(() => {
        try {
          printFrame.contentWindow?.focus();
          printFrame.contentWindow?.print();
        } catch (e) {
        }
      }, 0);
    };

    const waitForAssetsAndPrint = () => {
      try {
        const img = doc.querySelector('img.logo');
        if (img && !img.complete) {
          img.addEventListener('load', () => setTimeout(startPrint, 0), { once: true });
          img.addEventListener('error', () => setTimeout(startPrint, 0), { once: true });
          return;
        }

        setTimeout(startPrint, 150);
      } catch (e) {
        setTimeout(startPrint, 0);
      }
    };

    setTimeout(waitForAssetsAndPrint, 0);

    setTimeout(() => {
      const frame = document.getElementById('print-iframe');
      if (frame) frame.remove();
    }, 15000);
  };
  if (saveBtn) {
    saveBtn.disabled = false;
    saveBtn.onclick = () => {
      const payload = getPrintPayload();
      if (!payload) {
        alert('Brak danych do zapisu. Najpierw wygeneruj projekt (Wyślij).');
        return;
      }
      openSavePdfModal(payload);
    };
  }
}



}



  

 // Obsługa modala logowania
  const loginModal = document.getElementById('loginModal');
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');

  function openLoginModal() {
    loginModal.style.display = 'flex';
  }

  document.getElementById('login-button').addEventListener('click', openLoginModal);

  const storeOverlay = document.getElementById('storeSelectOverlay');
  document.querySelectorAll('[data-action="close-store-overlay"]').forEach(el => {
    el.addEventListener('click', () => {
      if (storeOverlay) storeOverlay.style.display = 'none';
    });
  });

  document.querySelectorAll('[data-action="open-login"]').forEach(el => {
    el.addEventListener('click', openLoginModal);
  });

  function closeLoginModal() {
    loginModal.style.display = 'none';
    loginError.textContent = '';
    loginForm.reset();
  }

  // === MODAL LISTY PROJEKTÓW ===
  function fillFormFromData(data) {
    if (!data || typeof data !== 'object') return;

    const type = data.type;
    const style = data.style;
    if (!type || !style) {
      console.error('Brak type/style w danych projektu', data);
      return;
    }

    const norm = (s) => String(s ?? '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/\s+/g, ' ');

    // Kliknij dokładnie ten przycisk, który normalnie ładuje formularz
    const desiredType = norm(type);
    const desiredStyle = norm(style);
    const menuBtn = Array.from(document.querySelectorAll('.submenu button')).find((btn) => {
      const bt = norm(btn.getAttribute('data-type'));
      const bs = norm(btn.getAttribute('data-style'));
      return bt === desiredType && bs === desiredStyle;
    });
    if (!menuBtn) {
      console.error('Nie znaleziono przycisku menu dla projektu:', type, style);
      return;
    }
    menuBtn.click();

    // Poczekaj aż formularz się wyrenderuje w kontenerze
    const waitForForm = (timeoutMs = 6000) => new Promise((resolve, reject) => {
      const start = Date.now();
      const tick = () => {
        const form = document.querySelector('#form-container form');
        if (form) {
          const inputsCount = form.querySelectorAll('input, select, textarea').length;
          if (inputsCount >= 3) return resolve(form);
        }
        if (Date.now() - start > timeoutMs) return reject(new Error('Formularz nie załadował się na czas'));
        setTimeout(tick, 80);
      };
      tick();
    });

    waitForForm()
      .then((form) => {
        console.log('[projekty] Import projektu:', { type, style, keys: Object.keys(data) });

        const setSelectWithRetry = (selectEl, desiredRaw, timeoutMs = 5000) => {
          const desired = String(desiredRaw ?? '').trim();
          if (!selectEl || !desired) return;

          const start = Date.now();
          const normVal = (s) => String(s ?? '').trim().toLowerCase();

          const trySet = () => {
            // 1) Najpierw spróbuj ustawić value bezpośrednio (zadziała, jeśli opcja już istnieje)
            selectEl.value = desired;
            if (normVal(selectEl.value) === normVal(desired)) {
              selectEl.dispatchEvent(new Event('change', { bubbles: true }));
              return;
            }

            // 2) Fallback: dopasuj po value albo po tekście opcji
            const options = Array.from(selectEl.options || []);
            const byValue = options.find(o => normVal(o.value) === normVal(desired));
            const byText = options.find(o => normVal(o.textContent) === normVal(desired));
            const opt = byValue || byText;

            if (opt) {
              selectEl.value = opt.value;
              selectEl.dispatchEvent(new Event('change', { bubbles: true }));
              return;
            }

            // jeśli nie ma opcji jeszcze, próbujemy do timeoutu
            if (Date.now() - start < timeoutMs) {
              setTimeout(trySet, 120);
            } else {
              console.warn('[projekty] Nie udało się ustawić selecta', selectEl.name || selectEl.id, 'na', desired);
            }
          };

          trySet();
        };

        // Uzupełnij input/select/textarea
        const inputs = form.querySelectorAll('input, select, textarea');
        let filled = 0;
        inputs.forEach((input) => {
          if (!input.name) return;
          if (data[input.name] === undefined) return;

          // Selecte często ładują opcje async, więc ustawiamy z retry
          if (input.tagName === 'SELECT') {
            setSelectWithRetry(input, data[input.name]);
            filled++;
            return;
          }

          if (input.type === 'checkbox' || input.type === 'radio') {
            input.checked = !!data[input.name];
            input.dispatchEvent(new Event('change', { bubbles: true }));
            filled++;
            return;
          }

          input.value = data[input.name];
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          filled++;
        });

        console.log('[projekty] Uzupełniono pól formularza:', filled);

        // Nici: po imporcie trzeba odświeżyć UI (setupNiciPicker robi render tylko na starcie)
        if (typeof renderNiciSelectedList === 'function' && data.nici_items !== undefined) {
          const hidden = form.querySelector('input[name="nici_items"]');
          if (hidden) {
            hidden.value = String(data.nici_items ?? '[]');
            hidden.dispatchEvent(new Event('input', { bubbles: true }));
            hidden.dispatchEvent(new Event('change', { bubbles: true }));

            try {
              const parsed = JSON.parse(hidden.value || '[]');
              if (Array.isArray(parsed)) {
                renderNiciSelectedList(form, parsed);
              }
            } catch (e) {
              console.warn('[projekty] Niepoprawny JSON nici_items');
            }
          }
        }

        // Odtwórz dataset (ważne dla obliczeń po "Wyślij")
        if (data.dataset && typeof data.dataset === 'object') {
          for (const key in data.dataset) {
            form.dataset[key] = data.dataset[key];
          }
        }

        // Uzupełnij tabelę wyników (jeżeli istnieje)
        if (Array.isArray(data.produkty) && data.produkty.length > 0) {
          const formKey = form.dataset.formKey;
          // Tabela jest tworzona dynamicznie (zwykle przy Wyślij). Przy imporcie musimy ją utworzyć ręcznie.
          if (formKey && typeof createResultTableIfNeeded === 'function') {
            try { createResultTableIfNeeded(formKey); } catch (e) { }
          }
          const table = formKey ? document.querySelector(`#table-${formKey}`) : null;
          const tbody = table ? table.querySelector('tbody') : null;
          if (tbody) {
            tbody.innerHTML = '';

            let kolkaRef = '';
            try {
              const kolkaObj = JSON.parse(form.dataset.kolka || '{}');
              kolkaRef = String(kolkaObj.referencja || '').trim();
            } catch (e) {
            }

            data.produkty.forEach((p) => {
              if (!p) return;
              const row = document.createElement('tr');
              const opisNorm = String(p.opis || '').toUpperCase();
              const refNorm = String(p.referencja || '').trim();

              if (kolkaRef && refNorm === kolkaRef) {
                row.setAttribute('data-row-type', 'kolka');
              }
              if (opisNorm.includes('WBIJANIE') && opisNorm.includes('K')) {
                row.setAttribute('data-row-type', 'wbijanie-kolek');
              }

              row.innerHTML = `
                <td data-label="Referencja" style="border: 1px solid #000; padding: 4px;">${p.referencja ?? ''}</td>
                <td data-label="Opis" style="border: 1px solid #000; padding: 4px;">${p.opis ?? ''}</td>
                <td data-label="Cena jednostkowa" style="border: 1px solid #000; padding: 4px;">${p.cena ?? ''}</td>
                <td data-label="Ilość (mb)" style="border: 1px solid #000; padding: 4px;">${p.ilosc ?? ''}</td>
                <td data-label="Suma" style="border: 1px solid #000; padding: 4px;">${p.suma ?? ''}</td>
              `;
              tbody.appendChild(row);
            });

            if (typeof dodajWierszSumy === 'function') {
              dodajWierszSumy(tbody);
            }

            // Fallback: upewnij się, że wiersz sumy istnieje
            const ensureSumRow = () => {
              const hasSum = !!tbody.querySelector('tr[data-suma]');
              if (hasSum) return true;
              if (typeof dodajWierszSumy === 'function') {
                try { dodajWierszSumy(tbody); } catch (e) { }
              }
              return !!tbody.querySelector('tr[data-suma]');
            };

            if (!ensureSumRow()) {
              // Ostateczny fallback - ręczne dodanie
              try {
                let suma = 0;
                tbody.querySelectorAll('tr').forEach(tr => {
                  if (tr.hasAttribute('data-suma')) return;
                  const last = tr.querySelector('td:last-child');
                  const v = parseFloat(String(last?.textContent || '').replace(',', '.'));
                  if (!Number.isNaN(v)) suma += v;
                });
                const rowSum = document.createElement('tr');
                rowSum.setAttribute('data-suma', 'true');
                rowSum.innerHTML = `
                  <td data-label="Razem" colspan="4" style="border: 1px solid #000; padding: 4px; font-weight: bold; text-align: right;">Razem:</td>
                  <td data-label="Suma" style="border: 1px solid #000; padding: 4px; font-weight: bold;">${suma.toFixed(2)}</td>
                `;
                tbody.appendChild(rowSum);
              } catch (e) {
                console.warn('[projekty] Nie udało się utworzyć wiersza SUMY po imporcie');
              }
            }

            normalizeResultTableStyles(table);

            // Edycja ceny (3 kolumna) + przeliczenie sumy
            tbody.querySelectorAll("tr:not([data-suma]) td:nth-child(3)").forEach(td => {
              td.contentEditable = "true";
              td.style.backgroundColor = "#fffbe6";
              td.addEventListener("input", () => {
                const row = td.closest("tr");
                if (!row) return;
                const ilosc = parseFloat(String(row.cells[3]?.innerText || '').replace(',', '.')) || 0;
                const cena = parseFloat(String(td.innerText || '').replace(',', '.')) || 0;
                if (row.cells[4]) row.cells[4].innerText = (ilosc * cena).toFixed(2);
                if (typeof dodajWierszSumy === 'function') dodajWierszSumy(tbody);
              });
            });

            // Edycja ilości (4 kolumna) + przeliczenie sumy
            tbody.querySelectorAll("tr:not([data-suma]) td:nth-child(4)").forEach(td => {
              const row = td.closest('tr');
              if (!row) return;

              if (row.getAttribute('data-row-type') === 'kolka') {
                td.contentEditable = 'false';
                return;
              }
              if (row.getAttribute('data-row-type') === 'wbijanie-kolek') {
                td.contentEditable = 'false';
                return;
              }

              td.contentEditable = 'true';
              td.style.backgroundColor = '#fffbe6';
              td.addEventListener('input', () => {
                const ilosc = parseFloat(String(td.innerText || '').replace(',', '.')) || 0;
                const cena = parseFloat(String(row.cells[2]?.innerText || '').replace(',', '.')) || 0;
                if (row.cells[4]) row.cells[4].innerText = (ilosc * cena).toFixed(2);
                if (typeof dodajWierszSumy === 'function') dodajWierszSumy(tbody);
              });
            });
          }

          // Podgląd SVG: odtwórz układ jak po Wyślij (tabela + svg w wrapperze)
          try {
            const section = document.querySelector('.future-section');
            const wrapperId = `result-wrapper-${formKey}`;
            let wrapper = document.getElementById(wrapperId);
            if (!wrapper) {
              wrapper = document.createElement('div');
              wrapper.id = wrapperId;
              wrapper.className = 'result-wrapper';
              section?.appendChild(wrapper);
            }

            const svgId = `svg-${formKey}`;
            let svgContainer = document.getElementById(svgId);
            if (!svgContainer) {
              svgContainer = document.createElement('div');
              svgContainer.id = svgId;
            }
            svgContainer.className = 'svg-preview';
            svgContainer.innerHTML = '';

            const tableContainer = table?.parentElement;
            if (tableContainer) tableContainer.classList.add('table-container');

            if (wrapper) {
              wrapper.innerHTML = '';
              if (tableContainer) wrapper.appendChild(tableContainer);
              wrapper.appendChild(svgContainer);
            }

            if (typeof drawCurtainSVGFromInputs === 'function') {
              drawCurtainSVGFromInputs(form, svgContainer, style);
            }
          } catch (e) {
            console.warn('[projekty] Nie udało się wyrenderować SVG po imporcie');
          }
        }
      })
      .catch((err) => {
        console.error('Błąd wypełniania formularza:', err);
        alert(err.message || 'Błąd wypełniania formularza');
      });
  }

  function ensureProjectsModal() {
    let modal = document.getElementById('projectsModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'projectsModal';
    modal.style.position = 'fixed';
    modal.style.left = '0';
    modal.style.top = '0';
    modal.style.right = '0';
    modal.style.bottom = '0';
    modal.style.background = 'rgba(0,0,0,0.55)';
    modal.style.display = 'none';
    modal.style.alignItems = 'center';
    modal.style.justifyContent = 'center';
    modal.style.zIndex = '9999';

    const box = document.createElement('div');
    box.style.width = 'min(680px, 92vw)';
    box.style.maxHeight = '80vh';
    box.style.background = '#fff';
    box.style.borderRadius = '12px';
    box.style.padding = '16px';
    box.style.boxShadow = '0 10px 30px rgba(0,0,0,0.25)';
    box.style.overflow = 'hidden';

    box.innerHTML = `
      <div data-field="sticky" style="position:sticky; top:0; background:#fff; z-index:2; padding-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
          <div style="font-weight:700; font-size:16px;">Zapisane projekty</div>
          <button type="button" data-action="close" style="border:none; background:transparent; font-size:22px; line-height:1; cursor:pointer;">&times;</button>
        </div>
        <div style="margin-top:10px; display:flex; gap:8px; align-items:center;">
          <input type="text" data-field="search" placeholder="Szukaj numer zamówienia (6 cyfr)" inputmode="numeric" maxlength="6" pattern="\\d{6}" style="flex:1; padding:10px; border-radius:8px; border:1px solid #ccc;" />
          <button type="button" data-action="clear-search" style="padding:10px 12px; border-radius:8px; border:1px solid #bbb; background:#fff; cursor:pointer;">Wyczyść</button>
        </div>
        <div data-field="status" style="margin-top:10px; font-size:13px;"></div>
      </div>
      <div data-field="list" style="margin-top:0; max-height: calc(80vh - 150px); overflow:auto; padding-right:4px;"></div>
    `;

    modal.appendChild(box);
    document.body.appendChild(modal);

    const close = () => {
      modal.style.display = 'none';
    };

    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });

    box.querySelector('[data-action="close"]')?.addEventListener('click', close);

    modal._close = close;
    modal._renderList = (projects) => {
      const listContainer = box.querySelector('[data-field="list"]');
      const status = box.querySelector('[data-field="status"]');
      if (!listContainer) return;

      if (!Array.isArray(projects) || projects.length === 0) {
        listContainer.innerHTML = '<div style="font-size:13px; color:#666;">Brak zapisanych projektów.</div>';
        return;
      }

      const rows = projects.map(p => {
        const order = p.order_number ? `<strong>Zamówienie:</strong> ${p.order_number}` : '';
        const meta = [order, p.type, p.style].filter(Boolean).join(' • ');
        const created = p.created ? new Date(p.created).toLocaleString('pl-PL') : '';

        return `
          <div style="border:1px solid #ddd; border-radius:8px; padding:12px; margin-bottom:10px; background:#fafafa;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
              <div style="flex:1;">
                <div style="font-weight:600; font-size:14px;">${p.folder}</div>
                ${meta ? `<div style="font-size:12px; color:#555; margin-top:2px;">${meta}</div>` : ''}
                ${created ? `<div style="font-size:11px; color:#888; margin-top:4px;">${created}</div>` : ''}
              </div>
              <div style="display:flex; flex-direction:column; gap:6px;">
                <button data-action="print" data-url="${p.url}" style="padding:6px 10px; font-size:12px; border-radius:6px; border:1px solid #455a64; background:#607d8b; color:#fff; cursor:pointer;">Drukuj</button>
                <button data-action="import" data-json-url="${p.json_url || ''}" style="padding:6px 10px; font-size:12px; border-radius:6px; border:1px solid #f57c00; background:#ff9800; color:#fff; cursor:pointer;">Otwórz</button>
              </div>
            </div>
          </div>
        `;
      }).join('');

      listContainer.innerHTML = rows;

      const printHtmlInIframe = async (html) => {
        const existingFrame = document.getElementById('print-iframe');
        if (existingFrame) existingFrame.remove();
        const printFrame = document.createElement('iframe');
        printFrame.id = 'print-iframe';
        printFrame.setAttribute('aria-hidden', 'true');
        printFrame.style.position = 'fixed';
        printFrame.style.right = '0';
        printFrame.style.bottom = '0';
        printFrame.style.width = '0';
        printFrame.style.height = '0';
        printFrame.style.border = '0';
        printFrame.style.visibility = 'hidden';
        document.body.appendChild(printFrame);

        const doc = printFrame.contentDocument || printFrame.contentWindow?.document;
        if (!doc) throw new Error('Brak dostępu do dokumentu wydruku');

        const mmToPx = (mm) => mm * (96 / 25.4);
        const fitToOnePage = () => {
          const wrapper = doc.getElementById('print-scale-wrapper');
          if (!wrapper) return 1;

          const pageW = mmToPx(210);
          const pageH = mmToPx(297);
          const margin = mmToPx(15);
          const availW = pageW - margin * 2;
          const availH = pageH - margin * 2;

          wrapper.style.transform = 'none';
          const rect = wrapper.getBoundingClientRect();
          const contentW = Math.max(wrapper.scrollWidth, rect.width);
          const contentH = Math.max(wrapper.scrollHeight, rect.height);
          if (!contentW || !contentH) return 1;

          const scaleW = availW / contentW;
          const scaleH = availH / contentH;
          const scale = Math.min(1, scaleW, scaleH);
          wrapper.style.transformOrigin = 'top left';
          wrapper.style.transform = `scale(${scale})`;
          return scale;
        };

        const isFullDoc = /<\s*html[\s>]/i.test(String(html || ''));
        const printDocHtml = isFullDoc ? String(html) : `
          <!doctype html>
          <html>
          <head>
            <meta charset="utf-8" />
            <title>Wydruk</title>
            <style>
              @page { size: A4; margin: 15mm; }
              body { font-family: Arial, sans-serif; font-size: 11px; }
              header, footer { width: 100%; display: flex; justify-content: space-between; align-items: center; }
              header { margin-bottom: 10px; }
              footer { margin-top: 15px; }
              .logo { height: 40px; }
              .city-date { text-align: right; font-weight: bold; }
              table {
                border-collapse: collapse;
                width: 100%;
                margin-top: 10px;
                font-size: 11px;
                page-break-inside: avoid;
              }
              th, td { border: 1px solid #000; padding: 3px; text-align: left; }
              svg {
                max-width: 90%;
                height: auto;
                display: block;
                margin: 10px auto;
                page-break-inside: avoid;
              }
              .signature { margin-top: 25px; font-style: italic; page-break-inside: avoid; }
              #print-scale-wrapper { transform-origin: top left; }
            </style>
          </head>
          <body>
            <div id="print-scale-wrapper">${String(html || '')}</div>
          </body>
          </html>
        `;

        doc.open();
        doc.write(printDocHtml);
        doc.close();

        await new Promise(resolve => setTimeout(resolve, 50));
        try { fitToOnePage(); } catch (e) { }
        printFrame.contentWindow?.focus();
        printFrame.contentWindow?.print();

        setTimeout(() => {
          const frame = document.getElementById('print-iframe');
          if (frame) frame.remove();
        }, 15000);
      };

      listContainer.querySelectorAll('[data-action="print"]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const url = btn.dataset.url;
          if (!url) return;
          try {
            const res = await fetch(url, { cache: 'no-store' });
            const html = await res.text();
            await printHtmlInIframe(html);
          } catch (e) {
            console.error(e);
            alert('Błąd druku projektu');
          }
        });
      });

      listContainer.querySelectorAll('[data-action="import"]').forEach(btn => {
        btn.addEventListener('click', () => {
          const jsonUrl = btn.dataset.jsonUrl;
          if (!jsonUrl) {
            alert('Brak linku do danych projektu (json_url).');
            return;
          }

          // Wyczyść formularz przed wgraniem
          if (typeof resetForm === 'function') resetForm();

          fetch(jsonUrl)
            .then(r => r.json())
            .then(project => {
              const formData = project?.form_data;
              if (!formData || typeof formData !== 'object') {
                throw new Error('Projekt nie zawiera form_data');
              }
              fillFormFromData(formData);
              modal._close();
            })
            .catch(err => {
              console.error(err);
              alert(err?.message || 'Błąd wgrywania projektu');
            });
        });
      });
    };

    const searchInput = box.querySelector('[data-field="search"]');
    const clearSearchBtn = box.querySelector('[data-action="clear-search"]');
    const applyFilter = () => {
      const all = Array.isArray(modal._allProjects) ? modal._allProjects : [];
      const q = String(searchInput?.value || '').replace(/\D+/g, '').slice(0, 6);
      if (searchInput && searchInput.value !== q) searchInput.value = q;
      if (!q) {
        modal._renderList(all);
        return;
      }
      const filtered = all.filter(p => String(p.order_number || '').includes(q));
      modal._renderList(filtered);
    };

    if (searchInput) {
      searchInput.addEventListener('input', applyFilter);
    }
    if (clearSearchBtn) {
      clearSearchBtn.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        applyFilter();
      });
    }

    return modal;
  }

  function openProjectsModal() {
    const modal = ensureProjectsModal();
    const status = modal.querySelector('[data-field="status"]');
    const listContainer = modal.querySelector('[data-field="list"]');
    if (status) status.textContent = 'Ładowanie listy projektów...';
    if (listContainer) listContainer.innerHTML = '';

    modal.style.display = 'flex';

    fetch('backend/list_projects.php')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          if (status) status.textContent = '';
          modal._allProjects = Array.isArray(data.projects) ? data.projects : [];
          modal._renderList(modal._allProjects);
        } else {
          if (status) status.textContent = data.error || 'Błąd ładowania projektów';
        }
      })
      .catch(err => {
        if (status) status.textContent = 'Błąd sieci';
        console.error(err);
      });
  }

  // Przycisk PROJEKTY
  const projectsBtn = document.getElementById('projects-button');
  if (projectsBtn) {
    projectsBtn.addEventListener('click', openProjectsModal);
  }

  document.querySelectorAll('[data-action="close-login"]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      closeLoginModal();
    });
  });

  loginModal?.addEventListener('click', (e) => {
    if (e.target === loginModal) closeLoginModal();
  });

  document.addEventListener('keydown', (e) => {
    if (loginModal?.style.display !== 'flex') return;
    if (e.key === 'Escape') closeLoginModal();
  });

  const mobileActions = document.getElementById('mobileActions');
  const mobileActionsToggle = document.getElementById('mobileActionsToggle');
  const mobileActionsMenu = document.getElementById('mobileActionsMenu');
  const closeMobileActions = () => {
    if (!mobileActions) return;
    mobileActions.classList.remove('is-open');
    if (mobileActionsToggle) mobileActionsToggle.setAttribute('aria-expanded', 'false');
  };

  if (mobileActions && mobileActionsToggle && mobileActionsMenu) {
    const updateAriaHidden = () => {
      const isPhone = document.documentElement.classList.contains('is-phone');
      mobileActions.setAttribute('aria-hidden', isPhone ? 'false' : 'true');
    };
    updateAriaHidden();
    window.addEventListener('resize', updateAriaHidden);
    window.addEventListener('orientationchange', updateAriaHidden);

    mobileActionsToggle.addEventListener('click', () => {
      const next = !mobileActions.classList.contains('is-open');
      mobileActions.classList.toggle('is-open', next);
      mobileActionsToggle.setAttribute('aria-expanded', next ? 'true' : 'false');
    });

    document.addEventListener('click', (e) => {
      if (!mobileActions.classList.contains('is-open')) return;
      if (mobileActions.contains(e.target)) return;
      closeMobileActions();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeMobileActions();
    });

    mobileActionsMenu.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      closeMobileActions();

      if (action === 'projects') {
        const projectsBtn = document.getElementById('projects-button');
        if (projectsBtn) projectsBtn.click();
        return;
      }

      if (action === 'change-store') {
        const form = document.getElementById('formsklep');
        if (form && typeof form.requestSubmit === 'function') {
          form.requestSubmit();
        } else if (form) {
          form.submit();
        }
        return;
      }

      if (action === 'login') {
        const loginBtn = document.getElementById('login-button');
        if (loginBtn) loginBtn.click();
        return;
      }
    });
  }

 loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const formData = new FormData(loginForm);

  try {
    const response = await fetch('backend/login.php', {
      method: 'POST',
      body: formData
    });

    console.log("Response status:", response.status);

    const rawText = await response.text();
    console.log("Raw response:", rawText);

    let result;
    try {
      result = JSON.parse(rawText);
    } catch (parseErr) {
      console.error("Błąd parsowania JSON:", parseErr);
      loginError.textContent = "Serwer zwrócił niepoprawną odpowiedź";
      return;
    }

    if (result.success) {
      closeLoginModal();
      window.location.href = "backend/panel.php";
    } else {
      loginError.textContent = result.message || "Nieprawidłowe dane logowania";
    }
  } catch (err) {
    console.error("Fetch error:", err);
    loginError.textContent = "Błąd połączenia z serwerem";
  }
});

});



