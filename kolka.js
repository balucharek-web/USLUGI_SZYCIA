if (!window.KolkaModule) {
  window.KolkaModule = (() => {

    function normalizeText(raw) {
      return String(raw ?? "")
        .trim()
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
    }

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
          <span style="font-weight:600;">Pokaż tylko kolor:</span>
          <select id="colorFilter" style="padding:8px; border-radius:6px; border:1px solid #ccc; min-width:160px;">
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
      return document.getElementById("produkty") || null;
    }

    function getRowsArray() {
      return Array.from(document.querySelectorAll(".produkt-row"));
    }

    function refreshColorOptions() {
      const colorSelect = document.getElementById("colorFilter");
      if (!colorSelect) return;

      const current = colorSelect.value;
      const map = new Map();
      getRowsArray().forEach(row => {
        const v = row.querySelector(".kolor")?.value ?? "";
        const label = String(v).trim();
        if (label === "") return;
        const key = normalizeText(label);
        if (!map.has(key)) map.set(key, label);
      });

      const entries = Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'pl'));
      colorSelect.innerHTML = '<option value="">Wszystkie</option>' + entries
        .map(([key, label]) => `<option value="${key.replace(/"/g, '&quot;')}">${label}</option>`)
        .join('');

      if (current && map.has(current)) colorSelect.value = current;
    }

    function applyFiltersAndSort() {
      const searchInput = document.getElementById("searchInput");
      const colorSelect = document.getElementById("colorFilter");
      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");

      const q = (searchInput?.value ?? "").toLowerCase().trim();
      const colorKey = (colorSelect?.value ?? "").trim();
      const missingAny = !!onlyMissingAny?.checked;
      const sort = sortSelect?.value ?? "";

      const rows = getRowsArray();
      rows.forEach(row => {
        const ref = (row.querySelector(".referencja")?.value ?? "").toLowerCase();
        const opis = (row.querySelector(".opis")?.value ?? "").toLowerCase();
        const ean = (row.querySelector(".ean")?.value ?? "").toLowerCase();
        const kolorRaw = String(row.querySelector(".kolor")?.value ?? "").trim();
        const kolorKey = normalizeText(kolorRaw);

        const matchesSearch = !q || ref.includes(q) || opis.includes(q) || ean.includes(q) || kolorRaw.toLowerCase().includes(q);
        const matchesColor = !colorKey || (kolorRaw !== '' && kolorKey === colorKey);
        const matchesMissingAny = !missingAny || (
          isEmptyValue(row.querySelector(".referencja")) ||
          isEmptyValue(row.querySelector(".ean")) ||
          isEmptyValue(row.querySelector(".opis")) ||
          isEmptyValue(row.querySelector(".cena")) ||
          isEmptyValue(row.querySelector(".ilosc")) ||
          isEmptyValue(row.querySelector(".kolor"))
        );

        const ok = matchesSearch && matchesColor && matchesMissingAny;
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

      addBtn?.addEventListener("click", () => {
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
        const formData = new FormData();
        formData.append("add_new", "1");
        formData.append("referencja", document.getElementById("new_referencja").value);
        formData.append("ean", document.getElementById("new_ean").value);
        formData.append("opis", document.getElementById("new_opis").value);
        formData.append("cena", document.getElementById("new_cena").value);
        formData.append("ilosc", document.getElementById("new_ilosc").value);
        formData.append("kolor", document.getElementById("new_kolor").value);

        fetch("kolkadozaslon.php", {
          method: "POST",
          body: formData
        })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            closeModal();
            KolkaModule.loadProductList();
          } else {
            alert("Błąd podczas dodawania.");
          }
        });
      }

      modal.querySelector(".save-btn")?.addEventListener("click", saveNewProduct);
      modal.querySelector(".close-btn")?.addEventListener("click", closeModal);
      overlay?.addEventListener("click", closeAllModals);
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
          const res = await fetch("import_kolka_csv.php", {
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
            alert(data.message || "Błąd importu");
            return;
          }

          alert(`Import zakończony. Dodane: ${data.inserted}, Zaktualizowane: ${data.updated}, Pominięte: ${data.skipped}`);
          input.value = "";
          modal.style.display = "none";
          overlay.style.display = "none";
          KolkaModule.loadProductList();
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

      fetch("update_kolka.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `id=${id}&field=${field}&value=${encodeURIComponent(value)}`
      })
      .then(res => res.text())
      .then(() => {
        const notif = document.createElement("div");
        notif.textContent = "Zapisano";
        Object.assign(notif.style, {
          position: "fixed", top: "20px", right: "20px", background: "#4caf50",
          color: "#fff", padding: "10px", borderRadius: "10px", boxShadow: "0 0 8px rgba(0,0,0,0.2)"
        });
        document.body.appendChild(notif);
        setTimeout(() => notif.remove(), 1500);

        // PODŚWIETLENIE zmodyfikowanego wiersza
        input.closest(".produkt-row")?.classList.add("highlighted");
        setTimeout(() => {
          input.closest(".produkt-row")?.classList.remove("highlighted");
        }, 1500);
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

      KolkaModule.initAddProductModal();
      KolkaModule.initCsvImport();
      KolkaModule.initProductInputs();
      KolkaModule.initDeleteButtons();

      ensureFilterControls();
      refreshColorOptions();
      applyFiltersAndSort();

      input.removeEventListener("input", input._filtersHandler);
      input._filtersHandler = () => applyFiltersAndSort();
      input.addEventListener("input", input._filtersHandler);

      const colorSelect = document.getElementById("colorFilter");
      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");

      colorSelect?.removeEventListener("change", colorSelect._filtersHandler);
      colorSelect._filtersHandler = () => applyFiltersAndSort();
      colorSelect?.addEventListener("change", colorSelect._filtersHandler);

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
      if (!confirm("Na pewno usunąć?")) return;

      fetch("delete_kolka.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "id=" + encodeURIComponent(id)
      })
      .then(async (response) => {
        const raw = await response.text();
        let data;
        try {
          data = JSON.parse(raw);
        } catch (e) {
          console.error("delete_kolka: niepoprawny JSON:", raw);
          alert("Błąd usuwania (niepoprawna odpowiedź serwera)");
          return;
        }

        if (!response.ok || !data.success) {
          alert(data.error || "Nie udało się usunąć");
          return;
        }

        button.closest(".produkt-row")?.remove();
      })
      .catch(err => {
        console.error("delete_kolka error:", err);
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
      fetch("kolkadozaslon.php")
        .then(res => res.text())
        .then(html => {
          document.getElementById("content").innerHTML = html;
          KolkaModule.initSearchListener();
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
