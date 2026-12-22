---
name: mangiar-carta
description: Cartas (menús QR) de Mangiar v2 — listado de cartas, editor visual con drag and drop de grupos/productos/textos, QR y endpoints públicos que consume la web. Usar al tocar /menu (Carta/Menú), el editor de cartas, los modelos Menu/MenuSection/MenuItem, o los endpoints /menus y /public/restaurants/:slug/menus.
---

# Mangiar v2 — Cartas (QR)

Cada restaurante arma varias **cartas** (ej. "Carta principal", "Delivery", "Desayunos"). Cada una tiene nombre, estado (Activa/Inactiva) y **tipo de precio** (`PriceType`: Mesa / Para llevar / Delivery): la carta muestra ese precio de cada producto. Está organizada en **grupos** que pueden mezclar productos de cualquier categoría, más **bloques de texto** (aclaraciones). El comensal la ve escaneando el QR, en la web pública (`apps/web`, ver `mangiar-web`). Es CORE, sin módulo propio.

## Mapa de archivos

- **Prisma**: `Menu` (`slug` + `@@unique([restaurantId, slug])`), `MenuSection` (= grupo), `MenuItem` (`type: MenuItemType` = `PRODUCT` | `TEXT`; `productId`/`product` solo en PRODUCT, `text` solo en TEXT). `MenuItem.product` es `onDelete: Cascade`: borrar un producto lo saca de las cartas en vez de fallar por FK. `MenuItemGroup` (un tercer nivel que nunca se usó) se borró. `priceOverride`/`nameOverride`/`descOverride`/`isAvailable` y `availableDays`/`startTime`/`endTime` siguen en el schema sin UI (el endpoint público ya respeta los overrides y `isAvailable`).
- **Shared**: `packages/shared/src/schemas/menus.schema.ts` (`saveMenuSchema` con unión discriminada por `type`, tipos `MenuListItem`/`MenuDetail`/`PublicMenu`/`PublicMenuEntry`, `MENU_TEXT_MAX_LENGTH`); enum `MenuItemType`; `AuditAction.MENU_CREATED/UPDATED/DELETED`.
- **Backend**: `apps/api/src/modules/menus/` — `menus.controller.ts` (autenticado), `public-menus.controller.ts` (sin login), `menus.service.ts`, `dto/`.
- **Frontend**: `apps/app/src/routes/_app/menu/index.tsx` (listado + SidePanel con QR), `apps/app/src/routes/_app/menu/$menuId/edit.tsx` (editor), `apps/app/src/components/menu/` (`MenuEditor.tsx` = DnD, `ProductPickerPanel.tsx`, `MenuQrCode.tsx`, `MenuStatusBadge.tsx`, `editor-types.ts`).

## Decisiones y convenciones

- **Permisos**: lectura (`GET /menus`, `GET /menus/:id`) para cualquier rol; `POST`/`PUT`/`DELETE` solo `ADMIN`/`MANAGER` (`@Roles` por método). En la UI, un camarero ve la tabla y el panel con el QR, pero no los botones "+ Carta"/"Editar"/"Eliminar"; la ruta del editor tiene `<RoleGuard ADMIN+MANAGER>`.
- **El slug se fija al crear la carta y nunca cambia**, ni al renombrarla (mismo criterio que `username`): es parte de la URL impresa en los QR (`<PUBLIC_WEB_URL>/<restaurant.slug>/carta/<menu.slug>`). `MenusService.uniqueSlug()` agrega `-2`, `-3`… si ya existe en el restaurante. Borrar una carta rompe su QR impreso, y el mensaje de confirmación lo avisa.
- **La URL del QR la arma la API** (`publicUrl`, con la env `PUBLIC_WEB_URL`), nunca el frontend con `window.location`: en Electron el origen es `app://mangiar`. `MenuQrCode` genera el SVG con la librería `qrcode`, más "Descargar QR" (PNG de 1024 px), "Copiar link" y "Abrir" (usa `window.electron.shell.openExternal` si existe).
- **Guardar = reemplazo completo** (`PUT /menus/:id` con metadatos + todos los grupos e items): en una transacción se actualiza la carta, se borran todas sus secciones (cascade a items) y se recrean con `sortOrder` = índice. Es el mismo criterio que `ProductPrice`. Valida que todos los `productId` sean del restaurante y que no haya un producto repetido en el mismo grupo (sí puede estar en dos grupos distintos). Audita `MENU_UPDATED` con un snapshot antes/después (nombre, tipo, estado, cantidades).
- **`itemCount` cuenta solo productos** (`_count` filtrado por `type: "PRODUCT"`), no bloques de texto.
- **Endpoint público** (`GET /public/restaurants/:slug/menus[/:menuSlug]`, `@Throttle` 120/min por IP): solo cartas activas. Saca productos inactivos, productos **sin precio para el `priceType` de la carta** y grupos sin ningún producto visible (aunque tengan textos). Una carta inactiva o un slug que no existe → 404.
- **Crear una carta** es un form inline arriba de la tabla (nombre + tipo de precio) que redirige directo al editor, sin dejarla vacía en la tabla.

