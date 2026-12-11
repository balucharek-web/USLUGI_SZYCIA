window.UserModule = {
  loadUsers() {
    fetch("uzytkownicy.php", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "action=list"
    })
    .then(res => res.json())
    .then(users => {
      const container = document.getElementById("content");

      const escJs = (s) => String(s)
        .replace(/\\/g, "\\\\")
        .replace(/'/g, "\\'")
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "\\r");

      container.innerHTML = `
        <h2>Lista sklepów</h2>
        <button id="addUserBtn">+ Dodaj sklep</button>
        <div class="users-table-wrapper">
          <table border="1" cellpadding="6" cellspacing="0">
            <thead>
              <tr><th>ID</th><th>Numer</th><th>Nazwa</th><th>Rola</th><th>Akcje</th></tr>
            </thead>
            <tbody>
              ${users.map(u => `
                <tr>
                  <td data-label="ID">${u.id}</td>
                  <td data-label="Numer">${u.numer}</td>
                  <td data-label="Nazwa">${u.nazwa}</td>
                  <td data-label="Rola">${u.role ?? ''}</td>
                  <td data-label="Akcje">
                    <button onclick="UserModule.editUserPopup(${u.id}, '${escJs(u.numer)}', '${escJs(u.nazwa)}', '${escJs(u.role ?? '')}')">Edytuj</button>
                    <button onclick="UserModule.deleteUser(${u.id})">Usuń</button>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <!-- MODAL -->
        <div id="userModal" class="modal">
          <div class="modal-content">
            <span class="close" onclick="UserModule.closeModal()">&times;</span>
            <form id="userForm">
              <input type="hidden" name="id" value="">
              <label>Numer:</label>
              <input type="text" name="numer" required>
              <label>Nazwa:</label>
              <input type="text" name="nazwa" required>
              <label>Hasło:</label>
              <input type="password" name="password">
              <label>Rola:</label>
              <select name="role">
                <option value="store">store</option>
                <option value="admin">admin</option>
              </select>
              <button type="submit" class="btn-submit">Zapisz</button>
            </form>
          </div>
        </div>
      `;

      document.getElementById("addUserBtn").addEventListener("click", () => this.addUserPopup());
      this.initForm();
    });
  },

  addUserPopup() {
    const modal = document.getElementById("userModal");
    modal.style.display = "block";
    const form = document.getElementById("userForm");
    form.reset();
    form.id.value = "";
  },

  editUserPopup(id, numer, nazwa, role) {
    const modal = document.getElementById("userModal");
    modal.style.display = "block";
    const form = document.getElementById("userForm");
    form.id.value = id;
    form.numer.value = numer;
    form.nazwa.value = nazwa;
    form.role.value = role;
    form.password.value = "";
  },

  closeModal() {
    document.getElementById("userModal").style.display = "none";
  },

  initForm() {
    const form = document.getElementById("userForm");
    form.onsubmit = e => {
      e.preventDefault();
      const data = new URLSearchParams(new FormData(form));
      const action = form.id.value ? "update" : "add";
      if (!form.id.value && !form.password.value) {
        alert("Hasło jest wymagane przy dodawaniu sklepu!");
        return;
      }
      if (!form.id.value && !form.numer.value) return;

      fetch("uzytkownicy.php", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `action=${action}&${data.toString()}`
      }).then(() => {
        this.closeModal();
        this.loadUsers();
      });
    };
  },

  deleteUser(id) {
    if (!confirm("Na pewno usunąć tego użytkownika?")) return;
    fetch("uzytkownicy.php", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `action=delete&id=${id}`
    }).then(() => this.loadUsers());
  },

  initSearchListener() {
    this.loadUsers();
  },
  initAddProductModal: () => {},
  initProductInputs: () => {},
  initDeleteButtons: () => {},
  initBuilder: function() { this.loadUsers(); }
};
