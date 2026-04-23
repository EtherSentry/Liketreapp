import { createAdapter } from "./storage.js";

// ========== Utilidades ==========
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const clone = (x) => JSON.parse(JSON.stringify(x));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const BOARD_COLORS = [
  "linear-gradient(135deg, #0079bf, #00a3bf)",
  "linear-gradient(135deg, #d29034, #e6b800)",
  "linear-gradient(135deg, #519839, #8ccc3a)",
  "linear-gradient(135deg, #b04632, #eb5a46)",
  "linear-gradient(135deg, #89609e, #c377e0)",
  "linear-gradient(135deg, #cd5a91, #ff78cb)",
  "linear-gradient(135deg, #4bbf6b, #00c2e0)",
  "linear-gradient(135deg, #00aecc, #0079bf)"
];

const LABEL_COLORS = [
  { key: "green",  color: "#61bd4f" },
  { key: "yellow", color: "#f2d600" },
  { key: "orange", color: "#ff9f1a" },
  { key: "red",    color: "#eb5a46" },
  { key: "purple", color: "#c377e0" },
  { key: "blue",   color: "#0079bf" },
  { key: "sky",    color: "#00c2e0" },
  { key: "pink",   color: "#ff78cb" }
];

const DEFAULT_LIST_TITLES = ["Por hacer", "En progreso", "Hecho"];

function nowIso() { return new Date().toISOString(); }
function todayStr() { return new Date().toISOString().slice(0, 10); }

function dueState(card) {
  if (!card.due) return null;
  const today = todayStr();
  if (card.done) return "done";
  if (card.due < today) return "overdue";
  const diff = (new Date(card.due) - new Date(today)) / 86400000;
  if (diff <= 2) return "soon";
  return "";
}

// ========== Estado ==========
let adapter;
let state;        // { boards: [...], version }
let currentBoardId = null;
let editingCard = null;   // { boardId, listId, cardId }

// ========== Boot ==========
async function boot() {
  adapter = createAdapter();
  state = await adapter.init();
  if (!state || !Array.isArray(state.boards)) state = { boards: [], version: 1 };

  adapter.subscribe((newState) => {
    state = newState;
    if (!state || !Array.isArray(state.boards)) state = { boards: [], version: 1 };
    render();
  });

  bindTopbar();
  updateSyncBadge();
  render();
}

function updateSyncBadge() {
  const badge = $("#sync-status");
  const authBtn = $("#btn-auth");
  const userInfo = $("#user-info");
  if (adapter.mode === "cloud") {
    const user = adapter.getUser();
    if (user) {
      badge.textContent = "Nube";
      badge.className = "sync-status cloud";
      authBtn.hidden = true;
      userInfo.hidden = false;
      $("#user-name").textContent = user.displayName || user.email || "Usuario";
      $("#user-avatar").src = user.photoURL || "";
      $("#user-avatar").style.display = user.photoURL ? "block" : "none";
    } else {
      badge.textContent = "Nube (sin sesión)";
      badge.className = "sync-status";
      authBtn.hidden = false;
      userInfo.hidden = true;
    }
  } else {
    badge.textContent = "Local";
    badge.className = "sync-status";
    authBtn.hidden = true;
    userInfo.hidden = true;
  }
}

// ========== Guardado ==========
async function save() {
  try {
    await adapter.saveState(clone(state));
  } catch (e) {
    console.error("Error guardando:", e);
    alert("No se pudo guardar: " + (e.message || e));
  }
}

// ========== Topbar ==========
function bindTopbar() {
  $("#btn-home").addEventListener("click", () => { currentBoardId = null; render(); });
  $("#btn-export").addEventListener("click", onExport);
  $("#btn-import").addEventListener("click", () => $("#file-import").click());
  $("#file-import").addEventListener("change", onImportFile);
  $("#btn-auth").addEventListener("click", async () => {
    try { await adapter.signIn(); updateSyncBadge(); }
    catch (e) { alert("Error al iniciar sesión: " + (e.message || e)); }
  });
  $("#btn-logout").addEventListener("click", async () => {
    try { await adapter.signOut(); updateSyncBadge(); render(); }
    catch (e) { alert("Error al cerrar sesión: " + (e.message || e)); }
  });

  // Modal close
  $("#modal").addEventListener("click", (e) => {
    if (e.target.dataset.close === "true") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });
}