## Editor visual (`MenuEditor.tsx`)

- **Estado local** (`MenuDraft`) inicializado una vez desde `GET /menus/:id`; `baseline` = último guardado. "Cambios sin guardar" compara `draftToPayload()`, que ignora las keys locales de DnD. "Descartar cambios" vuelve al baseline. `useBlocker({ withResolver: true })` muestra una barra inline "¿Salir sin guardar?", no un `window.confirm`.
- **dnd-kit** (`@dnd-kit/core` + `sortable` + `modifiers`):
  - Ids con prefijo: `group:<key>`, `item:<key>` y `list:<key>` (el droppable de la lista de cada grupo, para poder soltar en un grupo vacío).
  - **Se arrastra solo desde la manija** (`setActivatorNodeRef` + `touch-action: none`, 40×40), así un input o textarea nunca inicia un drag.
  - Sensores: `PointerSensor` (`distance: 5`), `TouchSensor` (`delay: 200, tolerance: 5`, así en el celular deslizar sigue scrolleando) y `KeyboardSensor` (anuncios en español).
  - `collisionDetection` propio filtra por tipo: un grupo solo colisiona con grupos; un item con items o con la lista de un grupo **vacío**. Sin ese filtro, arrastrar un grupo "caía" dentro de otro.
  - **Multi-container**: mover un item a OTRO grupo se resuelve en `onDragOver`; reordenar dentro del mismo grupo, en `onDragEnd`. Si el destino ya tiene ese producto, no se mueve. `onDragCancel` restaura el snapshot.
  - `draftRef` se actualiza en `useLayoutEffect` (patrón latest-ref, igual que `SidePanel`), no durante el render.
- **Bloques de texto**: "Agregar texto" en cada grupo. Son items `TEXT` con un `<textarea>` (máx. `MENU_TEXT_MAX_LENGTH`) y se arrastran igual que los productos (pedido explícito del usuario). Un texto vacío bloquea "Guardar".
- **Confirmaciones**: "Eliminar grupo" con productos/textos pide confirmación inline. Quitar un producto o texto (X) **no** pide confirmación porque solo cambia el borrador sin guardar, que "Descartar cambios" deshace.
- `ProductPickerPanel` (SidePanel): búsqueda + filtro por categoría + checkboxes múltiples; los productos que ya están en ese grupo aparecen marcados y deshabilitados. Un producto sin precio para el tipo de la carta lleva un badge "Sin precio X" (en el editor y en el picker): no se va a ver en la carta pública.

## Limitaciones conocidas

- Sin UI para `priceOverride`/`nameOverride`/`descOverride`/`isAvailable` ni para los horarios de la carta (`availableDays`/`startTime`/`endTime`).
- `DeliveryConfig.menuId` y `HomePageLink.menuId` (modelos viejos) siguen sin conectar con estas cartas.
- No hay vista previa embebida en el editor: "Ver carta pública" abre la web real.
