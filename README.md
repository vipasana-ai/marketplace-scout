# Marketplace Scout

Extensión local de VIPA para comparar avisos de Facebook Marketplace en pesos chilenos. Versión preliminar. Requiere que tú elijas y copies los avisos en el navegador. No hace búsquedas automáticas en segundo plano ni envía mensajes.

## Instalar en Claude Desktop

1. Descarga el [instalador de la versión 0.2.0](https://github.com/vipasana-ai/marketplace-scout/releases/download/v0.2.0/marketplace-scout.mcpb) desde el repositorio privado.
2. Abre Configuración → Extensiones → Configuración avanzada → Instalar extensión y selecciona el archivo. Es una compilación interna sin firma. Si tu organización restringe extensiones locales, consulta al administrador.
3. Pídele a Claude «Usa Marketplace Scout para comparar bicicletas en Santiago de hasta $300.000».

## Elegir y comparar

1. Abre el enlace privado que devuelve Scout en el mismo computador. Si Claude no permite abrirlo, copia la dirección completa en el navegador. No lo compartas. Mantén Claude abierto.
2. Pulsa **Buscar en Marketplace**. Inicia sesión solo en Facebook si te lo pide. Revisa ubicación, radio, moneda y presupuesto en Facebook. La comuna que pediste aparece como recordatorio. Facebook decide qué filtros aplica.
3. Selecciona y copia varias tarjetas de avisos. Vuelve a Scout y pega la selección. Si el navegador no conserva los enlaces, copia la dirección directa de cada aviso desde la barra del navegador. Los enlaces cortos de compartir no sirven.
4. Revisa los datos sugeridos, completa los campos vacíos y quita lo que sobre. Pulsa **Compartir con Claude**.
5. Vuelve al chat y escribe «Compara los avisos que compartí y calcula la mediana». Si quieres conservar algún precio, pide que guarde ese aviso.

La selección admite hasta 50 avisos por búsqueda. Caduca 15 minutos después de crearla o al cerrarse el proceso MCP. Si se pierde, inicia una búsqueda nueva. Las respuestas que ya llegaron al chat siguen sujetas a la configuración de Claude.

## Herramientas

- `search_listings` prepara la página local y el enlace a Facebook. `search_results` lee la selección confirmada con su identificador de búsqueda.
- `get_listing` devuelve un aviso seleccionado o guardado y permite detectar cambios frente al último precio local.
- `compare_listings` ordena por precio. `get_price_stats` excluye precios menores a $1.000 y calcula la mediana entre avisos distintos. Selecciona modelos equivalentes. Son precios pedidos, no ventas.
- `import_listings` guarda los avisos que elijas. `list_listings` filtra el catálogo. `set_favorite` marca o desmarca un aviso. `get_price_history` muestra cambios desde la primera importación.

## Datos y cambios desde 0.1

La versión 0.2 reemplaza el proveedor externo y la búsqueda por coordenadas por una selección manual en el navegador. Ya no lee SCOUT_PROVIDER ni ejecuta un segundo MCP. El catálogo de 0.1 se conserva. Si necesitas la integración anterior, sigue disponible en la [versión 0.1](https://github.com/vipasana-ai/marketplace-scout/releases/tag/v0.1.0).

Scout escucha temporalmente solo en 127.0.0.1. La página procesa el pegado localmente y envía al servidor local el ID, título, comuna y precio cuando confirmas. Verifica que ningún campo incluya información privada. Scout no solicita cookies ni accede al perfil del navegador. Claude recibe las respuestas de las herramientas que ejecuta.

El catálogo se guarda sin cifrar en ~/.marketplace-scout/items. Para borrar datos, cierra la extensión y elimina los archivos correspondientes de esa carpeta. Evita importaciones simultáneas sobre el mismo ID.

## Desarrollo

Con Node 22 y npm, ejecuta `npm ci` y `npm test`. Con Chrome instalado, `SCOUT_TEST_CHROME=1 npm test` incluye la prueba de pegado y envío en un perfil temporal con datos ficticios. El build genera marketplace-scout.mcpb y dist/server.cjs. Para otros clientes MCP usa Node con la ruta absoluta del segundo archivo por stdio.

Antes de distribuir revisa el historial y el paquete descomprimido. No incluyas sesiones, capturas ni avisos reales.
