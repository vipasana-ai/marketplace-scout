declare const SCOUT_BROWSER: string;
function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export function page(
  nonce: string,
  url: string,
  options: { query: string; location?: string; max_price_clp?: number },
) {
  return `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Seleccionar avisos · Marketplace Scout</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#f5f7f5;color:#163831;font:16px/1.5 system-ui}main{max-width:880px;margin:5vh auto;padding:0 20px}
header{font-weight:700;font-size:14px;letter-spacing:.08em}h1{line-height:1.15;overflow-wrap:anywhere}section{padding:20px;border:1px solid #cedbd2;border-radius:16px;margin:20px 0;background:white}
button,a{display:inline-block;border:none;border-radius:9px;padding:12px 16px;font:inherit;font-weight:600;color:white;background:#056753;text-decoration:none;cursor:pointer}
button:disabled{opacity:.5;cursor:default}textarea,input{font:inherit;color:inherit;width:100%;border:1px solid #98b5ac;border-radius:6px;padding:9px;background:white}
textarea{resize:vertical;min-height:84px;margin-top:8px}article{display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:10px;align-items:end;border-bottom:1px solid #cedbd2;padding:16px 0}
article a{grid-column:1/-1}article a,article button{background:none;color:#056753;text-decoration:underline;padding:8px 0;text-align:left;font-size:14px}
label,small{font-size:14px}#message{font-weight:600}footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
@media(max-width:640px){article{grid-template-columns:1fr 1fr}article label:first-of-type{grid-column:1/-1}}
</style>
<main><header>VIPA / MARKETPLACE SCOUT</header>
<h1>${escape(options.query)}</h1>
<p>Revisa los filtros en Facebook${options.location ? " para " + escape(options.location) : ""}${options.max_price_clp ? " con un máximo de $" + options.max_price_clp.toLocaleString("es-CL") + " CLP" : ""}. Selecciona y copia los avisos que quieras comparar.</p>
<a href="${escape(url)}" target="_blank" rel="noopener noreferrer">Buscar en Marketplace ↗</a>
<section id="editor"><label for="paste"><b>Pega los avisos aquí</b> · hasta 50</label>
<textarea id="paste" placeholder="Pega la selección de Facebook o un enlace /marketplace/item/…"></textarea>
<small>Si faltan datos, completa el título, la comuna y el precio en pesos chilenos. Quita los avisos que no quieras compartir.</small>
<div id="items"></div></section>
<p id="message" role="status"></p>
<footer><button id="confirm" disabled>Compartir con Claude</button><small id="hint">Solo se comparten los campos revisados y el ID de cada aviso. La sesión dura 15 minutos.</small></footer>
</main><script nonce="${nonce}">${SCOUT_BROWSER}</script></html>`;
}
