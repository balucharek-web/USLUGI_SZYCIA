if (!window.OpcjeCenyModule) {
  window.OpcjeCenyModule = (() => {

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

    function applyFiltersAndSort() {
      const searchInput = document.getElementById("searchInput");
      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");

      const q = (searchInput?.value ?? "").toLowerCase().trim();
      const missingAny = !!onlyMissingAny?.checked;
      const sort = sortSelect?.value ?? "";

      const rows = getRowsArray();
      rows.forEach(row => {
        const ref = (row.querySelector(".referencja")?.value ?? "").toLowerCase();
        const nazwa = (row.querySelector(".nazwa")?.value ?? "").toLowerCase();
        const cena = (row.querySelector(".cena")?.value ?? "").toLowerCase();

        const matchesSearch = !q || ref.includes(q) || nazwa.includes(q) || cena.includes(q);
        const matchesMissingAny = !missingAny || (
          isEmptyValue(row.querySelector(".referencja")) ||
          isEmptyValue(row.querySelector(".nazwa")) ||
          isEmptyValue(row.querySelector(".cena"))
        );

        const ok = matchesSearch && matchesMissingAny;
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
      if (!addBtn) return;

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
        formData.append("nazwa", document.getElementById("new_nazwa").value);
        formData.append("cena", document.getElementById("new_cena").value);

        fetch("opcjeceny.php", {
          method: "POST",
          body: formData
        })
        .then(res => res.json())
        .then(data => {
          if (data && data.success) {
            closeModal();
            OpcjeCenyModule.loadProductList();
          } else {
            alert("Błąd podczas dodawania.");
          }
        })
        .catch(err => {
          console.error(err);
          alert("Błąd sieci podczas dodawania.");
        });
      }

      modal?.querySelector(".save-btn")?.addEventListener("click", saveNewProduct);
      modal?.querySelector(".close-btn")?.addEventListener("click", closeModal);
      overlay?.addEventListener("click", closeModal);
    }

    function saveChange(input) {
      if (input.disabled) return;
      const id = input.dataset.id;
      const field = input.dataset.field;
      const value = input.value;

      fetch("update_opcjeceny.php", {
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
          console.error("update_opcjeceny: niepoprawny JSON:", raw);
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

        // PODŚWIETLENIE zmodyfikowanego wiersza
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
      const isAdmin = (document.getElementById('produkty')?.dataset?.isAdmin === '1');
      if (!isAdmin) {
        document.querySelectorAll('.produkt-row .nazwa').forEach(el => {
          el.disabled = true;
        });
      }
      document.querySelectorAll("[data-id][data-field]").forEach(input => {
        const field = input.dataset.field;
        if (field === 'nazwa' && !isAdmin) return;
        input.removeEventListener("blur", input._blurHandler);
        input._blurHandler = () => saveChange(input);
        input.addEventListener("blur", input._blurHandler);
      });
    }

    function initSearchListener() {
      const input = document.getElementById("searchInput");
      if (!input) return;

      ensureFilterControls();
      applyFiltersAndSort();

      input.removeEventListener("input", input._filtersHandler);
      input._filtersHandler = () => applyFiltersAndSort();
      input.addEventListener("input", input._filtersHandler);

      const onlyMissingAny = document.getElementById("onlyMissingAny");
      const sortSelect = document.getElementById("sortSelect");

      onlyMissingAny?.removeEventListener("change", onlyMissingAny._filtersHandler);
      onlyMissingAny._filtersHandler = () => applyFiltersAndSort();
      onlyMissingAny?.addEventListener("change", onlyMissingAny._filtersHandler);

      sortSelect?.removeEventListener("change", sortSelect._filtersHandler);
      sortSelect._filtersHandler = () => applyFiltersAndSort();
      sortSelect?.addEventListener("change", sortSelect._filtersHandler);
    }

    function deleteProduct(button) {
      const id = button.dataset.id;
      if (!id) return;
      if (!confirm("Na pewno usunąć?")) return;

      fetch("delete_opcjeceny.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "id=" + encodeURIComponent(id)
      })
      .then(() => {
        button.closest(".produkt-row")?.remove();
      })
      .catch(err => {
        console.error(err);
        alert("Błąd sieci przy usuwaniu.");
      });
    }

    function loadProductList() {
      fetch("opcjeceny.php")
        .then(res => res.text())
        .then(html => {
          // w panelu element, do którego wrzucany jest moduł, to zwykle #content
          const target = document.getElementById("content") || document.body;
          target.innerHTML = html;
          // po wstawieniu DOM trzeba zainicjować elementy
          OpcjeCenyModule.initAddProductModal();
          OpcjeCenyModule.initSearchListener();
          OpcjeCenyModule.initProductInputs();
        })
        .catch(err => console.error(err));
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
