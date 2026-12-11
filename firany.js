if (!window.FiranyModule) {
  window.FiranyModule = (() => {
    function ensureFilterControls() {
      const searchInput = document.getElementById("searchInput");
      const addBtn = document.getElementById("addProductBtn");
      const openImportBtn = document.getElementById("openImportCsvModalBtn");
      if (!searchInput || !addBtn || !openImportBtn) return null;

      if (document.getElementById("filtersBar")) return document.getElementById("filtersBar");

      const bar = document.createElement("div");
      bar.id = "filtersBar";
      bar.style.marginTop = "10px";
      bar.style.marginBottom = "12px";
      bar.style.display = "flex";
      bar.style.flexWrap = "wrap";
      bar.style.gap = "10px";
      bar.style.alignItems = "center";

      bar.innerHTML = `
        <label style="display:flex; gap:6px; align-items:center;">
          <span style="font-weight:600;">Sortuj:</span>
          <select id="sortSelect" style="padding:8px; border-radius:6px; border:1px solid #ccc;">
            <option value="">Brak</option>
            <option value="price_asc">Cena rosnąco</option>
            <option value="price_desc">Cena malejąco</option>
          </select>
        </label>
        <label style="display:flex; gap:6px; align-items:center;">
          <span style="font-weight:600;">Pokaż tylko rozmiar:</span>
          <select id="sizeFilter" style="padding:8px; border-radius:6px; border:1px solid #ccc; min-width:140px;">
            <option value="">Wszystkie</option>
          </select>
        </label>
        <label style="display:flex; gap:6px; align-items:center;">
          <input type="checkbox" id="onlyMissingAny" />
          <span>Pokaż tylko braki</span>
        </label>
      `;

      const topRow = searchInput.parentElement;
      if (topRow) topRow.insertAdjacentElement("beforebegin", bar);
      return bar;
    }

    function isEmptyValue(el) {
      return String(el?.value ?? "").trim() === "";
    }

    function parsePriceValue(raw) {
      const s = String(raw ?? "").trim().replace(/\s+/g, "").replace(/,/g, ".");
      const n = parseFloat(s);
      return Number.isFinite(n) ? n : null;
    }

    function getRowsContainer() {
      return document.getElementById("firanyList") || document.getElementById("produkty") || null;
    }

    function getRowsArray() {
      return Array.from(document.querySelectorAll(".produkt-row"));
    }

    function refreshSizeOptions() {
      const sizeSelect = document.getElementById("sizeFilter");
      if (!sizeSelect) return;

      const current = sizeSelect.value;
      const sizes = new Set();
      getRowsArray().forEach(row => {
        const v = row.querySelector(".rozmiar")?.value ?? "";
        const s = String(v).trim();
        if (s !== "") sizes.add(s);
      });

      const sorted = Array.from(sizes).sort((a, b) => a.localeCompare(b, 'pl'));
      sizeSelect.innerHTML = '<option value="">Wszystkie</option>' + sorted.map(s => `<option value="${s.replace(/"/g, '&quot;')}">${s}</option>`).join('');
      if (sorted.includes(current)) sizeSelect.value = current;
    }

    function applyFiltersAndSort() {
      const searchInput = document.getElementById("searchInput");
      const sizeSelect = document.getElementById("sizeFilter");
      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");

      const q = (searchInput?.value ?? "").toLowerCase().trim();
      const size = (sizeSelect?.value ?? "").trim();
      const missingAny = !!onlyMissingAny?.checked;
      const sort = sortSelect?.value ?? "";

      const rows = getRowsArray();
      rows.forEach(row => {
        const ref = (row.querySelector(".referencja")?.value ?? "").toLowerCase();
        const opis = (row.querySelector(".opis")?.value ?? "").toLowerCase();
        const ean = (row.querySelector(".ean")?.value ?? "").toLowerCase();
        const rowSize = String(row.querySelector(".rozmiar")?.value ?? "").trim();

        const matchesSearch = !q || ref.includes(q) || opis.includes(q) || ean.includes(q);
        const matchesSize = !size || rowSize === size;
        const matchesMissingAny = !missingAny || (
          isEmptyValue(row.querySelector(".referencja")) ||
          isEmptyValue(row.querySelector(".ean")) ||
          isEmptyValue(row.querySelector(".opis")) ||
          isEmptyValue(row.querySelector(".rozmiar")) ||
          isEmptyValue(row.querySelector(".cena"))
        );

        const ok = matchesSearch && matchesSize && matchesMissingAny;
        row.style.display = ok ? "flex" : "none";
        row.classList.toggle("highlighted", !!q && ok);
      });

      const container = getRowsContainer();
      if (!container) return;

      if (sort === "price_asc" || sort === "price_desc") {
        const visibleRows = rows.filter(r => r.style.display !== "none");
        visibleRows.sort((a, b) => {
          const aPrice = parsePriceValue(a.querySelector(".cena")?.value);
          const bPrice = parsePriceValue(b.querySelector(".cena")?.value);

          const aVal = aPrice === null ? Number.POSITIVE_INFINITY : aPrice;
          const bVal = bPrice === null ? Number.POSITIVE_INFINITY : bPrice;
          return sort === "price_asc" ? (aVal - bVal) : (bVal - aVal);
        });
        visibleRows.forEach(r => container.appendChild(r));
      }
    }

    function initAddProductModal() {
      const addBtn = document.getElementById("addProductBtn");
      const modal = document.getElementById("addProductModal");
      const importModal = document.getElementById("importCsvModal");
      const overlay = document.getElementById("overlay");

      if (!addBtn || !modal || !overlay) {
        console.log("Nie znaleziono modala lub przycisku.");
        return;
      }

      addBtn.addEventListener("click", function () {
        modal.style.display = "block";
        overlay.style.display = "block";
      });

      function closeModal() {
        modal.style.display = "none";
        overlay.style.display = "none";
      }

      function closeAllModals() {
        modal.style.display = "none";
        if (importModal) importModal.style.display = "none";
        overlay.style.display = "none";
      }

      function saveNewProduct() {
        const referencja = document.getElementById("new_referencja").value;
        const ean = document.getElementById("new_ean").value;
        const opis = document.getElementById("new_opis").value;
        const rozmiar = document.getElementById("new_rozmiar").value;
        const cena = document.getElementById("new_cena").value;

        const formData = new FormData();
        formData.append("add_new", "1");
        formData.append("referencja", referencja);
        formData.append("ean", ean);
        formData.append("opis", opis);
        formData.append("rozmiar", rozmiar);
        formData.append("cena", cena);

        fetch("firany.php", {
          method: "POST",
          body: formData
        })
          .then(res => res.json())
          .then(data => {
            if (data.success) {
              closeModal();

              const notif = document.createElement("div");
              notif.textContent = "Firana dodana";
              notif.style.position = "fixed";
              notif.style.top = "20px";
              notif.style.right = "20px";
              notif.style.background = "#4caf50";
              notif.style.color = "white";
              notif.style.padding = "10px 15px";
              notif.style.borderRadius = "10px";
              notif.style.boxShadow = "0 0 8px rgba(0,0,0,0.2)";
              document.body.appendChild(notif);
              setTimeout(() => notif.remove(), 1500);

              // ➕ Dodaj ręcznie nową firanę na górę
              const newRow = document.createElement("div");
              newRow.className = "produkt-row";
              newRow.style.cssText = "display: flex; gap: 8px; padding: 10px; background: #f8f8f8; border-radius: 10px; border: 1px solid #ccc;";

              newRow.innerHTML = `
                <input type="text" class="referencja" value="${referencja}" data-id="${data.id}" data-field="referencja" />
                <input type="text" class="ean" value="${ean}" data-id="${data.id}" data-field="ean" />
                <input type="text" class="opis" value="${opis}" data-id="${data.id}" data-field="opis" />
                <input type="text" class="rozmiar" value="${rozmiar}" data-id="${data.id}" data-field="rozmiar" />
                <input type="text" class="cena" value="${cena}" data-id="${data.id}" data-field="cena" />
                <button data-id="${data.id}" onclick="FiranyModule.deleteProduct(this)">🗑️</button>
              `;

              const list = document.getElementById("firanyList");
              list.prepend(newRow);

              FiranyModule.initProductInputs();
            } else {
              alert("Błąd przy dodawaniu");
            }
          })
          .catch(error => {
            console.error("Błąd:", error);
            alert("Nie udało się dodać firany");
          });
      }

      modal.querySelector(".save-btn")?.addEventListener("click", saveNewProduct);
      modal.querySelector(".close-btn")?.addEventListener("click", closeModal);
      overlay.addEventListener("click", closeAllModals);
    }

    function initCsvImport() {
      const input = document.getElementById("importCsvInput");
      const btn = document.getElementById("importCsvBtn");
      const openBtn = document.getElementById("openImportCsvModalBtn");
      const closeBtn = document.getElementById("closeImportCsvModalBtn");
      const modal = document.getElementById("importCsvModal");
      const overlay = document.getElementById("overlay");

      if (!input || !btn || !openBtn || !closeBtn || !modal || !overlay) return;

      openBtn.removeEventListener("click", openBtn._clickHandler);
      openBtn._clickHandler = () => {
        modal.style.display = "block";
        overlay.style.display = "block";
      };
      openBtn.addEventListener("click", openBtn._clickHandler);

      closeBtn.removeEventListener("click", closeBtn._clickHandler);
      closeBtn._clickHandler = () => {
        modal.style.display = "none";
        overlay.style.display = "none";
        input.value = "";
      };
      closeBtn.addEventListener("click", closeBtn._clickHandler);

      btn.removeEventListener("click", btn._clickHandler);
      btn._clickHandler = async () => {
        const file = input.files && input.files[0];
        if (!file) {
          alert("Wybierz plik CSV");
          return;
        }

        const formData = new FormData();
        formData.append("file", file);

        try {
          const res = await fetch("import_firany_csv.php", {
            method: "POST",
            body: formData
          });

          const raw = await res.text();
          let data;
          try {
            data = JSON.parse(raw);
          } catch (e) {
            console.error("Import CSV: niepoprawny JSON:", raw);
            alert("Błąd importu (niepoprawna odpowiedź serwera)");
            return;
          }

          if (!res.ok || !data.success) {
            alert(data.error || "Błąd importu");
            return;
          }

          alert(`Import zakończony. Dodane: ${data.inserted}, Zaktualizowane: ${data.updated}, Pominięte: ${data.skipped}`);
          input.value = "";
          modal.style.display = "none";
          overlay.style.display = "none";
          FiranyModule.loadProductList();
        } catch (err) {
          console.error("Import CSV error:", err);
          alert("Błąd połączenia przy imporcie");
        }
      };
      btn.addEventListener("click", btn._clickHandler);
    }

    function saveChange(input) {
      const id = input.dataset.id;
      const field = input.dataset.field;
      const value = input.value;

      fetch("update_firana.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `id=${id}&field=${field}&value=${encodeURIComponent(value)}`
      })
        .then(res => res.text())
        .then(() => {
          const notif = document.createElement("div");
          notif.textContent = "Zapisano";
          notif.style.position = "fixed";
          notif.style.top = "20px";
          notif.style.right = "20px";
          notif.style.background = "#4caf50";
          notif.style.color = "white";
          notif.style.padding = "10px 15px";
          notif.style.borderRadius = "10px";
          notif.style.boxShadow = "0 0 8px rgba(0,0,0,0.2)";
          document.body.appendChild(notif);
          setTimeout(() => notif.remove(), 1500);
        });
    }

    function initProductInputs() {
      document.querySelectorAll("[data-id][data-field]").forEach(input => {
        input.removeEventListener("blur", input._blurHandler);
        input._blurHandler = () => saveChange(input);
        input.addEventListener("blur", input._blurHandler);
      });
    }

    function initSearchListener() {
      const input = document.getElementById("searchInput");
      if (!input) return;

      FiranyModule.initAddProductModal();
      FiranyModule.initCsvImport();
      FiranyModule.initProductInputs();
      FiranyModule.initDeleteButtons();

      ensureFilterControls();
      refreshSizeOptions();
      applyFiltersAndSort();

      input.removeEventListener("input", input._filtersHandler);
      input._filtersHandler = () => applyFiltersAndSort();
      input.addEventListener("input", input._filtersHandler);

      const sizeSelect = document.getElementById("sizeFilter");
      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");

      sizeSelect?.removeEventListener("change", sizeSelect._filtersHandler);
      sizeSelect._filtersHandler = () => applyFiltersAndSort();
      sizeSelect?.addEventListener("change", sizeSelect._filtersHandler);

      onlyMissingAny?.removeEventListener("change", onlyMissingAny._filtersHandler);
      onlyMissingAny._filtersHandler = () => applyFiltersAndSort();
      onlyMissingAny?.addEventListener("change", onlyMissingAny._filtersHandler);

      sortSelect?.removeEventListener("change", sortSelect._filtersHandler);
      sortSelect._filtersHandler = () => applyFiltersAndSort();
      sortSelect?.addEventListener("change", sortSelect._filtersHandler);
    }

    function deleteProduct(button) {
      const id = button?.dataset?.id;
      if (!id) return;
      if (!confirm("Czy na pewno chcesz usunąć tę firanę?")) return;

      fetch("delete_firana.php", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: "id=" + encodeURIComponent(id)
      })
        .then(async (response) => {
          const raw = await response.text();
          let data;
          try {
            data = JSON.parse(raw);
          } catch (e) {
            console.error("delete_firana: niepoprawny JSON:", raw);
            alert("Błąd usuwania (niepoprawna odpowiedź serwera)");
            return;
          }

          if (!response.ok || !data.success) {
            alert(data.error || "Nie udało się usunąć firany");
            return;
          }

          button.closest(".produkt-row")?.remove();
        })
        .catch(err => {
          console.error("delete_firana error:", err);
          alert("Błąd połączenia przy usuwaniu");
        });
    }

    function initDeleteButtons() {
      document.querySelectorAll(".delete-btn[data-id]").forEach(btn => {
        btn.removeEventListener("click", btn._clickHandler);
        btn._clickHandler = () => deleteProduct(btn);
        btn.addEventListener("click", btn._clickHandler);
      });
    }

    function loadProductList() {
      fetch("firany.php")
        .then(res => res.text())
        .then(html => {
          document.getElementById("content").innerHTML = html;

          FiranyModule.initSearchListener();
        });
    }

    return {
      initAddProductModal,
      initProductInputs,
      initSearchListener,
      initCsvImport,
      initDeleteButtons,
      saveChange,
      deleteProduct,
      loadProductList
    };
  })();
}
