if (!window.TasmyKolkaModule) {
  window.TasmyKolkaModule = (() => {
    function ensureFilterControls() {
      const searchInput = document.getElementById("searchInput");
      const addBtn = document.getElementById("addProductBtn");
      if (!searchInput || !addBtn) return null;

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
      return document.getElementById("produkty") || null;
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
          isEmptyValue(row.querySelector(".cena")) ||
          isEmptyValue(row.querySelector(".rozmiar"))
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
      const overlay = document.getElementById("overlay");

      addBtn?.addEventListener("click", () => {
        modal.style.display = "block";
        overlay.style.display = "block";
      });

      function closeModal() {
        modal.style.display = "none";
        overlay.style.display = "none";
      }

      function saveNewProduct() {
        const formData = new FormData();
        formData.append("add_new", "1");
        formData.append("referencja", document.getElementById("new_referencja").value);
        formData.append("ean", document.getElementById("new_ean").value);
        formData.append("opis", document.getElementById("new_opis").value);
        formData.append("cena", document.getElementById("new_cena").value);
        formData.append("rozmiar", document.getElementById("new_rozmiar").value);

        fetch("tasmykolek.php", {
          method: "POST",
          body: formData
        })
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            closeModal();
            TasmyKolkaModule.loadProductList();
          } else {
            alert("Błąd podczas dodawania.");
          }
        })
        .catch(error => {
          console.error("Błąd:", error);
          alert("Błąd podczas dodawania produktu.");
        });
      }

      modal.querySelector(".save-btn")?.addEventListener("click", saveNewProduct);
      modal.querySelector(".close-btn")?.addEventListener("click", closeModal);
      overlay?.addEventListener("click", closeModal);
    }

    function saveChange(input) {
      const id = input.dataset.id;
      const field = input.dataset.field;
      const value = input.value;

      fetch("update_tasma_kolka.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `id=${id}&field=${field}&value=${encodeURIComponent(value)}`
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          const notif = document.createElement("div");
          notif.textContent = "Zapisano";
          Object.assign(notif.style, {
            position: "fixed", top: "20px", right: "20px", background: "#4caf50",
            color: "#fff", padding: "10px", borderRadius: "10px", boxShadow: "0 0 8px rgba(0,0,0,0.2)"
          });
          document.body.appendChild(notif);
          setTimeout(() => notif.remove(), 1500);
        } else {
          alert("Błąd podczas zapisywania: " + (data.error || "Nieznany błąd"));
        }
      })
      .catch(error => {
        console.error("Błąd:", error);
        alert("Błąd podczas zapisywania.");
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
      const id = button.dataset.id;
      if (!confirm("Na pewno usunąć?")) return;

      fetch("delete_tasma_kolka.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "id=" + encodeURIComponent(id)
      })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          button.closest(".produkt-row")?.remove();
        } else {
          alert("Błąd podczas usuwania: " + (data.error || "Nieznany błąd"));
        }
      })
      .catch(error => {
        console.error("Błąd:", error);
        alert("Błąd podczas usuwania produktu.");
      });
    }

    function loadProductList() {
      fetch("tasmykolek.php")
        .then(res => res.text())
        .then(html => {
          document.getElementById("content").innerHTML = html;
          TasmyKolkaModule.initAddProductModal();
          TasmyKolkaModule.initSearchListener();
          TasmyKolkaModule.initProductInputs();
        })
        .catch(error => {
          console.error("Błąd:", error);
          alert("Błąd podczas ładowania listy produktów.");
        });
    }

    return {
      initAddProductModal,
      initProductInputs,
      initSearchListener,
      saveChange,
      deleteProduct,
      loadProductList
    };
  })();
}
