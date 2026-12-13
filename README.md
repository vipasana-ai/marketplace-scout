# Marketplace Scout

Extensión para Claude que busca en Facebook Marketplace con **tu propia sesión de Facebook en Google Chrome**, en macOS. Es el [facebook-marketplace-mcp de jdcodes1](https://github.com/jdcodes1/facebook-marketplace-mcp) con sus siete herramientas tal cual, empaquetado para instalar en un clic, con correcciones y con herramientas de comparación de precios encima.

## Instalación

1. Ten Google Chrome con tu sesión de Facebook iniciada.
2. Descarga [`marketplace-scout.mcpb`](https://github.com/vipasana-ai/marketplace-scout/releases/latest/download/marketplace-scout.mcpb).
3. En Claude Desktop: Configuración → Extensiones → Configuración avanzada → Instalar extensión, y elige el archivo. Si tu sesión de Facebook está en otro perfil de Chrome, pon su carpeta (`Profile 1`, …) en la configuración de la extensión.
4. La primera búsqueda pide permiso al llavero de macOS para «Chrome Safe Storage»: acepta. Así lee tu sesión de Facebook.

Prueba: «Búscame una Pioneer DDJ-400 a 10 km de Las Condes por menos de $300.000 y compara las mejores».

## Herramientas

Del MCP original:

- `search_listings`: busca por texto, coordenadas, radio en km, precio y categoría.
- `get_listing`: la ficha completa: precio, precio anterior si lo bajó, estado, descripción, fotos y vendedor.
- `search_location`: convierte una comuna o ciudad en coordenadas para buscar.
- `monitor_search`, `check_monitors`, `list_monitors`, `delete_monitor`: búsquedas guardadas que avisan de avisos nuevos.

Agregadas por Scout:

- `compare_listings`: compara avisos por ID, del más barato al más caro.
- `get_price_stats`: mínimo, mediana y máximo de avisos comparables, sin precios de relleno como $1.
- `save_listings`, `list_saved`, `set_favorite`, `get_price_history`: guarda avisos y registra cada cambio de precio cuando vuelven a aparecer.

## Qué corrige respecto del original

- La búsqueda usa la consulta actual de Facebook y falla con un error claro si Facebook la cambia, en vez de responder «no hay resultados».
- El precio de la ficha sale del aviso mismo. El original tomaba el primer precio de la página, que a veces era el de un aviso recomendado.
- Lee las cookies con el `sqlite3` de macOS, sin módulos nativos, para que el instalador funcione en cualquier Mac.

## Privacidad y límites

Todo corre en tu computador. Scout lee las cookies de Facebook de tu Chrome para hacer las consultas como tú; no las guarda ni las envía a otro lugar que Facebook. Los monitores quedan en `~/.fb-marketplace` y los avisos guardados en `~/.marketplace-scout`.

Usa la API interna de Facebook, que no es oficial: puede cambiar sin aviso, y Meta no permite la recopilación automatizada ([su política](https://about.fb.com/news/2021/04/how-we-combat-scraping/)). Scout hace como máximo 3 consultas por minuto.

## Desarrollo

Node 22 y npm: `npm ci` y `npm test`. Con tu sesión de Facebook en Chrome, `SCOUT_TEST_LIVE=1 npm test` hace una búsqueda real desde el paquete. El build genera `marketplace-scout.mcpb` y `dist/server.cjs`; para otros clientes MCP (Claude Code, Cursor) ejecuta `node dist/server.cjs` por stdio.
