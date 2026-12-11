const KonfiguratorWzorowModule = {
  history: new Map(),
  isInitialized: false,
  searchState: {
    term: '',
    filteredCount: 0,
    totalCount: 0
  },

  availableVariables: [
    'szerokosc',
    'wysokosc',
    'obszycie',
    'cm_na_metr',
    'kolka_na_metr',
    'ilosc_w_paczce',
    'ilosc',
    'rozmiar_tasma',
    'marszczenie_tasma',
    'obszycieGora',
    'szerokosc_szelki',
    'wysokosc_szelki',
    'typ',
    'IloscKolek',
    'cenaKolka',
    'wysokosc_tunelu'
  ],

  suggestedVarsByStyle: {
    'kółka': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'kolka_na_metr', 'IloscKolek', 'cenaKolka', 'ilosc_w_paczce'],
    'taśma': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'rozmiar_tasma', 'marszczenie_tasma'],
    'szelki': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'kolka_na_metr', 'szerokosc_szelki', 'wysokosc_szelki', 'typ'],
    'zabki': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'obszycieGora'],
    'tunel': ['szerokosc', 'wysokosc', 'obszycie', 'cm_na_metr', 'wysokosc_tunelu']
  },

  initBuilder() {
    console.log('🚀 Inicjalizacja KonfiguratorWzorowModule...');
    
    if (this.isInitialized) {
      console.log('⚠️ Moduł już zainicjalizowany');
      return;
    }

    try {
      this.initGrouping();
      this.initCalculatorButtons();
      this.initSaveButtons();
      this.initDeleteButtons();
      this.initTestFunctionality();
      this.initHistoryFunctionality();
      this.initValidation();
      this.initModal();
      this.initSearch();
      this.updateVariableButtons();

      this.initScopeToggle();

      document.querySelectorAll('.wzor-card').forEach(card => {
        const display = card.querySelector('.formula-display');
        if (!display) return;
        this.updateCardVariables(card, display.textContent || '');
      });
      
      this.isInitialized = true;
      console.log('✅ KonfiguratorWzorowModule zainicjalizowany');
    } catch (error) {
      console.error('❌ Błąd podczas inicjalizacji:', error);
    }
  },

  initScopeToggle() {
    const root = document.querySelector('.konfigurator-wzorow-root');
    if (!root) return;
    const role = root.dataset.role || '';
    if (role !== 'admin') return;

    document.querySelectorAll('.scope-toggle [data-scope]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const scope = btn.dataset.scope || 'effective';
        try {
          const res = await fetch(`konfigurator_wzorow.php?scope=${encodeURIComponent(scope)}`);
          const html = await res.text();
          const content = document.getElementById('content');
          if (content) {
            content.innerHTML = html;
          } else {
            root.outerHTML = html;
          }
          this.isInitialized = false;
          this.initBuilder();
        } catch (err) {
          console.error(err);
          this.showNotification('Błąd przełączania widoku', 'error');
        }
      });
    });
  },

  initGrouping() {
    document.querySelectorAll('.type-group').forEach(group => {
      group.classList.add('expanded');
    });
    
    document.querySelectorAll('.style-group').forEach(group => {
      group.classList.remove('expanded');
    });
    
    document.querySelectorAll('.wzor-card').forEach(card => {
      card.classList.remove('expanded');
    });
  },

  toggleTypeGroup(header) {
    const group = header.closest('.type-group');
    group.classList.toggle('expanded');
  },

  toggleStyleGroup(header) {
    const group = header.closest('.style-group');
    group.classList.toggle('expanded');
  },

  toggleWzorCard(btn) {
    const card = btn.closest('.wzor-card');
    card.classList.toggle('expanded');
  },

  initSearch() {
    const searchInput = document.getElementById('searchInput');
    const clearButton = document.getElementById('clearSearch');
    
    if (!searchInput) return;
    
    searchInput.addEventListener('input', (e) => {
      this.performSearch(e.target.value);
    });
    
    clearButton.addEventListener('click', () => {
      searchInput.value = '';
      this.performSearch('');
    });
  },

  performSearch(term) {
    const searchTerm = term.toLowerCase().trim();
    const clearButton = document.getElementById('clearSearch');
    const searchStats = document.getElementById('searchStats');
    
    this.searchState.term = searchTerm;
    
    if (searchTerm === '') {
      this.resetSearch();
      clearButton.style.display = 'none';
      searchStats.style.display = 'none';
      return;
    }
    
    clearButton.style.display = 'block';
    
    let totalFormulas = 0;
    let matchingFormulas = 0;
    
    document.querySelectorAll('.type-group').forEach(typeGroup => {
      let typeHasMatches = false;
      
      typeGroup.querySelectorAll('.style-group').forEach(styleGroup => {
        let styleHasMatches = false;
        
        styleGroup.querySelectorAll('.wzor-card').forEach(card => {
          totalFormulas++;
          
          const formula = card.dataset.formula || '';
          const name = card.querySelector('.wzor-name')?.textContent || '';
          const typeText = typeGroup.dataset.type || '';
          const styleText = styleGroup.dataset.style || '';
          
          const matches = 
            formula.toLowerCase().includes(searchTerm) ||
            name.toLowerCase().includes(searchTerm) ||
            typeText.toLowerCase().includes(searchTerm) ||
            styleText.toLowerCase().includes(searchTerm);
          
          if (matches) {
            card.style.display = 'block';
            styleHasMatches = true;
            typeHasMatches = true;
            matchingFormulas++;
            this.highlightSearchTerms(card, searchTerm);
          } else {
            card.style.display = 'none';
          }
        });
        
        if (styleHasMatches) {
          styleGroup.style.display = 'block';
          styleGroup.classList.add('expanded');
        } else {
          styleGroup.style.display = 'none';
        }
      });
      
      if (typeHasMatches) {
        typeGroup.style.display = 'block';
        typeGroup.classList.add('expanded', 'filtered');
      } else {
        typeGroup.style.display = 'none';
      }
    });
    
    this.searchState.filteredCount = matchingFormulas;
    this.searchState.totalCount = totalFormulas;
    
    searchStats.textContent = `Znaleziono ${matchingFormulas} z ${totalFormulas} wzorów`;
    searchStats.style.display = 'block';
  },

  resetSearch() {
    document.querySelectorAll('.search-highlight').forEach(el => {
      const parent = el.parentNode;
      parent.replaceChild(document.createTextNode(el.textContent), el);
    });
    
    document.querySelectorAll('.type-group').forEach(group => {
      group.style.display = 'block';
      group.classList.remove('filtered');
      group.classList.add('expanded');
    });
    
    document.querySelectorAll('.style-group').forEach(group => {
      group.style.display = 'block';
      group.classList.remove('expanded');
    });
    
    document.querySelectorAll('.wzor-card').forEach(card => {
      card.style.display = 'block';
    });
  },

  highlightSearchTerms(element, term) {
    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null,
      false
    );
    
    const textNodes = [];
    let node;
    
    while (node = walker.nextNode()) {
      textNodes.push(node);
    }
    
    textNodes.forEach(textNode => {
      const text = textNode.textContent;
      const regex = new RegExp(`(${term})`, 'gi');
      
      if (regex.test(text)) {
        const highlightedHTML = text.replace(regex, '<span class="search-highlight">$1</span>');
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = highlightedHTML;
        
        while (tempDiv.firstChild) {
          textNode.parentNode.insertBefore(tempDiv.firstChild, textNode);
        }
        textNode.parentNode.removeChild(textNode);
      }
    });
  },

  updateVariableButtons() {
    document.querySelectorAll('.wzor-card').forEach(card => {
      const formula = card.dataset.formula || '';
      const variables = JSON.parse(card.dataset.variables || '[]');
      const testPanel = card.querySelector('.test-panel');
      
      if (testPanel) {
        const testInputs = testPanel.querySelector('.test-inputs');
        testInputs.innerHTML = '';
        
        variables.forEach(variable => {
          const input = document.createElement('input');
          input.type = 'number';
          input.placeholder = this.getVariableLabel(variable);
          input.setAttribute('data-var', variable);
          input.value = this.getDefaultValue(variable);
          testInputs.appendChild(input);
        });
      }
    });
  },

  getVariableLabel(variable) {
    const labels = {
      'szerokosc': 'Szerokość',
      'wysokosc': 'Wysokość',
      'obszycie': 'Obszycie',
      'cm_na_metr': 'Cm na metr',
      'kolka_na_metr': 'Kółka na metr',
      'ilosc': 'Ilość (legacy)',
      'ilosc_w_paczce': 'Ilość w paczce',
      'cenaKolka': 'Cena kółka',
      'rozmiar_tasma': 'Rozmiar taśmy',
      'marszczenie_tasma': 'Marszczenie taśmy',
      'szerokosc_szelki': 'Szerokość szelki',
      'wysokosc_szelki': 'Wysokość szelki',
      'obszycieGora': 'Obszycie góra',
      'wysokosc_tunelu': 'Wysokość tunelu',
      'typ': 'Typ',
      'IloscKolek': 'Ilość kółek'
    };
    return labels[variable] || variable;
  },

  getDefaultValue(variable) {
    const defaults = {
      'szerokosc': 200,
      'wysokosc': 150,
      'obszycie': 5,
      'cm_na_metr': 100,
      'kolka_na_metr': 6,
      'ilosc': 10,
      'ilosc_w_paczce': 10,
      'cenaKolka': 2.5,
      'rozmiar_tasma': 3,
      'marszczenie_tasma': 2,
      'szerokosc_szelki': 10,
      'wysokosc_szelki': 10,
      'obszycieGora': 5,
      'wysokosc_tunelu': 8,
      'typ': 1,
      'IloscKolek': 20
    };
    return defaults[variable] || 0;
  },

  initCalculatorButtons() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('.calc-btn')) {
        e.preventDefault();
        e.stopPropagation();
        
        const btn = e.target.closest('.calc-btn');
        const row = btn.closest('.wzor-card');
        const display = row.querySelector('.formula-display');
        const preview = row.querySelector('.formula-preview');
        
        if (!row || !display || !preview) {
          console.error('❌ Nie znaleziono wymaganych elementów');
          return;
        }
        
        this.handleButtonClick(btn, display, preview, row);
      }
    });

    document.addEventListener('input', (e) => {
      if (e.target.classList.contains('formula-display')) {
        const display = e.target;
        const row = display.closest('.wzor-card');
        const preview = row.querySelector('.formula-preview');
        if (preview) {
          this.updatePreview(display.textContent, preview);
          this.updateCardVariables(row, display.textContent);
        }
      }
    });

    document.addEventListener('keyup', (e) => {
      if (e.target.classList.contains('formula-display')) {
        const display = e.target;
        const row = display.closest('.wzor-card');
        const preview = row.querySelector('.formula-preview');
        if (preview) {
          this.updatePreview(display.textContent, preview);
          this.updateCardVariables(row, display.textContent);
        }
      }
    });
  },

  updateCardVariables(card, formula) {
    const usedVariables = this.extractVariablesFromFormula(formula);
    card.dataset.variables = JSON.stringify(usedVariables);
    
    const variablesGrid = card.querySelector('.variables-grid');
    const palette = this.getFilteredVariablePalette(card, formula);
    if (variablesGrid && palette.length > 0) {
      variablesGrid.innerHTML = '';
      
      palette.forEach(variable => {
        const btn = document.createElement('button');
        btn.className = 'calc-btn variable';
        btn.setAttribute('data-value', variable);
        btn.title = this.getVariableLabel(variable);
        btn.innerHTML = `<i class="fas fa-${this.getVariableIcon(variable)}"></i><br><span class="var-label">${variable}</span>`;
        variablesGrid.appendChild(btn);
      });
      
      card.querySelector('.variables-section').style.display = 'block';
    } else {
      card.querySelector('.variables-section').style.display = 'none';
    }
    
    const testInputs = card.querySelector('.test-inputs');
    if (testInputs) {
      testInputs.innerHTML = '';
      
      usedVariables.forEach(variable => {
        const wrap = document.createElement('div');
        wrap.className = 'test-input';

        const label = document.createElement('label');
        label.textContent = this.getVariableLabel(variable);

        const input = document.createElement('input');
        input.type = 'number';
        input.setAttribute('data-var', variable);
        input.value = this.getDefaultValue(variable);

        wrap.appendChild(label);
        wrap.appendChild(input);
        testInputs.appendChild(wrap);
      });
    }
  },

  extractVariablesFromFormula(formula) {
    const availableVariables = this.availableVariables;
    const usedVariables = [];
    availableVariables.forEach(variable => {
      const regex = new RegExp('\\b' + variable + '\\b');
      if (regex.test(formula)) {
        usedVariables.push(variable);
      }
    });
    
    return usedVariables;
  },

  getFilteredVariablePalette(card, formula) {
    const used = this.extractVariablesFromFormula(formula);
    const style = (card.closest('.style-group')?.dataset?.style || '').toLowerCase();
    const suggested = this.suggestedVarsByStyle[style] || [];
    const set = new Set([...used, ...suggested]);
    return Array.from(set);
  },

  getVariableIcon(variable) {
    const icons = {
      'szerokosc': 'arrows-alt-h',
      'wysokosc': 'arrows-alt-v',
      'obszycie': 'cut',
      'cm_na_metr': 'ruler',
      'kolka_na_metr': 'ruler-horizontal',
      'ilosc': 'hashtag',
      'ilosc_w_paczce': 'box',
      'cenaKolka': 'euro-sign',
      'rozmiar_tasma': 'ruler',
      'marszczenie_tasma': 'compress-arrows-alt',
      'szerokosc_szelki': 'arrows-alt-h',
      'wysokosc_szelki': 'arrows-alt-v',
      'obszycieGora': 'cut',
      'wysokosc_tunelu': 'arrows-alt-v',
      'typ': 'cog',
      'IloscKolek': 'circle'
    };
    return icons[variable] || 'question';
  },

  handleButtonClick(btn, display, preview, row) {
    const action = btn.dataset.action;
    const value = btn.dataset.value;
    
    try {
      switch (action) {
        case 'clear':
          this.clearDisplay(display, preview, row);
          break;
        case 'backspace':
          this.backspace(display, preview, row);
          break;
        case 'save':
          this.saveFormula(row);
          break;
        case 'test':
          this.toggleTestPanel(row);
          break;
        case 'history':
          this.toggleHistoryPanel(row);
          break;
        default:
          if (value) {
            this.addToDisplay(display, preview, value, btn.classList.contains('operator'), row);
          }
      }
    } catch (error) {
      console.error('❌ Błąd:', error);
      this.showNotification('Błąd: ' + error.message, 'error');
    }
  },

  clearDisplay(display, preview, row) {
    display.textContent = '';
    preview.textContent = '';
    preview.className = 'formula-preview';
    this.updateCardVariables(row, '');
    this.addToHistory(row, 'Clear', '');
  },

  backspace(display, preview, row) {
    display.focus();
    
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return;
    
    const range = selection.getRangeAt(0);
    
    if (range.collapsed) {
      const cursorPos = this.getCursorPosition(display);
      if (cursorPos > 0) {
        this.setCursorPosition(display, cursorPos - 1);
        const newRange = selection.getRangeAt(0);
        newRange.setEnd(range.endContainer, range.endOffset);
        newRange.deleteContents();
      }
    } else {
      range.deleteContents();
    }
    
    const newText = display.textContent;
    this.updatePreview(newText, preview);
    this.updateCardVariables(row, newText);
    this.addToHistory(row, 'Backspace', newText);
  },

