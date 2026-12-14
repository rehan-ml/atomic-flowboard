import {
  STORAGE_KEY,
  uid,
  today,
  demoState,
  validateState,
  moveCard,
  stats,
  boardContext,
} from "./model.js";

const $ = (selector) => document.querySelector(selector);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const button = (text, cls, fn, label) => {
  const n = el("button", cls, text);
  n.type = "button";
  n.onclick = fn;
  if (label) {
    n.title = label;
    n.setAttribute("aria-label", label);
  }
  return n;
};
let state,
  storageProblem = "",
  unreadableBackup = null;
try {
  const raw = localStorage.getItem(STORAGE_KEY);
  try {
    state = raw ? validateState(JSON.parse(raw)) : demoState();
  } catch {
    unreadableBackup = raw;
    state = { version: 1, boards: [], activeBoardId: null };
    storageProblem =
      "Saved data could not be read. Export to recover the original data; it has not been overwritten.";
  }
} catch {
  state = demoState();
  storageProblem =
    "Browser storage unavailable. Export your work before leaving.";
}
const active = () => state.boards.find((b) => b.id === state.activeBoardId);
let toastTimer,
  editorContext,
  lastFocus,
  undoSnapshot,
  dragging,
  summarySnapshot,
  worker,
  aiPending = false;
