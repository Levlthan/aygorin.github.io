// La clave NUNCA va en el código: la escribes tú y se queda en tu navegador
const STORE = "editorAccess";
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const $ = id => document.getElementById(id);

let access;
let sha; // versión actual del archivo en GitHub

$("days").style.cssText = "display:flex;flex-direction:column;gap:12px";
DAYS.forEach((day, i) => {
  const label = document.createElement("label");
  const area = document.createElement("textarea");
  area.id = `day${i}`;
  label.append(day, area);
  $("days").append(label);
});

function status(text) {
  $("status").textContent = text;
}

// Texto <-> base64 respetando tildes y emojis
const encode = text =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const decode = b64 =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), c => c.charCodeAt(0)));

function github(url, options = {}) {
  return fetch(`https://api.github.com/repos/${access.repo}${url}`, {
    ...options,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${access.token}`,
      Accept: "application/vnd.github+json"
    }
  });
}

function explain(code) {
  if (code === 401) return "La clave no es válida o ha caducado.";
  if (code === 403) return "La clave no tiene permiso (necesita Contents: Read and write).";
  if (code === 404) return "No encuentro el repositorio, la rama o la ruta, o la clave no tiene acceso.";
  if (code === 409) return "El archivo ha cambiado. Recarga la página y vuelve a intentarlo.";
  return `Error de GitHub (${code}).`;
}

const fileURL = () =>
  `/contents/${access.path.split("/").map(encodeURIComponent).join("/")}`;

async function open() {
  status("Cargando…");
  const repo = await github("");
  if (!repo.ok) throw new Error(explain(repo.status));

  const query = access.branch ? `?ref=${encodeURIComponent(access.branch)}` : "";
  const res = await github(fileURL() + query);
  if (!res.ok) throw new Error(explain(res.status));

  const file = await res.json();
  const messages = JSON.parse(decode(file.content));
  sha = file.sha;
  DAYS.forEach((_, i) => $(`day${i}`).value = messages[i] || "");

  $("login").hidden = true;
  $("editor").hidden = false;
  status("");
}

async function enter() {
  try {
    await open();
    try { localStorage.setItem(STORE, JSON.stringify(access)); } catch {}
  } catch (error) {
    status(error.message);
  }
}

$("login").addEventListener("submit", event => {
  event.preventDefault();
  access = {};
  ["repo", "token", "branch", "path"].forEach(k => access[k] = $(k).value.trim());
  enter();
});

$("editor").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  status("Guardando…");

  try {
    const messages = DAYS.map((_, i) => $(`day${i}`).value.trim());
    const res = await github(fileURL(), {
      method: "PUT",
      body: JSON.stringify({
        message: "Actualizar mensajes",
        content: encode(JSON.stringify(messages, null, 2) + "\n"),
        sha,
        branch: access.branch || undefined
      })
    });
    if (!res.ok) throw new Error(explain(res.status));

    sha = (await res.json()).content.sha;
    status("¡Guardado! En un par de minutos se verá en la web.");
  } catch (error) {
    status(error.message);
  } finally {
    button.disabled = false;
  }
});

$("logout").addEventListener("click", () => {
  try { localStorage.removeItem(STORE); } catch {}
  location.reload();
});

// Si ya habías entrado en este navegador, entra directamente
try { access = JSON.parse(localStorage.getItem(STORE)); } catch {}
if (access) {
  ["repo", "branch", "path"].forEach(k => $(k).value = access[k]);
  $("token").value = access.token;
  enter();
}
