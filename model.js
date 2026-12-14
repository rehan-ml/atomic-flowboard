export const STORAGE_KEY = "flowboard.workspace.v1";
export const uid = () => globalThis.crypto.randomUUID();
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function demoState() {
  const card = (title, description, label, priority, checklist = []) => ({
    id: uid(),
    title,
    description,
    label,
    priority,
    assignee: "Rehan",
    due: "",
    checklist: checklist.map((text) => ({ id: uid(), text, done: false })),
    createdAt: new Date().toISOString(),
  });
  const board = {
    id: uid(),
    name: "Product launch",
    description: "From promising idea to something people love.",
    color: "violet",
    lists: [
      {
        id: uid(),
        name: "Backlog",
        kind: "backlog",
        cards: [
          card(
            "Explore onboarding ideas",
            "Map the first five minutes of a new user’s experience. Make the next step feel obvious.",
            "Design",
            "medium",
          ),
          card(
            "Write the launch story",
            "Explain the problem we solve, who it helps, and why it matters. Keep it human.",
            "Content",
            "low",
          ),
        ],
      },
      {
        id: uid(),
        name: "In progress",
        kind: "active",
        cards: [
          card(
            "Build the board experience",
            "Create boards, lists, and cards. Support dragging cards between lists and persist every change.",
            "Engineering",
            "high",
            ["Board and list creation", "Drag and drop", "Reload persistence"],
          ),
          card(
            "Polish the visual system",
            "Bring together typography, spacing, interaction states, and responsive layouts.",
            "Design",
            "medium",
          ),
        ],
      },
      {
        id: uid(),
        name: "Review",
        kind: "review",
        cards: [
          card(
            "Test the critical journeys",
            "Check moving cards, empty states, keyboard access, and restoring an exported workspace.",
            "Engineering",
            "high",
          ),
        ],
      },
      {
        id: uid(),
        name: "Done",
        kind: "done",
        cards: [
          card(
            "Define the first milestone",
            "Keep the scope small: a useful board with clear priorities and reliable persistence.",
            "Product",
            "medium",
          ),
        ],
      },
    ],
  };
  return { version: 1, activeBoardId: board.id, boards: [board] };
}
export function validateState(state) {
  if (
    !state ||
    state.version !== 1 ||
    !Array.isArray(state.boards) ||
    state.boards.length > 50
  )
    throw Error("Not a valid Flowboard v1 backup.");
  const ids = new Set();
  let count = 0;
  const id = (value) => {
    if (typeof value !== "string" || !value || ids.has(value))
      throw Error("Invalid or duplicate record ID.");
    ids.add(value);
  };
  const str = (v, max, required = false) => {
    if (typeof v !== "string" || v.length > max || (required && !v.trim()))
      throw Error("Invalid text in backup.");
  };
  for (const b of state.boards) {
    id(b.id);
    str(b.name, 80, true);
    str(b.description, 400);
    if (!["violet", "blue", "green", "rose"].includes(b.color))
      throw Error("Invalid board color.");
    if (!Array.isArray(b.lists) || b.lists.length > 30)
      throw Error("Invalid lists.");
    for (const l of b.lists) {
      id(l.id);
      str(l.name, 60, true);
      if (
        !["backlog", "active", "review", "done"].includes(l.kind) ||
        !Array.isArray(l.cards)
      )
        throw Error("Invalid list.");
      for (const c of l.cards) {
        if (++count > 2000) throw Error("Backup exceeds 2,000 cards.");
        id(c.id);
        str(c.title, 160, true);
        str(c.description, 5000);
        str(c.assignee, 60);
        str(c.createdAt, 40);
        if (
          !["high", "medium", "low"].includes(c.priority) ||
          ![
            "Engineering",
            "Design",
            "Product",
            "Content",
            "Research",
            "",
          ].includes(c.label)
        )
          throw Error("Invalid card attributes.");
        if (
          typeof c.due !== "string" ||
          (c.due &&
            (!/^\d{4}-\d{2}-\d{2}$/.test(c.due) ||
              Number.isNaN(Date.parse(c.due))))
        )
          throw Error("Invalid date.");
        if (!Array.isArray(c.checklist) || c.checklist.length > 100)
          throw Error("Invalid checklist.");
        for (const item of c.checklist) {
          id(item.id);
          str(item.text, 200, true);
          if (typeof item.done !== "boolean")
            throw Error("Invalid checklist item.");
        }
      }
    }
  }
  if (
    state.boards.length &&
    !state.boards.some((b) => b.id === state.activeBoardId)
  )
    throw Error("Active board is missing.");
  return state;
}
export function moveCard(board, cardId, targetListId, beforeId = null) {
  const source = board.lists.find((l) => l.cards.some((c) => c.id === cardId));
  const target = board.lists.find((l) => l.id === targetListId);
  if (!source || !target || beforeId === cardId) return false;
  if (beforeId && !target.cards.some((c) => c.id === beforeId)) return false;
  const [card] = source.cards.splice(
    source.cards.findIndex((c) => c.id === cardId),
    1,
  );
  const index = beforeId
    ? target.cards.findIndex((c) => c.id === beforeId)
    : target.cards.length;
  target.cards.splice(index, 0, card);
  return true;
}
export function stats(board) {
  const cards = board.lists.flatMap((l) =>
    l.cards.map((c) => ({ ...c, done: l.kind === "done" })),
  );
  return {
    total: cards.length,
    done: cards.filter((c) => c.done).length,
    active: board.lists
      .filter((l) => l.kind === "active")
      .reduce((n, l) => n + l.cards.length, 0),
    overdue: cards.filter((c) => !c.done && c.due && c.due < today()).length,
    high: cards.filter((c) => !c.done && c.priority === "high").length,
  };
}
export function boardContext(board) {
  // Bound inference input, while supplying full board counts separately.
  const s = stats(board);
  const text = [
    `Project: ${board.name}. ${board.description}`,
    `Progress: ${s.done} of ${s.total} tasks complete. ${s.overdue} overdue tasks. ${s.high} open high-priority tasks.`,
  ];
  // Natural prose fits a summarization model better than a JSON dump. Surface
  // active/review work first so a large backlog cannot crowd out current work.
  const stageOrder = { active: 0, review: 1, done: 2, backlog: 3 };
  for (const l of [...board.lists].sort(
    (a, b) => stageOrder[a.kind] - stageOrder[b.kind],
  )) {
    if (!l.cards.length) continue;
    text.push(
      `The ${l.name} stage contains ${l.cards.length} task(s): ` +
        l.cards
          .map(
            (c) =>
              `${c.title.slice(0, 160)} (${c.priority} priority${c.assignee ? ", assigned to " + c.assignee : ""}${c.due ? ", due " + c.due : ""}). ${c.description.slice(0, 180)}`,
          )
          .join(" "),
    );
  }
  return {
    text: text.join("\n").slice(0, 3600),
    truncated: text.join("\n").length > 3600,
  };
}
