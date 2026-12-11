if (!window.NiciModule) {
  window.NiciModule = (() => {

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

      const current = (colorSelect.value ?? "").trim();
      const map = new Map();

      getRowsArray().forEach(row => {
        const raw = String(row.querySelector(".kolor")?.value ?? "").trim();
        if (raw === "") return;
        const key = raw;
        const label = raw;
        if (!map.has(key)) map.set(key, label);
      });

      const entries = Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'pl'));
      colorSelect.innerHTML = '<option value="">Wszystkie kolory</option>' + entries
        .map(([key, label]) => `<option value="${String(key).replace(/"/g, '&quot;')}">${String(label)}</option>`)
        .join('');

      if (current && map.has(current)) colorSelect.value = current;
    }

    function ensureFilterControls() {
      const searchInput = document.getElementById("searchInput");
      if (!searchInput) return;

      if (document.getElementById("niciFilterBar")) return;

      const bar = document.createElement("div");
      bar.id = "niciFilterBar";
      bar.style.display = "flex";
      bar.style.flexWrap = "wrap";
      bar.style.gap = "12px";
      bar.style.alignItems = "center";
      bar.style.margin = "10px 0 14px";

      bar.style.marginBottom = "12px";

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
          <span style="font-weight:600;">Kolor:</span>
          <select id="colorFilter" style="padding:8px; border-radius:6px; border:1px solid #ccc; min-width: 140px;">
            <option value="">Wszystkie kolory</option>
          </select>
        </label>
        <label style="display:flex; gap:6px; align-items:center;">
          <input type="checkbox" id="onlyMissingAny" />
          <span>Pokaż tylko braki</span>
        </label>
      `;

      const parent = searchInput.parentElement;
      if (parent) parent.insertAdjacentElement("beforebegin", bar);
    }

    function isEmptyValue(el) {
      return String(el?.value ?? "").trim() === "";
    }

    function applyFiltersAndSort() {
      const searchInput = document.getElementById("searchInput");
      const q = (searchInput?.value ?? "").toLowerCase().trim();

      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");
      const colorSelect = document.getElementById("colorFilter");

      const missingAny = !!onlyMissingAny?.checked;
      const sort = sortSelect?.value ?? "";
      const colorKey = (colorSelect?.value ?? "").trim();

      const rows = getRowsArray();
      rows.forEach(row => {
        const ref = (row.querySelector(".referencja")?.value ?? "").toLowerCase();
        const ean = (row.querySelector(".ean")?.value ?? "").toLowerCase();
        const opis = (row.querySelector(".opis")?.value ?? "").toLowerCase();
        const cena = (row.querySelector(".cena")?.value ?? "").toLowerCase();
        const kolor = (row.querySelector(".kolor")?.value ?? "").toLowerCase();

        const matchesSearch = !q || ref.includes(q) || ean.includes(q) || opis.includes(q) || cena.includes(q) || kolor.includes(q);
        const matchesMissingAny = !missingAny || (
          isEmptyValue(row.querySelector(".referencja")) ||
          isEmptyValue(row.querySelector(".ean")) ||
          isEmptyValue(row.querySelector(".opis")) ||
          isEmptyValue(row.querySelector(".cena")) ||
          isEmptyValue(row.querySelector(".kolor"))
        );

        const rowColor = String(row.querySelector(".kolor")?.value ?? "").trim();
        const matchesColor = !colorKey || rowColor === colorKey;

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

      if (!addBtn || !modal || !overlay) return;

      addBtn.addEventListener("click", () => {
        modal.style.display = "block";
        overlay.style.display = "block";
      });

      function closeAllModals() {
        modal.style.display = "none";
        if (importModal) importModal.style.display = "none";
        overlay.style.display = "none";
      }

      function closeModal() {
        modal.style.display = "none";
        overlay.style.display = "none";
      }

      function saveNewProduct() {
        const formData = new FormData();
        formData.append("add_new", "1");
        formData.append("referencja", document.getElementById("new_referencja").value);
        formData.append("ean", document.getElementById("new_ean")?.value ?? "");
        formData.append("opis", document.getElementById("new_opis").value);
        formData.append("cena", document.getElementById("new_cena").value);
        formData.append("kolor", document.getElementById("new_kolor")?.value ?? "");

        fetch("nici.php", {
          method: "POST",
          body: formData
        })
        .then(async (res) => {
          const raw = await res.text();
          let data;
          try {
            data = JSON.parse(raw);
          } catch (e) {
            console.error("nici add_new: niepoprawny JSON:", raw);
            alert("Błąd dodawania (niepoprawna odpowiedź serwera)");
            return;
          }

          if (!res.ok || !data || !data.success) {
            alert((data && (data.message || data.error)) ? (data.message || data.error) : "Błąd podczas dodawania.");
            return;
          }

          closeModal();
          NiciModule.loadProductList();
        })
        .catch(err => {
          console.error("nici add_new error:", err);
          alert("Błąd podczas dodawania produktu.");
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
          const res = await fetch("import_nici_csv.php", {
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
            alert(data.error || data.message || "Błąd importu");
            return;
          }

          alert(`Import zakończony. Dodane: ${data.inserted}, Zaktualizowane: ${data.updated}, Pominięte: ${data.skipped}`);
          input.value = "";
          modal.style.display = "none";
          overlay.style.display = "none";
          NiciModule.loadProductList();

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

      fetch("update_nici.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `id=${encodeURIComponent(id)}&field=${encodeURIComponent(field)}&value=${encodeURIComponent(value)}`
      })
      .then(async (res) => {
        const raw = await res.text();
        let data;
        try {
          data = JSON.parse(raw);
        } catch (e) {
          console.error("update_nici: niepoprawny JSON:", raw);
          alert("Błąd podczas zapisywania: niepoprawna odpowiedź serwera");
          return;
        }

        if (!res.ok || !data || !data.success) {
          alert("Błąd podczas zapisywania: " + ((data && data.error) ? data.error : "Nieznany błąd"));
          return;
        }

        const notif = document.createElement("div");
        notif.textContent = "Zapisano";
        Object.assign(notif.style, {
          position: "fixed", top: "20px", right: "20px", background: "#4caf50",
          color: "#fff", padding: "10px", borderRadius: "10px", boxShadow: "0 0 8px rgba(0,0,0,0.2)"
        });
        document.body.appendChild(notif);
        setTimeout(() => notif.remove(), 1500);

        input.closest(".produkt-row")?.classList.add("highlighted");
        setTimeout(() => {
          input.closest(".produkt-row")?.classList.remove("highlighted");
        }, 1500);
      })
      .catch(err => {
        console.error(err);
        alert("Błąd zapisu (sieć).");
      });
    }

    function initProductInputs() {
      document.querySelectorAll("[data-id][data-field]").forEach(input => {
        input.removeEventListener("blur", input._blurHandler);
        input._blurHandler = () => saveChange(input);
        input.addEventListener("blur", input._blurHandler);
      });
    }

    function deleteProduct(button) {
      const id = button?.dataset?.id;
      if (!id) return;
      if (!confirm("Na pewno usunąć?")) return;

      fetch("delete_nici.php", {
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
          console.error("delete_nici: niepoprawny JSON:", raw);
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
        console.error("delete_nici error:", err);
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

    function initSearchListener() {
      const input = document.getElementById("searchInput");
      if (!input) return;

      NiciModule.initAddProductModal();
      NiciModule.initCsvImport();
      NiciModule.initProductInputs();
      NiciModule.initDeleteButtons();

      ensureFilterControls();
      refreshColorOptions();

      applyFiltersAndSort();

      input.removeEventListener("input", input._filtersHandler);
      input._filtersHandler = () => applyFiltersAndSort();
      input.addEventListener("input", input._filtersHandler);

      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");
      const colorSelect = document.getElementById("colorFilter");

      onlyMissingAny?.removeEventListener("change", onlyMissingAny._filtersHandler);
      onlyMissingAny._filtersHandler = () => applyFiltersAndSort();
      onlyMissingAny?.addEventListener("change", onlyMissingAny._filtersHandler);

      sortSelect?.removeEventListener("change", sortSelect._filtersHandler);
      sortSelect._filtersHandler = () => applyFiltersAndSort();
      sortSelect?.addEventListener("change", sortSelect._filtersHandler);

      colorSelect?.removeEventListener("change", colorSelect._filtersHandler);
      colorSelect._filtersHandler = () => applyFiltersAndSort();
      colorSelect?.addEventListener("change", colorSelect._filtersHandler);
    }

    function loadProductList() {
      fetch("nici.php")
        .then(res => res.text())
        .then(html => {
          document.getElementById("content").innerHTML = html;
          NiciModule.initSearchListener();
        });
    }

    return {
      initSearchListener,
      initAddProductModal,
      initProductInputs,
      initDeleteButtons,
      initCsvImport,
      loadProductList
    };
  })();
}
