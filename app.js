"use strict";

const $ = (id) => document.getElementById(id);
const FORMAT = "screenshot-feedback";

let state = { image: null, notes: [] };
let draft = null;
let activeId = null;
let unsaved = false;

const nextId = () => Math.max(0, ...state.notes.map((n) => n.id)) + 1;
const say = (text) => ($("message").textContent = text);

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pin(point, label, className) {
  const node = element("button", "pin " + className, label);
  node.type = "button";
  node.style.left = point.x * 100 + "%";
  node.style.top = point.y * 100 + "%";
  return node;
}

function select(id) {
  activeId = id;
  render();
}

function render() {
  $("workspace").hidden = !state.image;
  $("save-file").disabled = !state.image;
  $("draft").hidden = !draft;
  $("pins").replaceChildren();
  $("list").replaceChildren();

  for (const note of state.notes) {
    const classes = (note.done ? "done " : "") + (note.id === activeId ? "active" : "");

    const marker = pin(note, note.id, classes);
    marker.setAttribute("aria-label", "Метка " + note.id);
    marker.onclick = (event) => {
      event.stopPropagation();
      select(note.id);
      $("note-" + note.id).scrollIntoView({ block: "nearest" });
    };
    $("pins").append(marker);

    const item = element("li", note.id === activeId ? "active" : "");
    item.id = "note-" + note.id;

    const number = element("button", "number", note.id);
    number.type = "button";
    number.title = "Показать на картинке";
    number.onclick = () => {
      select(note.id);
      $("stage").scrollIntoView({ block: "nearest" });
    };

    const status = element("label");
    const box = element("input");
    box.type = "checkbox";
    box.checked = note.done;
    box.onchange = () => {
      note.done = box.checked;
      unsaved = true;
      render();
    };
    status.append(box, note.done ? " Выполнено" : " Открыта");

    const remove = element("button", "link", "Удалить");
    remove.type = "button";
    remove.onclick = () => {
      if (!confirm("Удалить правку " + note.id + "?")) return;
      state.notes = state.notes.filter((n) => n !== note);
      unsaved = true;
      render();
    };

    const actions = element("div", "actions");
    actions.append(status, remove);
    item.append(number, element("p", "text", note.text), actions);
    $("list").append(item);
  }

  if (draft) {
    $("draft-number").textContent = nextId();
    $("pins").append(pin(draft, nextId(), "draft"));
  }

  const open = state.notes.filter((n) => !n.done).length;
  $("summary").textContent = `Правки: всего ${state.notes.length}, открыто ${open}`;
}

function readFile(file, method) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
    reader[method](file);
  });
}

function checkImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(src);
    image.onerror = () => reject(new Error("Картинка повреждена."));
    image.src = src;
  });
}

function parseProject(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Это не файл правок: JSON не читается.");
  }
  const inRange = (v) => typeof v === "number" && v >= 0 && v <= 1;
  const valid =
    data?.format === FORMAT &&
    /^data:image\/(png|jpeg);base64,/.test(data.image) &&
    Array.isArray(data.notes) &&
    data.notes.every(
      (n) =>
        Number.isInteger(n?.id) && n.id > 0 && inRange(n.x) && inRange(n.y) &&
        typeof n.text === "string" && typeof n.done === "boolean",
    ) &&
    new Set(data.notes.map((n) => n.id)).size === data.notes.length;
  if (!valid) throw new Error("Это не файл правок или он повреждён.");
  return { image: data.image, notes: data.notes };
}

async function open(input, load) {
  const file = input.files[0];
  input.value = ""; // чтобы тот же файл можно было выбрать повторно
  if (!file) return;
  if (unsaved && !confirm("Несохранённые правки пропадут. Продолжить?")) return;
  try {
    const next = await load(file);
    await checkImage(next.image);
    state = next;
    draft = activeId = null;
    unsaved = false;
    $("shot").src = state.image;
    $("draft-text").value = "";
    say("Открыт файл: " + file.name);
    render();
  } catch (error) {
    say(error.message);
  }
}

$("image-input").onchange = (event) =>
  open(event.target, async (file) => {
    if (!["image/png", "image/jpeg"].includes(file.type))
      throw new Error("Нужна картинка PNG или JPEG.");
    return { image: await readFile(file, "readAsDataURL"), notes: [] };
  });

$("project-input").onchange = (event) =>
  open(event.target, async (file) => parseProject(await readFile(file, "readAsText")));

$("stage").onclick = (event) => {
  const rect = $("shot").getBoundingClientRect();
  const clamp = (v) => Math.min(1, Math.max(0, v));
  draft = {
    x: clamp((event.clientX - rect.left) / rect.width),
    y: clamp((event.clientY - rect.top) / rect.height),
  };
  activeId = null;
  render();
  $("draft-text").focus({ preventScroll: true });
  $("draft").scrollIntoView({ block: "nearest" });
};

$("draft").onsubmit = (event) => {
  event.preventDefault();
  const text = $("draft-text").value.trim();
  if (!text) return say("Напишите, что нужно исправить.");
  state.notes.push({ id: nextId(), ...draft, text, done: false });
  draft = null;
  unsaved = true;
  $("draft-text").value = "";
  say("Правка добавлена.");
  render();
};

$("cancel").onclick = () => {
  draft = null;
  $("draft-text").value = "";
  render();
};

$("save-file").onclick = () => {
  if (draft && !confirm("Новая правка ещё не добавлена и не попадёт в файл. Скачать?")) return;
  const json = JSON.stringify({ format: FORMAT, ...state });
  const link = element("a");
  link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  link.download = "pravki.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  unsaved = false;
  say("Файл pravki.json скачан. Отправьте его коллеге.");
};

window.onbeforeunload = (event) => {
  if (unsaved) event.preventDefault();
};

render();
