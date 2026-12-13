const paste = document.querySelector<HTMLTextAreaElement>("#paste")!;
const confirmButton = document.querySelector<HTMLButtonElement>("#confirm")!;
const message = document.querySelector("#message")!;
const container = document.querySelector("#items")!;
const rows = new Map<
  string,
  () => { id: string; title: string; location: string; price_clp: number }
>();

function add(href: string, lines: string[]) {
  let url: URL;
  try {
    url = new URL(href, "https://www.facebook.com");
  } catch {
    return;
  }
  if (
    !/^https?:$/.test(url.protocol) ||
    !/^(?:(?:www|m)\.)?facebook\.com$/.test(url.hostname)
  )
    return;
  const id = url.pathname.match(/^\/marketplace\/item\/(\d{1,30})\/?$/)?.[1];
  if (!id || rows.has(id) || rows.size >= 50) return;
  const box = document.createElement("article");
  const link = document.createElement("a");
  link.href = "https://www.facebook.com/marketplace/item/" + id + "/";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Ver aviso " + id + " ↗";
  box.append(link);
  function field(name: string, value: string, max: number) {
    const label = document.createElement("label");
    label.textContent = name;
    const input = document.createElement("input");
    input.value = value.slice(0, max);
    input.maxLength = max;
    input.required = true;
    label.append(input);
    box.append(label);
    return input;
  }
  const money = /^(?:CLP\s*\$?|\$)\s*(?:\d+|\d{1,3}(?:\.\d{3})+)(?:\s*CLP)?$/i;
  const clean = [...new Set(lines.map((x) => x.trim()).filter(Boolean))];
  const prices = clean.filter((x) => money.test(x));
  const words = clean.filter(
    (x) => !money.test(x) && !x.includes("$") && !/^https?:/i.test(x),
  );
  const title = field("Título", words[0] ?? "", 250);
  const location = field("Comuna", words[1] ?? "", 150);
  const price = field(
    "Precio CLP",
    prices.length === 1 ? prices[0].replace(/\D/g, "") : "",
    13,
  );
  price.inputMode = "numeric";
  price.pattern = "[0-9]+";
  const remove = document.createElement("button");
  remove.textContent = "Quitar";
  remove.onclick = () => {
    box.remove();
    rows.delete(id);
    update();
  };
  box.append(remove);
  container.append(box);
  rows.set(id, () => ({
    id,
    title: title.value.trim(),
    location: location.value.trim(),
    price_clp: Number(price.value),
  }));
}
function update() {
  confirmButton.disabled = rows.size === 0;
  message.textContent = rows.size
    ? rows.size + " avisos. Revisa los datos antes de compartir."
    : "";
}
paste.addEventListener("paste", (event) => {
  event.preventDefault();
  const data = event.clipboardData;
  if (!data) return;
  const initial = rows.size;
  // Template contents remain inert. Only strings are copied into new nodes.
  const template = document.createElement("template");
  template.innerHTML = data.getData("text/html").slice(0, 4_000_000);
  for (const a of template.content.querySelectorAll("a[href]")) {
    const walker = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    const lines: string[] = [];
    while (walker.nextNode())
      lines.push(...(walker.currentNode.textContent ?? "").split("\n"));
    add(a.getAttribute("href")!, lines);
  }
  for (const url of data
    .getData("text/plain")
    .slice(0, 100000)
    .match(/https?:\/\/[^\s]+/gi) ?? [])
    add(url, []);
  update();
  if (rows.size === initial)
    message.textContent =
      rows.size === 50
        ? "Llegaste al límite de 50 avisos."
        : "No encontré enlaces nuevos. Copia el enlace directo del aviso desde la barra de direcciones de Facebook.";
});
confirmButton.onclick = async () => {
  for (const input of document.querySelectorAll("input")) {
    if (!input.reportValidity()) return;
  }
  const items = [...rows.values()].map((read) => read());
  if (
    items.some(
      (x) => !x.title || !x.location || x.price_clp < 1 || x.price_clp > 1e12,
    )
  ) {
    message.textContent =
      "Revisa los campos. Ingresa un precio positivo en pesos, sin puntos.";
    return;
  }
  confirmButton.disabled = true;
  const editor = document.querySelector<HTMLElement>("#editor")!;
  editor.inert = true;
  try {
    const response = await fetch(location.pathname, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(items),
    });
    if (!response.ok) throw Error();
    editor.remove();
    confirmButton.remove();
    document.querySelector("#hint")!.remove();
    message.textContent =
      "Listo. Vuelve a Claude y dile «Compara los avisos que compartí».";
  } catch {
    editor.inert = false;
    confirmButton.disabled = false;
    message.textContent =
      "No se pudo confirmar. Pídele a Claude que revise la selección o abra una búsqueda nueva.";
  }
};