function onExport() {
  const data = JSON.stringify(state, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `liketre-tableros-${todayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function onImportFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.boards)) throw new Error("Archivo inválido");
      if (!confirm(`¿Importar ${data.boards.length} tablero(s)? Se añadirán a los existentes.`)) return;
      // Fusionar, regenerando ids para evitar colisiones
      for (const b of data.boards) {
        const board = clone(b);
        board.id = uid();
        if (Array.isArray(board.lists)) {
          for (const l of board.lists) {
            l.id = uid();
            if (Array.isArray(l.cards)) for (const c of l.cards) c.id = uid();
          }
        }
        state.boards.push(board);
      }
      await save();
      render();
    } catch (err) {
      alert("No se pudo importar: " + (err.message || err));
    } finally {
      e.target.value = "";
    }
  };
  reader.readAsText(file);
}

// ========== Render principal ==========
function render() {
  updateSyncBadge();
  const app = $("#app");
  const crumb = $("#breadcrumb");
  crumb.innerHTML = "";

  // Si estamos en modo nube y sin usuario, mostramos login
  if (adapter.mode === "cloud" && !adapter.getUser()) {
    app.innerHTML = "";
    app.appendChild(renderLoginView());
    return;
  }

  if (!currentBoardId) {
    app.innerHTML = "";
    app.appendChild(renderBoardsView());
  } else {
    const board = state.boards.find(b => b.id === currentBoardId);
    if (!board) { currentBoardId = null; return render(); }
    crumb.innerHTML = `<span class="crumb" data-home="true">Tableros</span><span class="sep">/</span><span class="crumb current">${escapeHtml(board.title)}</span>`;
    crumb.querySelector("[data-home]").addEventListener("click", () => { currentBoardId = null; render(); });
    app.innerHTML = "";
    app.appendChild(renderBoardView(board));
  }
}

// ========== Login view ==========
function renderLoginView() {
  const div = document.createElement("div");
  div.className = "login-view";
  div.innerHTML = `
    <div class="login-card">
      <h1>📋 Liketre</h1>
      <p>Inicia sesión con tu cuenta de Google para sincronizar tus tableros en la nube y colaborar en tiempo real.</p>
      <button class="btn btn-google" id="login-google">
        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" />
        Continuar con Google
      </button>
    </div>
  `;
  div.querySelector("#login-google").addEventListener("click", async () => {
    try { await adapter.signIn(); }
    catch (e) { alert("Error al iniciar sesión: " + (e.message || e)); }
  });
  return div;
}

// ========== Vista: lista de tableros ==========
function renderBoardsView() {
  const wrap = document.createElement("div");
  wrap.className = "boards-view";
  wrap.innerHTML = `
    <h1>Tus tableros</h1>
    <div class="boards-grid" id="boards-grid"></div>
  `;
  const grid = wrap.querySelector("#boards-grid");

  state.boards.forEach((b, i) => {
    const bg = b.color || BOARD_COLORS[i % BOARD_COLORS.length];
    const card = document.createElement("div");
    card.className = "board-card";
    card.style.setProperty("--board-color", bg);
    const counts = (b.lists || []).reduce((acc, l) => acc + (l.cards?.length || 0), 0);
    card.innerHTML = `
      <button class="delete-board" title="Eliminar tablero">✕</button>
      <h3>${escapeHtml(b.title)}</h3>
      <div class="meta">${(b.lists || []).length} listas · ${counts} tarjetas</div>
    `;
    card.addEventListener("click", (e) => {
      if (e.target.classList.contains("delete-board")) return;
      currentBoardId = b.id;
      render();
    });
    card.querySelector(".delete-board").addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm(`¿Eliminar el tablero "${b.title}" y todas sus tarjetas?`)) return;
      state.boards = state.boards.filter(x => x.id !== b.id);
      await save();
      render();
    });
    grid.appendChild(card);
  });

  const nuevo = document.createElement("div");
  nuevo.className = "board-card new";
  nuevo.innerHTML = `<div>+ Crear nuevo tablero</div>`;
  nuevo.addEventListener("click", openCreateBoardModal);
  grid.appendChild(nuevo);

  return wrap;
}

function openCreateBoardModal() {
  openModal(`
    <h2>Nuevo tablero</h2>
    <div class="modal-section">
      <h4>Título</h4>
      <input class="field" id="new-board-title" placeholder="Mi proyecto" />
    </div>
    <div class="modal-section">
      <h4>Color de fondo</h4>
      <div class="labels-picker" id="color-picker"></div>
    </div>
    <div class="modal-actions">
      <div></div>
      <div class="right-actions">
        <button class="btn btn-ghost" data-close="true">Cancelar</button>
        <button class="btn btn-primary" id="create-board-btn">Crear tablero</button>
      </div>
    </div>
  `);
  const titleInput = $("#new-board-title");
  titleInput.focus();
  let chosen = BOARD_COLORS[0];
  const picker = $("#color-picker");
  BOARD_COLORS.forEach((c, i) => {
    const chip = document.createElement("div");
    chip.className = "label-chip" + (i === 0 ? " active" : "");
    chip.style.background = c;
    chip.style.minWidth = "48px";
    chip.addEventListener("click", () => {
      chosen = c;
      $$(".label-chip", picker).forEach(el => el.classList.remove("active"));
      chip.classList.add("active");
    });
    picker.appendChild(chip);
  });

  const create = async () => {
    const title = titleInput.value.trim() || "Sin título";
    const board = {
      id: uid(),
      title,
      color: chosen,
      createdAt: nowIso(),
      lists: DEFAULT_LIST_TITLES.map((t, i) => ({
        id: uid(),
        title: t,
        cards: [],
        position: i
      }))
    };
    state.boards.push(board);
    await save();
    closeModal();
    currentBoardId = board.id;
    render();
  };
  $("#create-board-btn").addEventListener("click", create);
  titleInput.addEventListener("keydown", (e) => { if (e.key === "Enter") create(); });
}

// ========== Vista: un tablero ==========
function renderBoardView(board) {
  const wrap = document.createElement("div");
  wrap.className = "board-view";
  wrap.style.background = board.color || BOARD_COLORS[0];

  const header = document.createElement("div");
  header.className = "board-header";
  header.innerHTML = `
    <input class="board-title-input" value="${escapeHtml(board.title)}" />
    <div class="board-actions">
      <button class="btn btn-ghost" id="btn-delete-board">Eliminar tablero</button>
    </div>
  `;
  header.querySelector(".board-title-input").addEventListener("change", async (e) => {
    board.title = e.target.value.trim() || "Sin título";
    await save();
    render();
  });
  header.querySelector("#btn-delete-board").addEventListener("click", async () => {
    if (!confirm(`¿Eliminar el tablero "${board.title}"?`)) return;
    state.boards = state.boards.filter(b => b.id !== board.id);
    currentBoardId = null;
    await save();
    render();
  });
  wrap.appendChild(header);

  const listsContainer = document.createElement("div");
  listsContainer.className = "lists-container";
  wrap.appendChild(listsContainer);

  (board.lists || []).forEach(list => {
    listsContainer.appendChild(renderList(board, list));
  });

  // Botón añadir lista
  const addListBtn = document.createElement("button");
  addListBtn.className = "add-list-btn";
  addListBtn.textContent = "+ Añadir otra lista";
  addListBtn.addEventListener("click", () => showAddListForm(addListBtn, board));
  listsContainer.appendChild(addListBtn);

  return wrap;
}

function showAddListForm(trigger, board) {
  const form = document.createElement("div");
  form.className = "list";
  form.innerHTML = `
    <div class="add-list-form">
      <input placeholder="Nombre de la lista..." />
      <div class="add-form-actions">
        <button class="btn btn-primary">Añadir lista</button>
        <button class="cancel-btn" title="Cancelar">×</button>
      </div>
    </div>
  `;
  trigger.replaceWith(form);
  const input = form.querySelector("input");
  input.focus();

  const finish = async () => {
    const title = input.value.trim();
    if (title) {
      board.lists = board.lists || [];
      board.lists.push({ id: uid(), title, cards: [], position: board.lists.length });
      await save();
    }
    render();
  };
  form.querySelector(".btn-primary").addEventListener("click", finish);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") finish();
    if (e.key === "Escape") render();
  });
  form.querySelector(".cancel-btn").addEventListener("click", () => render());
}

function renderList(board, list) {
  const el = document.createElement("div");
  el.className = "list";
  el.dataset.listId = list.id;

  const head = document.createElement("div");
  head.className = "list-header";
  head.innerHTML = `
    <input class="list-title-input" value="${escapeHtml(list.title)}" />
    <button class="list-menu-btn" title="Eliminar lista">✕</button>
  `;
  head.querySelector(".list-title-input").addEventListener("change", async (e) => {
    list.title = e.target.value.trim() || "Sin título";
    await save();
  });
  head.querySelector(".list-menu-btn").addEventListener("click", async () => {
    if (!confirm(`¿Eliminar la lista "${list.title}" y sus ${list.cards?.length || 0} tarjeta(s)?`)) return;
    board.lists = board.lists.filter(l => l.id !== list.id);
    await save();
    render();
  });
  el.appendChild(head);

  const cards = document.createElement("div");
  cards.className = "cards";
  cards.dataset.listId = list.id;
  (list.cards || []).forEach(card => cards.appendChild(renderCard(board, list, card)));
  enableListDrop(cards, board, list);
  el.appendChild(cards);

  // Añadir tarjeta
  const addEl = document.createElement("div");
  addEl.className = "add-card";
  addEl.textContent = "+ Añadir tarjeta";
  addEl.addEventListener("click", () => showAddCardForm(addEl, board, list));
  el.appendChild(addEl);

  return el;
}

function showAddCardForm(trigger, board, list) {
  const form = document.createElement("div");
  form.className = "add-card-form";
  form.innerHTML = `
    <textarea placeholder="Escribe un título para esta tarjeta..."></textarea>
    <div class="add-form-actions">
      <button class="btn btn-primary">Añadir tarjeta</button>
      <button class="cancel-btn" title="Cancelar">×</button>
    </div>
  `;
  trigger.replaceWith(form);
  const ta = form.querySelector("textarea");
  ta.focus();

  const finish = async () => {
    const title = ta.value.trim();
    if (title) {
      list.cards = list.cards || [];
      list.cards.push({ id: uid(), title, description: "", labels: [], due: null, done: false, createdAt: nowIso() });
      await save();
    }
    render();
  };
  form.querySelector(".btn-primary").addEventListener("click", finish);
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finish(); }
    if (e.key === "Escape") render();
  });
  form.querySelector(".cancel-btn").addEventListener("click", () => render());
}

function renderCard(board, list, card) {
  const el = document.createElement("div");
  el.className = "card";
  el.draggable = true;
  el.dataset.cardId = card.id;
  el.dataset.listId = list.id;

  const labels = (card.labels || []).map(key => {
    const c = LABEL_COLORS.find(l => l.key === key);
    return c ? `<span class="label" style="background:${c.color}" title="${c.key}"></span>` : "";
  }).join("");

  const dueCls = dueState(card);
  const dueHtml = card.due
    ? `<span class="due ${dueCls || ""}">📅 ${formatDate(card.due)}</span>`
    : "";
  const descHtml = card.description ? `<span class="icon" title="Descripción">📝</span>` : "";

  el.innerHTML = `
    ${labels ? `<div class="card-labels">${labels}</div>` : ""}
    <div class="card-title">${escapeHtml(card.title)}</div>
    ${(dueHtml || descHtml) ? `<div class="card-meta">${dueHtml}${descHtml}</div>` : ""}
  `;

  el.addEventListener("click", () => openCardModal(board, list, card));
  enableCardDrag(el, board, list, card);
  return el;
}

function formatDate(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  } catch { return iso; }
}

// ========== Drag & Drop ==========
let dragData = null;

function enableCardDrag(el, board, list, card) {
  el.addEventListener("dragstart", (e) => {
    dragData = { boardId: board.id, fromListId: list.id, cardId: card.id };
    el.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", card.id); } catch {}
  });
  el.addEventListener("dragend", () => {
    el.classList.remove("dragging");
    $$(".cards.drag-over").forEach(c => c.classList.remove("drag-over"));
    dragData = null;
  });
}

function enableListDrop(cardsEl, board, list) {
  cardsEl.addEventListener("dragover", (e) => {
    if (!dragData) return;
    e.preventDefault();
    cardsEl.classList.add("drag-over");
    const after = getCardAfter(cardsEl, e.clientY);
    const dragging = $(".card.dragging");
    if (!dragging) return;
    if (after == null) cardsEl.appendChild(dragging);
    else cardsEl.insertBefore(dragging, after);
  });
  cardsEl.addEventListener("dragleave", (e) => {
    if (!cardsEl.contains(e.relatedTarget)) cardsEl.classList.remove("drag-over");
  });
  cardsEl.addEventListener("drop", async (e) => {
    if (!dragData) return;
    e.preventDefault();
    cardsEl.classList.remove("drag-over");

    const fromList = board.lists.find(l => l.id === dragData.fromListId);
    const toList = board.lists.find(l => l.id === list.id);
    if (!fromList || !toList) return;
    const idx = fromList.cards.findIndex(c => c.id === dragData.cardId);
    if (idx === -1) return;
    const [moved] = fromList.cards.splice(idx, 1);

    // Determinar posición final por orden visual en el DOM
    const order = $$(".card", cardsEl).map(el => el.dataset.cardId);
    const insertAt = order.indexOf(moved.id);
    if (insertAt === -1) toList.cards.push(moved);
    else toList.cards.splice(insertAt, 0, moved);

    await save();
    render();
  });
}

function getCardAfter(container, y) {
  const els = [...container.querySelectorAll(".card:not(.dragging)")];
  return els.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) return { offset, el: child };
    return closest;
  }, { offset: -Infinity, el: null }).el;
}

// ========== Modal tarjeta ==========
function openCardModal(board, list, card) {
  editingCard = { boardId: board.id, listId: list.id, cardId: card.id };
  const labelsHtml = LABEL_COLORS.map(l => `
    <div class="label-chip ${card.labels?.includes(l.key) ? "active" : ""}" data-label="${l.key}" style="background:${l.color}">${l.key}</div>
  `).join("");

  openModal(`
    <h2>${escapeHtml(card.title)}</h2>
    <div class="modal-sub">en la lista <strong>${escapeHtml(list.title)}</strong></div>

    <div class="modal-section">
      <h4>Título</h4>
      <input class="field" id="m-title" value="${escapeHtml(card.title)}" />
    </div>

    <div class="modal-section">
      <h4>Descripción</h4>
      <textarea class="field" id="m-desc" placeholder="Añade una descripción más detallada...">${escapeHtml(card.description || "")}</textarea>
    </div>

    <div class="modal-section">
      <h4>Etiquetas</h4>
      <div class="labels-picker" id="m-labels">${labelsHtml}</div>
    </div>

    <div class="modal-section" style="display:flex; gap:16px; flex-wrap:wrap;">
      <div style="flex:1; min-width:180px;">
        <h4>Fecha límite</h4>
        <input type="date" class="field" id="m-due" value="${card.due || ""}" />
      </div>
      <div style="flex:1; min-width:180px;">
        <h4>Estado</h4>
        <label style="display:flex; align-items:center; gap:8px; padding-top:8px;">
          <input type="checkbox" id="m-done" ${card.done ? "checked" : ""} />
          <span>Marcar como completada</span>
        </label>
      </div>
    </div>

    <div class="modal-actions">
      <div class="left-actions">
        <button class="btn btn-danger" id="m-delete">Eliminar tarjeta</button>
      </div>
      <div class="right-actions">
        <button class="btn btn-ghost" data-close="true">Cancelar</button>
        <button class="btn btn-primary" id="m-save">Guardar</button>
      </div>
    </div>
  `);

  $$("#m-labels .label-chip").forEach(chip => {
    chip.addEventListener("click", () => chip.classList.toggle("active"));
  });

  $("#m-save").addEventListener("click", async () => {
    card.title = ($("#m-title").value || "").trim() || card.title;
    card.description = $("#m-desc").value;
    card.due = $("#m-due").value || null;
    card.done = $("#m-done").checked;
    card.labels = $$("#m-labels .label-chip.active").map(el => el.dataset.label);
    await save();
    closeModal();
    render();
  });
  $("#m-delete").addEventListener("click", async () => {
    if (!confirm("¿Eliminar esta tarjeta?")) return;
    list.cards = list.cards.filter(c => c.id !== card.id);
    await save();
    closeModal();
    render();
  });
  $("#m-title").focus();
}

// ========== Modal helpers ==========
function openModal(html) {
  const m = $("#modal");
  $("#modal-body").innerHTML = html;
  m.classList.remove("hidden");
}
function closeModal() {
  $("#modal").classList.add("hidden");
  $("#modal-body").innerHTML = "";
  editingCard = null;
}

// ========== Helpers ==========
function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// ========== Start ==========
boot().catch(err => {
  console.error(err);
  document.body.innerHTML = `<div style="padding:40px;color:#fff;">Error al iniciar: ${escapeHtml(err.message || err)}</div>`;
});