const aiCache = new Map();
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 4600);
}
function save() {
  if (unreadableBackup) {
    $("#save-state").textContent = "⚠ Export unreadable backup first";
    $("#save-state").classList.add("error");
    toast(storageProblem);
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageProblem = "";
    $("#save-state").textContent = "✓ All changes saved locally";
    $("#save-state").classList.remove("error");
    return true;
  } catch {
    storageProblem =
      "Storage is full or blocked. Changes are only in memory; export a backup.";
    $("#save-state").textContent = "⚠ Changes not saved · Export backup";
    $("#save-state").classList.add("error");
    toast(storageProblem);
    return false;
  }
}
function commit(message) {
  save();
  render();
  if (message) toast(message);
}
function snapshot() {
  undoSnapshot = JSON.stringify(state);
}
function showDialog(dialog) {
  lastFocus = document.activeElement;
  dialog.showModal();
}
for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("close", () => {
    if (lastFocus?.isConnected) lastFocus.focus();
  });
  dialog
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => dialog.close()));
}
function confirmAction(title, copy, action, label = "Delete") {
  $("#confirm-title").textContent = title;
  $("#confirm-copy").textContent = copy;
  $("#confirm-ok").textContent = label;
  $("#confirm-ok").onclick = () => {
    $("#confirm").close();
    action();
  };
  $("#confirm-cancel").onclick = () => $("#confirm").close();
  showDialog($("#confirm"));
  $("#confirm-cancel").focus();
}
function render() {
  const b = active();
  $("#board-nav").replaceChildren(
    ...state.boards.map((board) => {
      const n = button(
        "",
        "board-link" + (board.id === state.activeBoardId ? " active" : ""),
        () => {
          state.activeBoardId = board.id;
          clearFilters();
          commit();
        },
      );
      n.setAttribute(
        "aria-current",
        board.id === state.activeBoardId ? "page" : "false",
      );
      n.append(
        el("span", "dot board-color-" + board.color),
        el("span", "nav-name", board.name),
        el("span", "nav-count", String(stats(board).total)),
      );
      return n;
    }),
  );
  $("#board-name").textContent = b?.name || "Make space for your next idea.";
  $("#board-description").textContent =
    b?.description || "Create your first board and turn a plan into progress.";
  $("#breadcrumb-name").textContent = b?.name || "Your boards";
  for (const selector of ["#edit-board", "#summary-button", "#add-list"])
    $(selector).disabled = !b;
  $("#metrics").replaceChildren();
  $("#board").replaceChildren();
  if (!b) {
    const n = el("div", "empty-board");
    n.append(
      el("h2", "", "A fresh start."),
      el("p", "", "Every good project starts with a small next step."),
      button("+ Create a board", "button primary", () => openBoard()),
    );
    $("#board").append(n);
    $("#card-count").textContent = "0 cards";
    return;
  }
  const s = stats(b),
    percent = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const metric = (number, label) => {
    const n = el("div", "metric");
    n.append(el("strong", "", String(number)), el("span", "", label));
    return n;
  };
  $("#metrics").append(
    metric(s.total, "total tasks"),
    metric(s.active, "in progress"),
    metric(s.done, "completed"),
  );
  const progress = el("div", "metric");
  progress.append(el("em", "", `${percent}% complete`));
  const track = el("span", "progress-track"),
    fill = el("i");
  fill.style.width = percent + "%";
  track.append(fill);
  progress.append(track);
  $("#metrics").append(progress);
  let shown = 0;
  const q = $("#search").value.toLowerCase().trim(),
    priority = $("#priority-filter").value;
  $("#clear-filters").hidden = !q && !priority;
  for (const list of b.lists) {
    const n = el("section", "list");
    n.dataset.kind = list.kind;
    n.dataset.listId = list.id;
    n.setAttribute("aria-label", list.name);
    const top = el("div", "list-top");
    top.append(
      el("span", "status-dot"),
      el("span", "list-name", list.name),
      el("span", "list-count", String(list.cards.length)),
      button(
        "+",
        "icon-button",
        () => openCard(list.id),
        `Add card to ${list.name}`,
      ),
      button(
        "⋯",
        "icon-button",
        () => openList(list),
        `Edit ${list.name} list`,
      ),
    );
    const cards = el("div", "cards");
    cards.dataset.listId = list.id;
    const filtered = list.cards.filter(
      (c) =>
        (!priority || c.priority === priority) &&
        (!q ||
          `${c.title} ${c.description} ${c.label} ${c.assignee}`
            .toLowerCase()
            .includes(q)),
    );
    shown += filtered.length;
    filtered.forEach((c) => cards.append(renderCard(c, list)));
    if (!filtered.length)
      cards.append(
        el(
          "div",
          "empty-list",
          list.cards.length
            ? "No cards match your filters."
            : "Nothing here. Room for a good idea.",
        ),
      );
    cards.addEventListener("dragover", (e) => {
      if (!dragging) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      cards.classList.add("drag-over");
    });
    cards.addEventListener("dragleave", (e) => {
      if (!cards.contains(e.relatedTarget)) cards.classList.remove("drag-over");
    });
    cards.addEventListener("drop", (e) => {
      e.preventDefault();
      cards.classList.remove("drag-over");
      if (!dragging) return;
      const target = e.target.closest(".card");
      let before = null;
      if (target) {
        const rect = target.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2)
          before = target.dataset.cardId;
        else {
          const index = list.cards.findIndex(
            (c) => c.id === target.dataset.cardId,
          );
          before = list.cards[index + 1]?.id || null;
        }
      }
      snapshot();
      if (moveCard(b, dragging, list.id, before))
        commit(`Moved to ${list.name}. Ctrl/Cmd+Z to undo.`);
      dragging = null;
    });
    n.append(
      top,
      cards,
      button("+   Add a card", "add-card", () => openCard(list.id)),
    );
    $("#board").append(n);
  }
  if (!b.lists.length) {
    const n = el("div", "empty-board");
    n.append(
      el("h2", "", "Give your work a little structure."),
      button("+ Add your first list", "button primary", () => openList()),
    );
    $("#board").append(n);
  }
  $("#card-count").textContent =
    q || priority ? `${shown} of ${s.total} cards` : `${s.total} cards`;
}
function renderCard(c, list) {
  const n = el("article", "card");
  n.draggable = true;
  n.tabIndex = 0;
  n.dataset.cardId = c.id;
  n.setAttribute("role", "button");
  n.setAttribute("aria-label", `Open ${c.title}. ${c.priority} priority.`);
  if (c.label)
    n.append(el("span", "card-label label-" + c.label.toLowerCase(), c.label));
  n.append(el("h3", "", c.title));
  if (c.description) n.append(el("p", "card-description", c.description));
  if (c.due || c.checklist.length) {
    const extra = el("div", "card-extras");
    if (c.due)
      extra.append(
        el(
          "span",
          list.kind !== "done" && c.due < today() ? "overdue" : "",
          `◷ ${c.due}`,
        ),
      );
    if (c.checklist.length)
      extra.append(
        el(
          "span",
          "",
          `☑ ${c.checklist.filter((i) => i.done).length}/${c.checklist.length}`,
        ),
      );
    n.append(extra);
  }
  const bottom = el("div", "card-bottom"),
    p = el("span", "priority " + c.priority);
  p.append(
    el("i"),
    el(
      "span",
      "",
      c.priority[0].toUpperCase() + c.priority.slice(1) + " priority",
    ),
  );
  bottom.append(p);
  if (c.assignee) {
    const av = el(
      "span",
      "mini-avatar",
      c.assignee
        .trim()
        .split(/\s+/)
        .map((w) => w[0])
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    );
    av.title = c.assignee;
    bottom.append(av);
  }
  n.append(bottom);
  n.onclick = () => openCard(list.id, c);
  n.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openCard(list.id, c);
    }
  };
  n.ondragstart = (e) => {
    dragging = c.id;
    e.dataTransfer.setData("text/plain", c.id);
    e.dataTransfer.effectAllowed = "move";
    n.classList.add("dragging");
  };
  n.ondragend = () => {
    dragging = null;
    document
      .querySelectorAll(".drag-over,.dragging")
      .forEach((x) => x.classList.remove("drag-over", "dragging"));
  };
  return n;
}
function field(
  label,
  name,
  value = "",
  type = "text",
  options = null,
  max = 160,
  required = false,
) {
  const wrapper = el("label", "field", label);
  let input;
  if (options) {
    input = el("select");
    for (const [v, text] of options) {
      const op = el("option", "", text);
      op.value = v;
      input.append(op);
    }
  } else input = el(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea" && !options) input.type = type;
  input.name = name;
  input.setAttribute("aria-label", label);
  input.value = value;
  input.required = required;
  if (!options) input.maxLength = max;
  wrapper.append(input);
  return wrapper;
}
function setupEditor(title, context) {
  editorContext = context;
  $("#editor-title").textContent = title;
  $("#editor-fields").replaceChildren();
  $("#delete-item").hidden = !context.item;
  showDialog($("#editor"));
}
function openBoard(b = null) {
  setupEditor(b ? "Edit board" : "A new beginning.", {
    type: "board",
    item: b,
  });
  $("#editor-fields").append(
    field("Board name", "name", b?.name || "", "text", null, 80, true),
    field(
      "What are you working toward?",
      "description",
      b?.description || "",
      "textarea",
      null,
      400,
    ),
    field("Board color", "color", b?.color || "violet", "text", [
      ["violet", "Violet"],
      ["blue", "Sky blue"],
      ["green", "Sage green"],
      ["rose", "Dusty rose"],
    ]),
  );
  $("#editor-form [name=name]").focus();
}
function openList(l = null) {
  setupEditor(l ? "Edit list" : "Give this stage a name.", {
    type: "list",
    item: l,
  });
  $("#editor-fields").append(
    field("List name", "name", l?.name || "", "text", null, 60, true),
    field("Workflow stage", "kind", l?.kind || "backlog", "text", [
      ["backlog", "Planned / backlog"],
      ["active", "In progress"],
      ["review", "In review"],
      ["done", "Completed"],
    ]),
    el(
      "p",
      "help",
      "The workflow stage tells the board brief which cards are complete. You can name the list anything.",
    ),
  );
  $("#editor-form [name=name]").focus();
}
function checklistRow(item = { text: "", done: false, id: uid() }) {
  const row = el("div", "check-row");
  row.dataset.id = item.id;
  const cb = el("input");
  cb.type = "checkbox";
  cb.checked = item.done;
  cb.setAttribute("aria-label", "Checklist item complete");
  const text = el("input");
  text.type = "text";
  text.value = item.text;
  text.maxLength = 200;
  text.placeholder = "A small next step…";
  text.setAttribute("aria-label", "Checklist item text");
  row.append(
    cb,
    text,
    button("×", "icon-button", () => row.remove(), "Remove checklist item"),
  );
  return row;
}
function openCard(listId, c = null) {
  setupEditor(c ? "Make the details count." : "What’s the next step?", {
    type: "card",
    item: c,
    listId,
  });
  const f = $("#editor-fields");
  f.append(
    field("Card title", "title", c?.title || "", "text", null, 160, true),
    field(
      "Description",
      "description",
      c?.description || "",
      "textarea",
      null,
      5000,
    ),
  );
  const row = el("div", "field-row");
  row.append(
    field(
      "Label",
      "label",
      c?.label || "",
      "text",
      ["", "Engineering", "Design", "Product", "Content", "Research"].map(
        (v) => [v, v || "No label"],
      ),
    ),
    field(
      "Priority",
      "priority",
      c?.priority || "medium",
      "text",
      ["high", "medium", "low"].map((v) => [
        v,
        v[0].toUpperCase() + v.slice(1),
      ]),
    ),
  );
  f.append(row);
  const row2 = el("div", "field-row");
  row2.append(
    field("Assignee", "assignee", c?.assignee ?? "Rehan", "text", null, 60),
    field("Due date", "due", c?.due || "", "date"),
  );
  f.append(
    row2,
    field(
      "Move to list",
      "listId",
      listId,
      "text",
      active().lists.map((l) => [l.id, l.name]),
    ),
  );
  f.append(el("div", "checklist-heading", "Checklist"));
  const checks = el("div");
  checks.id = "checks";
  c?.checklist.forEach((i) => checks.append(checklistRow(i)));
  f.append(
    checks,
    button("+ Add checklist item", "check-add", () => {
      if (checks.children.length >= 100)
        return toast("Maximum 100 checklist items.");
      const r = checklistRow();
      checks.append(r);
      r.querySelector("input[type=text]").focus();
    }),
  );
  $("#editor-form [name=title]").focus();
}
$("#editor-form").onsubmit = (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target)),
    ctx = editorContext,
    b = active();
  if (
    (ctx.type === "board" && !data.name.trim()) ||
    (ctx.type === "list" && !data.name.trim()) ||
    (ctx.type === "card" && !data.title.trim())
  )
    return toast("Please enter a name with at least one visible character.");
  if (ctx.type === "board" && !ctx.item && state.boards.length >= 50)
    return toast("Maximum 50 boards. Export a workspace before creating more.");
  if (ctx.type === "list" && !ctx.item && b.lists.length >= 30)
    return toast("Maximum 30 lists per board.");
  if (
    ctx.type === "card" &&
    !ctx.item &&
    state.boards.reduce((n, x) => n + stats(x).total, 0) >= 2000
  )
    return toast(
      "Maximum 2,000 cards. Export a backup before starting a new workspace.",
    );
  snapshot();
  if (ctx.type === "board") {
    if (ctx.item)
      Object.assign(ctx.item, {
        name: data.name.trim(),
        description: data.description.trim(),
        color: data.color,
      });
    else {
      const created = {
        id: uid(),
        name: data.name.trim(),
        description: data.description.trim(),
        color: data.color,
        lists: ["Backlog", "In progress", "Done"].map((name, i) => ({
          id: uid(),
          name,
          kind: ["backlog", "active", "done"][i],
          cards: [],
        })),
      };
      state.boards.push(created);
      state.activeBoardId = created.id;
      clearFilters();
    }
  } else if (ctx.type === "list") {
    if (ctx.item)
      Object.assign(ctx.item, { name: data.name.trim(), kind: data.kind });
    else
      b.lists.push({
        id: uid(),
        name: data.name.trim(),
        kind: data.kind,
        cards: [],
      });
  } else {
    const checklist = [...$("#checks").children]
      .map((r) => ({
        id: r.dataset.id,
        text: r.querySelector("input[type=text]").value.trim(),
        done: r.querySelector("input[type=checkbox]").checked,
      }))
      .filter((i) => i.text);
    const values = {
      title: data.title.trim(),
      description: data.description.trim(),
      label: data.label,
      priority: data.priority,
      assignee: data.assignee.trim(),
      due: data.due,
      checklist,
    };
    if (ctx.item) {
      Object.assign(ctx.item, values);
      if (ctx.listId !== data.listId) moveCard(b, ctx.item.id, data.listId);
    } else
      b.lists
        .find((l) => l.id === data.listId)
        .cards.push({
          id: uid(),
          createdAt: new Date().toISOString(),
          ...values,
        });
  }
  $("#editor").close();
  commit("Saved. One step forward.");
};
$("#delete-item").onclick = () => {
  const ctx = editorContext;
  $("#editor").close();
  confirmAction(
    `Delete this ${ctx.type}?`,
    ctx.type === "board"
      ? "This removes the board and all its lists and cards. You can undo the last change with Ctrl/Cmd+Z."
      : ctx.type === "list"
        ? "All cards in this list will also be deleted. You can undo the last change with Ctrl/Cmd+Z."
        : "This card will be removed. You can undo the last change with Ctrl/Cmd+Z.",
    () => {
      snapshot();
      if (ctx.type === "board") {
        state.boards = state.boards.filter((b) => b.id !== ctx.item.id);
        state.activeBoardId = state.boards[0]?.id || null;
      } else if (ctx.type === "list")
        active().lists = active().lists.filter((l) => l.id !== ctx.item.id);
      else {
        const l = active().lists.find((l) => l.id === ctx.listId);
        l.cards = l.cards.filter((c) => c.id !== ctx.item.id);
      }
      commit("Deleted. Ctrl/Cmd+Z to undo.");
    },
  );
};
function clearFilters() {
  $("#search").value = "";
  $("#priority-filter").value = "";
}
$("#new-board").onclick = $("#create-board").onclick = () => openBoard();
$("#edit-board").onclick = () => openBoard(active());
$("#add-list").onclick = () => openList();
$("#search").oninput = render;
$("#priority-filter").onchange = render;
$("#clear-filters").onclick = () => {
  clearFilters();
  render();
};
$("#export").onclick = () => {
  const blob = new Blob([unreadableBackup || JSON.stringify(state, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob),
    a = el("a");
  a.href = url;
  a.download = `flowboard-${unreadableBackup ? "recovery-" : ""}${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Backup exported. Keep it somewhere safe.");
  if (unreadableBackup)
    toast("Original data exported. Import a valid backup to restore editing.");
};
$("#import").onclick = () => $("#import-file").click();
$("#import-file").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size > 8 * 1024 * 1024) throw Error("Backup must be under 8 MB.");
    const incoming = validateState(JSON.parse(await file.text()));
    confirmAction(
      "Restore this workspace?",
      `This replaces the current workspace with ${incoming.boards.length} board(s). Export a backup of your current work first.`,
      () => {
        snapshot();
        unreadableBackup = null;
        state = incoming;
        clearFilters();
        commit("Workspace restored.");
      },
      "Restore backup",
    );
  } catch (err) {
    toast("Import failed: " + err.message);
  }
};
document.addEventListener("keydown", (e) => {
  const editing =
    /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) ||
    document.querySelector("dialog[open]");
  if (!editing && e.key === "/") {
    e.preventDefault();
    $("#search").focus();
  }
  if (
    !editing &&
    (e.ctrlKey || e.metaKey) &&
    e.key.toLowerCase() === "z" &&
    undoSnapshot
  ) {
    e.preventDefault();
    state = JSON.parse(undoSnapshot);
    undoSnapshot = null;
    commit("Last change undone.");
  }
});
// Never silently overwrite a newer copy from another tab.
window.addEventListener("storage", (e) => {
  if (e.key === STORAGE_KEY) {
    try {
      const incoming = e.newValue
        ? validateState(JSON.parse(e.newValue))
        : null;
      if (incoming) {
        state = incoming;
        undoSnapshot = null;
        render();
        toast("Workspace refreshed from another tab.");
      }
    } catch {
      toast(
        "Another tab saved invalid data. Export a backup before continuing.",
      );
    }
  }
});
$("#summary-button").onclick = () => {
  const b = active(),
    s = stats(b);
  summarySnapshot = structuredClone(b);
  const root = $("#brief-content");
  root.replaceChildren();
  const grid = el("div", "brief-stats");
  for (const [n, label] of [
    [`${s.done}/${s.total}`, "Tasks completed"],
    [s.high, "High priority, open"],
    [s.overdue, "Overdue tasks"],
  ]) {
    const box = el("div", "brief-stat");
    box.append(el("strong", "", String(n)), el("span", "", label));
    grid.append(box);
  }
  root.append(grid);
  const sec = el("div", "brief-section");
  sec.append(
    el("h3", "", "Where things stand"),
    el(
      "p",
      "",
      s.total
        ? `${b.name} is ${Math.round((s.done / s.total) * 100)}% complete. ${s.active} task${s.active === 1 ? " is" : "s are"} in progress. This snapshot includes all cards, regardless of your filters.`
        : "This board is a blank canvas. Add a few cards to start tracking progress.",
    ),
  );
  const focus = b.lists
    .filter((l) => l.kind !== "done")
    .flatMap((l) => l.cards)
    .filter((c) => c.priority === "high" || (c.due && c.due < today()))
    .slice(0, 5);
  sec.append(el("h3", "", "Worth your attention"));
  if (focus.length) {
    const ul = el("ul");
    focus.forEach((c) =>
      ul.append(el("li", "", c.title + (c.assignee ? " — " + c.assignee : ""))),
    );
    sec.append(ul);
  } else
    sec.append(
      el(
        "p",
        "",
        "No overdue or high-priority work is waiting. A good moment to plan the next small win.",
      ),
    );
  root.append(sec);
  $("#ai-status").textContent = "";
  $("#ai-output").hidden = true;
  $("#generate-ai").disabled = aiPending || s.total === 0;
  showDialog($("#brief"));
  const cache = aiCache.get(JSON.stringify(summarySnapshot));
  if (cache) {
    $("#ai-output").textContent = cache;
    $("#ai-output").hidden = false;
    $("#ai-status").textContent = "AI draft for this board snapshot.";
  }
};
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./summary-worker.js", import.meta.url), {
    type: "module",
  });
  worker.onmessage = ({ data }) => {
    if (data.type === "progress") {
      $("#ai-status").textContent = data.message;
      return;
    }
    aiPending = false;
    $("#generate-ai").disabled = !stats(summarySnapshot).total;
    if (data.type === "result") {
      aiCache.set(data.key, data.summary);
      if (data.key === JSON.stringify(summarySnapshot)) {
        $("#ai-output").textContent = data.summary;
        $("#ai-output").hidden = false;
        $("#ai-status").textContent =
          "AI draft · generated locally. Verify before sharing.";
      }
    }
    if (data.type === "error") {
      $("#ai-status").textContent =
        "AI summary unavailable: " +
        data.message +
        " Your board is safe. You can retry; the calculated brief above still works.";
      worker.terminate();
      worker = null;
    }
  };
  worker.onerror = () => {
    aiPending = false;
    $("#generate-ai").disabled = false;
    $("#ai-status").textContent =
      "Could not start the AI engine. Check your connection and browser support, then retry.";
    worker.terminate();
    worker = null;
  };
  return worker;
}
$("#generate-ai").onclick = () => {
  if (aiPending) return;
  const ctx = boardContext(summarySnapshot);
  const key = JSON.stringify(summarySnapshot);
  $("#generate-ai").disabled = true;
  $("#ai-output").hidden = true;
  $("#ai-status").textContent =
    "Loading local AI. The first download may take a few minutes…" +
    (ctx.truncated
      ? " Large board: only the first portion is used for the AI draft."
      : "");
  try {
    aiPending = true;
    getWorker().postMessage({ text: ctx.text, key });
  } catch (e) {
    aiPending = false;
    $("#generate-ai").disabled = false;
    $("#ai-status").textContent =
      "Could not load the summary worker: " + e.message;
  }
};
render();
if (storageProblem) {
  $("#save-state").textContent = "⚠ Storage needs attention";
  $("#save-state").classList.add("error");
  toast(storageProblem);
} else save();
