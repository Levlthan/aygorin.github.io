// La clave NUNCA va en el código: la pegas una vez y se queda en tu navegador
const DOMAIN = "naygorin.net";
const STORE = "editorAccess";
const $ = id => document.getElementById(id);

let access = null;
try { access = JSON.parse(localStorage.getItem(STORE)); } catch {}

function show(id) {
  $("setup").hidden = id !== "setup";
  $("editor").hidden = id !== "editor";
}

function status(text) {
  $("status").textContent = text;
}

// Texto <-> base64 respetando tildes y emojis
const encode = text =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const decode = b64 =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), c => c.charCodeAt(0)));

async function github(token, url, options = {}) {
  const res = await fetch(`https://api.github.com${url}`, {
    ...options,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json"
    }
  });
  return res;
}

function fail(code) {
  const texts = {
    401: "La clave no es válida o ha caducado.",
    403: "La clave no tiene permiso (necesita Contents: Read and write).",
    404: "La clave no tiene permiso para guardar en el repositorio de la web.",
    409: "No se pudo guardar. Vuelve a intentarlo."
  };
  const error = new Error(texts[code] || `Error de GitHub (${code}).`);
  error.code = code;
  return error;
}

// Busca el repositorio de la web: el que tiene el dominio en su archivo CNAME
async function findRepo(token) {
  const res = await github(token, "/user/repos?per_page=100&sort=pushed");
  if (!res.ok) throw fail(res.status);

  for (const repo of await res.json()) {
    const file = await github(token, `/repos/${repo.full_name}/contents/CNAME`);
    if (!file.ok) continue;
    const domain = decode((await file.json()).content).trim().toLowerCase();
    if (domain.replace(/^www\./, "") === DOMAIN) return repo.full_name;
  }
  throw new Error("Con esta clave no encuentro el repositorio de la web.");
}

$("setup").addEventListener("submit", async event => {
  event.preventDefault();
  const token = $("token").value.trim();
  status("Comprobando…");

  try {
    access = { token, repo: await findRepo(token) };
    try { localStorage.setItem(STORE, JSON.stringify(access)); } catch {}
    show("editor");
    status("");
  } catch (error) {
    status(error.message);
  }
});

$("editor").addEventListener("submit", async event => {
  event.preventDefault();
  const message = $("message").value.trim();
  if (!message) return;

  const button = event.submitter || $("editor").querySelector("button");
  button.disabled = true;
  status("Guardando…");

  try {
    const url = `/repos/${access.repo}/contents/messages.json`;

    // GitHub pide la versión actual del archivo antes de cambiarlo
    const current = await github(access.token, url);
    if (!current.ok && current.status !== 404) throw fail(current.status);
    const sha = current.ok ? (await current.json()).sha : undefined;

    const res = await github(access.token, url, {
      method: "PUT",
      body: JSON.stringify({
        message: "Nuevo mensaje",
        content: encode(JSON.stringify({ message }, null, 2) + "\n"),
        sha
      })
    });
    if (!res.ok) throw fail(res.status);

    $("message").value = "";
    status("¡Guardado! En un par de minutos se verá en la web.");
  } catch (error) {
    status(error.message);
    // Si la clave ya no sirve, se vuelve a pedir
    if (error.code === 401 || error.code === 403 || error.code === 404) {
      try { localStorage.removeItem(STORE); } catch {}
      show("setup");
    }
  } finally {
    button.disabled = false;
  }
});

show(access && access.token && access.repo ? "editor" : "setup");