addToDisplay(display, preview, value, isOperator, row) {
  // 🔧 Naprawa focusa — upewniamy się, że kursor jest w polu wzoru
  if (document.activeElement !== display) {
    display.focus();
  }

  let selection = window.getSelection();

  // jeśli nie ma zaznaczenia (użytkownik nie kliknął wcześniej we wzór)
  if (!selection.rangeCount) {
    const range = document.createRange();
    range.selectNodeContents(display);
    range.collapse(false);
    selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }

  const range = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  let textToInsert = value;

  if (isOperator && value.length === 1) {
    textToInsert = ' ' + value + ' ';
  } else if (value.length > 1 && !isOperator) {
    const currentText = display.textContent;
    const cursorPos = this.getCursorPosition(display);

    if (
      cursorPos > 0 &&
      currentText[cursorPos - 1] &&
      currentText[cursorPos - 1].trim() &&
      !this.endsWithOperator(currentText.substring(0, cursorPos))
    ) {
      textToInsert = ' + ' + value;
    }
  }

  if (range) {
    range.deleteContents();
    const textNode = document.createTextNode(textToInsert);
    range.insertNode(textNode);

    range.setStartAfter(textNode);
    range.setEndAfter(textNode);
    selection.removeAllRanges();
    selection.addRange(range);
  } else {
    display.textContent += textToInsert;
  }

  const newText = display.textContent;
  this.updatePreview(newText, preview);
  this.updateCardVariables(row, newText);
  this.addToHistory(row, value, newText);
},
  
  getCursorPosition(element) {
    const selection = window.getSelection();
    if (selection.rangeCount === 0) return 0;
    
    const range = selection.getRangeAt(0);
    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(element);
    preCaretRange.setEnd(range.endContainer, range.endOffset);
    
    return preCaretRange.toString().length;
  },
  
  setCursorPosition(element, position) {
    const range = document.createRange();
    const selection = window.getSelection();
    
    let currentPos = 0;
    let found = false;
    
    const walkTextNodes = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const nextPos = currentPos + node.length;
        if (!found && position >= currentPos && position <= nextPos) {
          range.setStart(node, position - currentPos);
          range.setEnd(node, position - currentPos);
          found = true;
          return;
        }
        currentPos = nextPos;
      } else {
        for (let i = 0; i < node.childNodes.length; i++) {
          walkTextNodes(node.childNodes[i]);
          if (found) return;
        }
      }
    };
    
    walkTextNodes(element);
    
    if (found) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
  },

  endsWithOperator(text) {
    return /[+\-*/^()\s]$/.test(text.trim());
  },

  updatePreview(formula, preview) {
    if (!formula) {
      preview.textContent = '';
      preview.className = 'formula-preview';
      return;
    }

    try {
      let readable = formula
        .replace(/szerokosc/g, 'W')
        .replace(/wysokosc/g, 'H')
        .replace(/obszycie/g, 'O')
        .replace(/ilosc/g, 'N')
        .replace(/cenaKolka/g, 'P')
        .replace(/\*/g, '×')
        .replace(/sqrt/g, '√');
      
      preview.textContent = `Preview: ${readable}`;
      preview.className = 'formula-preview valid';
    } catch (error) {
      preview.textContent = 'Błąd składni';
      preview.className = 'formula-preview invalid';
    }
  },

  addToHistory(row, operation, result) {
    const id = row.dataset.id;
    if (!this.history.has(id)) {
      this.history.set(id, []);
    }
    
    const timestamp = new Date().toLocaleTimeString();
    this.history.get(id).unshift({
      operation,
      result,
      timestamp
    });

    if (this.history.get(id).length > 10) {
      this.history.set(id, this.history.get(id).slice(0, 10));
    }

    this.updateHistoryDisplay(row);
  },

  updateHistoryDisplay(row) {
    const historyList = row.querySelector('.history-list');
    if (!historyList) return;

    const id = row.dataset.id;
    const history = this.history.get(id) || [];

    historyList.innerHTML = '';
    history.forEach(entry => {
      const div = document.createElement('div');
      div.className = 'history-entry';
      div.innerHTML = `
        <span class="history-time">${entry.timestamp}</span>
        <span class="history-op">${entry.operation}</span>
        <span class="history-result">${entry.result}</span>
      `;
      historyList.appendChild(div);
    });
  },

  initSaveButtons() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('.save-final')) {
        e.preventDefault();
        const btn = e.target.closest('.save-final');
        const row = btn.closest('.wzor-card');
        this.saveFormula(row);
      }
    });
  },

  async saveFormula(row) {
    const id = row.dataset.id;
    const formula = row.querySelector('.formula-display').textContent;

    if (!formula) {
      this.showNotification('Wzór nie może być pusty', 'error');
      return;
    }

    try {
      const response = await fetch('save_wzor.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          id: id,
          wzor: formula
        })
      });

      const data = await response.json();

      if (data.success) {
        row.dataset.formula = formula;
        if (data.id) row.dataset.id = String(data.id);
        if (typeof data.sklep_id !== 'undefined') row.dataset.sklepId = String(data.sklep_id);
        this.showNotification('Wzór zapisany!', 'success');
      } else {
        this.showNotification('Błąd zapisu: ' + (data.error || 'Nieznany błąd'), 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      this.showNotification('Błąd połączenia', 'error');
    }
  },

  initDeleteButtons() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('.delete-btn')) {
        e.preventDefault();
        e.stopPropagation();
        const btn = e.target.closest('.delete-btn');
        const id = btn.dataset.id;
        
        if (confirm('Czy na pewno chcesz usunąć ten wzór?')) {
          this.deleteFormula(id, btn.closest('.wzor-card'));
        }
      }
    });
  },

  async deleteFormula(id, card) {
    try {
      const response = await fetch('delete_wzor.php?id=' + id, {
        method: 'GET'
      });

      const data = await response.json();

      if (data.success) {
        this.showNotification('Wzór usunięty', 'success');
        setTimeout(() => {
          location.reload();
        }, 300);
      } else {
        this.showNotification('Błąd usuwania: ' + (data.error || 'Nieznany błąd'), 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      this.showNotification('Błąd połączenia', 'error');
    }
  },

  initTestFunctionality() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('.calc-test-btn')) {
        e.preventDefault();
        const btn = e.target.closest('.calc-test-btn');
        const panel = btn.closest('.test-panel');
        const card = btn.closest('.wzor-card');
        this.testFormula(card, panel);
      }
    });
  },

  toggleTestPanel(row) {
    const testPanel = row.querySelector('.test-panel');
    const historyPanel = row.querySelector('.history-panel');
    
    if (historyPanel.style.display === 'block') {
      historyPanel.style.display = 'none';
    }
    
    testPanel.style.display = testPanel.style.display === 'none' ? 'block' : 'none';
  },

  testFormula(card, panel) {
    const inputs = panel.querySelectorAll('input[data-var]');
    const resultSpan = panel.querySelector('.result-value');
    this.evaluateByBackend(card, inputs)
      .then(result => {
        resultSpan.textContent = Number(result).toFixed(2);
        this.showNotification('Test zakończony', 'success');
      })
      .catch(err => {
        resultSpan.textContent = 'Błąd';
        this.showNotification('Błąd w formule: ' + (err?.message || String(err)), 'error');
      });
  },

  initHistoryFunctionality() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('.clear-history-btn')) {
        e.preventDefault();
        const btn = e.target.closest('.clear-history-btn');
        const card = btn.closest('.wzor-card');
        const id = card.dataset.id;
        
        this.history.set(id, []);
        this.updateHistoryDisplay(card);
        this.showNotification('Historia wyczyszczona', 'info');
      }
    });
  },

  toggleHistoryPanel(row) {
    const historyPanel = row.querySelector('.history-panel');
    const testPanel = row.querySelector('.test-panel');
    
    if (testPanel.style.display === 'block') {
      testPanel.style.display = 'none';
    }
    
    historyPanel.style.display = historyPanel.style.display === 'none' ? 'block' : 'none';
    this.updateHistoryDisplay(row);
  },

  initValidation() {
    document.addEventListener('click', (e) => {
      if (e.target.closest('.validate-formula')) {
        e.preventDefault();
        const btn = e.target.closest('.validate-formula');
        const card = btn.closest('.wzor-card');
        this.validateFormula(card);
      }
    });
  },

  validateFormula(card) {
    const formula = card.querySelector('.formula-display').textContent;
    const preview = card.querySelector('.formula-preview');

    if (!formula) {
      this.showNotification('Wzór jest pusty', 'error');
      return;
    }

    // Walidacja = spróbuj policzyć wzór backendem na przykładowych wartościach
    const variables = this.extractVariablesFromFormula(formula);
    const fakeInputs = variables.map(v => ({ dataset: { var: v }, value: String(this.getDefaultValue(v)) }));

    this.evaluateByBackend(card, fakeInputs)
      .then(() => {
        this.showNotification('Wzór jest poprawny ✓', 'success');
        preview.textContent = 'Wzór poprawny ✓';
        preview.className = 'formula-preview valid';
      })
      .catch((error) => {
        this.showNotification('Błąd w wzorze: ' + (error?.message || String(error)), 'error');
        preview.textContent = 'Błąd: ' + (error?.message || String(error));
        preview.className = 'formula-preview invalid';
      });
  },

  async evaluateByBackend(card, inputsNodeList) {
    const formula = card.querySelector('.formula-display').textContent;
    const typeGroup = card.closest('.type-group');
    const styleGroup = card.closest('.style-group');
    const type = typeGroup?.dataset?.type || '';
    const style = styleGroup?.dataset?.style || '';

    const inputs = {};
    (Array.from(inputsNodeList || [])).forEach(input => {
      const variable = input?.dataset?.var;
      if (!variable) return;
      const value = parseFloat(input.value);
      inputs[variable] = Number.isFinite(value) ? value : 0;
    });

    // Dopnij brakujące dostępne zmienne defaultami, żeby backend nie krzyczał na niepodstawione (jeśli ktoś użyje w formule)
    this.availableVariables.forEach(v => {
      if (!(v in inputs)) inputs[v] = this.getDefaultValue(v);
    });

    const url = `calc.php?type=${encodeURIComponent(type)}&style=${encodeURIComponent(style)}&inputs=${encodeURIComponent(JSON.stringify(inputs))}&expr=${encodeURIComponent(formula)}`;
    const response = await fetch(url);
    const data = await response.json();
    if (data && typeof data.wynik !== 'undefined') return data.wynik;
    throw new Error(data?.error || 'Nieznany błąd walidacji');
  },

  initModal() {
    const form = document.getElementById('addFormulaForm');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        await this.addNewFormula(new FormData(form));
      });
    }
  },

  openAddFormulaModal() {
    const modal = document.getElementById('addFormulaModal');
    modal.classList.add('show');
  },

  closeAddFormulaModal() {
    const modal = document.getElementById('addFormulaModal');
    modal.classList.remove('show');
    document.getElementById('addFormulaForm').reset();
  },

  async addNewFormula(formData) {
    try {
      const response = await fetch('add_wzor.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sklep_id: 0,
          typ: formData.get('typ'),
          styl: formData.get('styl'),
          nazwa: formData.get('nazwa'),
          wzor: formData.get('wzor')
        })
      });

      const data = await response.json();

      if (data.success) {
        this.showNotification('Wzór dodany!', 'success');
        this.closeAddFormulaModal();
        setTimeout(() => {
          location.reload();
        }, 1000);
      } else {
        this.showNotification('Błąd: ' + (data.error || 'Nieznany błąd'), 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      this.showNotification('Błąd połączenia', 'error');
    }
  },

  addFormulaToStyle(typ, styl) {
    const modal = document.getElementById('addFormulaModal');
    const form = document.getElementById('addFormulaForm');
    
    form.typ.value = typ;
    form.styl.value = styl;
    
    this.openAddFormulaModal();
  },

  showNotification(message, type = 'info') {
    let notification = document.getElementById('notification');
    if (!notification) {
      notification = document.createElement('div');
      notification.id = 'notification';
      notification.className = 'notification';
      document.body.appendChild(notification);
    }

    notification.textContent = message;
    notification.className = `notification ${type}`;
    notification.classList.add('show');

    setTimeout(() => {
      notification.classList.remove('show');
    }, 3000);
  }
};

document.addEventListener('DOMContentLoaded', () => {
  console.log('🔄 DOM załadowany, inicjalizacja modułu...');
  KonfiguratorWzorowModule.initBuilder();
});

window.KonfiguratorWzorowModule = KonfiguratorWzorowModule;