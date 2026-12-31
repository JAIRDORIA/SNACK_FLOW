# SnackFlow — Contexto técnico

Documento de traspaso para continuar el desarrollo en otra conversación. Proyecto de Jair Doria para el negocio **Delis**. Backend Flask + MySQL (MySQLdb, sin ORM, por cursores), frontend React + Vite con Zustand (un store por módulo) y una capa `api/*.js` sobre una instancia de axios. BD en Clever Cloud (Montreal), backend en Render (`snackflow-api.onrender.com`). Autenticación por JWT, usuario guardado en `localStorage` (no hay store de auth).

---

## 1. Lógica de cortes

- Tabla `cortes`: `id, numero, fecha_inicio, saldo_inicial, estado` (`'futuro' | 'abierto' | 'cerrado'`).
- Solo puede haber **un corte `abierto`** a la vez. Se busca con `SELECT ... WHERE estado='abierto' LIMIT 1`.
- Ventas, compras, préstamos, abonos y `movimientos_caja` se asocian a un `corte_id`.
- Un préstamo (y cada abono a un préstamo) se asocia automáticamente al corte **abierto en ese momento** — no lo manda el frontend.
- Las ventas se pueden asignar a un corte **futuro**. Mientras ese corte no esté abierto, sus abonos se suman a `cortes.saldo_inicial` en vez de insertarse en `movimientos_caja`.
- `movimientos_caja` es el libro mayor de caja: `tipo` (`ingreso`/`egreso`), `concepto`, `monto`, `medio_pago`, `corte_id`, `referencia_id`.
- `balance_corte_actual()` calcula: `total_ventas`, `total_compras`, `dinero_caja` (ingresos-egresos de `movimientos_caja`), `dinero_caja_real` (incluye `saldo_inicial`, excluye abonos de ventas futuras), `total_efectivo`/`total_transferencia` (calculado desde `abonos`−`compras` por `medio_pago`, **no** directamente desde `movimientos_caja` — hubo que sumarle a mano el neto de `prestamo`/`pago_prestamo` porque los préstamos no pasan por `abonos`/`compras`), `saldo_pendiente_ventas`, `saldo_pendiente_anteriores`.
- Historial de cortes: al exportar/ver detalle de un corte hay que traer **todas** las páginas de ventas/compras (se corrigió un bug donde se limitaba a 100 registros).

## 2. Zona horaria

- Todo se guarda en **UTC** en la base de datos (`MYSQL_INIT_COMMAND` ya no fuerza `-05:00`).
- La conversión a hora Colombia (`America/Bogota`) se hace **solo en la capa de presentación** (frontend) o explícitamente con `zoneinfo` cuando el backend necesita saber "qué es hoy en Colombia" (ej. `pedidos_cocina_service.py`).
- Hubo un bug de doble conversión (se guardaba ya en hora Colombia pero se interpretaba como UTC al mostrar) — ya resuelto.
- **Edición de la hora de entrega (2026-12-07):** `GET /ventas/<id>/detalle` devuelve `fecha_entrega` en UTC y `POST /ventas/` interpreta la hora enviada como Bogota, pero `PUT /ventas/<id>` guarda la cadena tal cual (no convierte). `useEditarVentaStore` ahora hace UTC→Bogota al llenar los inputs y Bogota→UTC antes del `PUT`; sin eso la hora editada quedaba 5 h antes al mostrarla.

## 3. Inventario: bandejas + unidades sueltas

- Tabla `inventario`: `producto_id, stock_actual` (bandejas, puede ser negativo), `unidades_sueltas` (puede ser negativo), `stock_minimo`.
- `productos.unidades_por_bandeja` define la conversión.
- Fórmula estándar (se usa en todos lados: ventas, combos, producción, edición manual):
  ```
  total_unidades = stock_actual * unidades_por_bandeja + unidades_sueltas
  nuevas_bandejas = int(total_unidades / unidades_por_bandeja)   # trunca hacia 0, no floor
  nuevas_sueltas  = total_unidades - nuevas_bandejas * unidades_por_bandeja
  ```
- El descuento **no ocurre al crear la venta**, ocurre cuando `ventas.estado` pasa a `entregada` (acción del admin, `PUT /ventas/<id>`), vía `descontar_inventario_venta`.
- Productos simples: se descuentan bandejas directo (`stock_actual -= cantidad`), sin tocar `unidades_sueltas`.
- Combos: se descuenta en **unidades**, no en bandejas, usando la fórmula de arriba.
- Anular una venta revierte: trigger `trg_venta_anular` para productos simples, `revertir_inventario_detalle` + `_sumar_inventario` (Python) para combos.
- Edición manual de cantidades (`ModalEditarCantidades`, `cntActualizarCantidades`) normaliza con la misma fórmula y registra en `auditoria` (`datos_anteriores`/`datos_nuevos` en JSON).
- **Valor del inventario (2026-11-08):** `GET /inventarios/valor` devuelve `{ valor_detal, valor_mayor }` (COP, floats) calculado a **precio de venta por bandejas completas**, ignorando stock negativo e incluyendo solo productos activos, sin combos. `Inventario.jsx` lo muestra en dos `KpiCard` arriba del listado; es global (no depende de página ni búsqueda) y se refresca tras editar cantidades o registrar producción.

## 4. Combos (catálogo vs. personalizados)

- `venta_detalle`: `producto_id` (NULL si es combo), `es_combo`, `combo_id`, `combo_productos` (JSON, solo si el combo fue **personalizado** en el momento de la venta).
- **Combo de catálogo**: `combo_id` con valor, `combo_productos = NULL`. Su composición vive en `combo_detalle` (`combo_id, producto_id, cantidad_unidades`).
- **Combo personalizado**: `combo_id = NULL`, `combo_productos` tiene el JSON `[{producto_id, cantidad_unidades}, ...]`.
- `descontar_inventario_venta` decide cuál de los dos casos usar mirando si `combo_productos` viene o no.

### Bug corregido recientemente
`actualizar_detalle_venta` (edición de una venta pendiente) borraba y reinsertaba `venta_detalle` **sin** `combo_productos`. Cualquier edición de una venta con combo personalizado (aunque fuera de otra línea) borraba su composición sin error visible — el panel de cocina lo mostraba vacío y el inventario no se descontaba bien.
**Ya corregido en backend:** `obtener_venta_detalle` devuelve `combo_productos` parseado; `actualizar_detalle_venta` lo persiste si `item["productos"]` viene; el controller valida su forma; `useEditarVentaStore.js` ya lo carga y lo reenvía.
**Resuelto en frontend:** `EditarVentaModal.jsx` ya permite **ver y editar la composición** de un combo (de catálogo o personalizado), replicando la UI de `nuevaVentaModal.jsx`:
- Botón por fila de combo que abre un sub-modal de composición (producto + `cantidad_unidades`, agregar/eliminar filas). No incluye campo de precio: el precio se sigue editando en la tabla principal (`precio_unitario`).
- Chip "Catálogo" / "Personalizado" junto al nombre del combo (según `productos` sea `null` o un array).
- Regla: si el combo de catálogo **no** se modifica (o la composición editada equivale a la del catálogo), se queda como catálogo (`combo_id` con valor, sin `productos`). Si la composición cambia, pasa a **personalizado** (`combo_id = null` + `productos`) y eso es lo que se descuenta del inventario. Nunca se envía `combo_id` junto con `productos`.
- La lógica vive en una acción del store (`actualizarComposicionCombo(index, productos | null)` en `useEditarVentaStore.js`); `guardarCambios` mantiene el mismo contrato de `PUT /ventas/<id>/detalle`.
- Los nombres de los productos de `combo_productos` se resuelven con la lista `productos` de `useNuevaVentaStore` (el JSON solo trae `producto_id` y `cantidad_unidades`).
- `nuevaVentaModal.jsx`: en "editar productos del combo" cada fila tiene un botón ✕ para quitar el producto de la copia local (`productosEditados`); no toca el catálogo (`combos`). Si se quitan todos, no se puede confirmar (mínimo un producto).
**A verificar:** que el botón de editar (lápiz) en `Ventas.jsx` solo se muestre en ventas `pendiente`. Editar la composición de una venta ya `entregada` no revertiría ni reajustaría el inventario ya descontado.

## 5. Préstamos a clientes (v2, con abonos parciales)

- Tabla `prestamos`: `monto, total_abonado, saldo_pendiente, medio_pago` (con el que se prestó), `medio_pago_pago` (medio del último abono), `estado` (`pendiente`/`pagado`), `observacion`, `fecha`, `fecha_pago`, `usuario_pago_id`.
- Tabla `pagos_prestamos`: historial de cada abono individual (igual patrón que `abonos` para ventas).
- `movimientos_caja.concepto` incluye `'prestamo'` (egreso al prestar) y `'pago_prestamo'` (ingreso al abonar).
- Disponibilidad de caja para prestar se calcula sumando ingresos−egresos de `movimientos_caja` por `corte_id` + `medio_pago` (fuente única de verdad, no duplica lógica del balance).
- Un abono a préstamo se asocia al corte **abierto en el momento del abono**, no al corte original del préstamo (igual que los abonos de venta).
- Endpoints: `POST/GET /prestamos`, `GET/POST /prestamos/<id>/abonos`.
- **Desde 2026-11-03** `GET /prestamos/` devuelve `{ datos, total, pagina, limite, total_paginas }` (antes era un array) y acepta `pagina`, `limite` (1-100, por defecto 20), `q` (cliente/observación/id), `estado` (`pendiente`/`pagado`) y `cliente_id`. El frontend lee `res.data.datos`; para “todos los pendientes de un cliente” se usa `cliente_id` + `estado=pendiente`.

## 6. Autenticación y roles

- `usuarios.rol`: `enum('admin','cajero','cocina')`.
- Solo el admin principal (`id == 1`) puede crear usuarios nuevos.
- **Cambio de diseño clave:** `token_requerido` ahora **rechaza al rol `cocina` con 403 por defecto**. Así, todas las rutas existentes quedan cerradas para cocina sin tener que tocarlas una por una.
- `token_requerido_cocina` + `rol_requerido(['cocina','admin'])` son los únicos decoradores que sí dejan pasar a `cocina` — solo se usan en las rutas del panel de pedidos.
- Frontend: `RutaProtegida` en `App.jsx` acepta `rolesPermitidos` y redirige según el rol; el login redirige a `/cocina` o `/` según `res.data.usuario.rol`. La ruta `/cocina` acepta `['cocina', 'admin']`: el admin entra desde el ítem **Cocina** del sidebar (sección Operaciones) y vuelve con el botón **"Volver al panel"** sin cerrar sesión.
- El objeto `usuario` vive en `localStorage`, no en un store. Patrón usado en todo el código nuevo: `JSON.parse(localStorage.getItem('usuario') || 'null')?.id`.
- Claves de sesión en `localStorage`: **`access_token`** (JWT) y **`usuario`** (JSON con `id`, `nombre`, `rol`). Cualquier código que cierre sesión debe borrar exactamente esas dos claves.
- `Login.jsx`: si ya hay `access_token`, redirige según el rol (`cocina` → `/cocina`, resto → `/`) usando `replace`. Por eso entrar a `/login` con sesión iniciada no muestra el formulario: hay que cerrar sesión o borrar el `localStorage`.
- `api/axios.js`: el interceptor de respuesta ante un **401** limpia la sesión y manda a `/login`, **excepto** en `/auth/login` (ahí el 401 significa credenciales incorrectas y debe mostrarse el mensaje). El **403** no cierra sesión (es permiso denegado, como el de `cocina` en rutas del admin).
- **Inactividad:** `useInactivityTimer()` en `RutaProtegida` recibe `activo`; se desactiva para `cocina`, `produccion` y cuando la ruta es `/cocina` (así el admin tampoco pierde la sesión mientras usa el panel de cocina).
- **Pendiente:**
  - Confirmar cuánto dura el JWT en el backend (si es de 1 hora, un turno completo de cocina lo vencería a la mitad aunque el temporizador esté desactivado, y el interceptor de 401 cerraría la sesión). Opciones: token más largo solo para el rol `cocina`, o refresh token.

## 7. Panel de Pedidos (cocina) — construido

Pantalla completamente separada del admin (ruta `/cocina`), sin sidebar ni módulos de SnackFlow visibles. Diseño de referencia provisto por el cliente en Figma (header oscuro con fecha/usuario/contadores, grilla de tarjetas, combo expandible, botón "Entregar" grande).

### Decisión de negocio importante (cambió a mitad del desarrollo)
Marcar "Entregar" desde el panel de cocina **no** descuenta inventario ni cambia `ventas.estado`. Solo dos columnas nuevas en `ventas`: `entregada_cocina_at`, `entregada_cocina_por`. El admin sigue siendo quien confirma de verdad (`PUT /ventas/<id>` con `estado=entregada`), exactamente como ya funcionaba — el descuento de inventario no se tocó.

### Backend (operativo, probado con datos reales)
- `GET /pedidos-cocina/` — pedidos pendientes del día (por `fecha_entrega` en hora Colombia), con detalle de productos/combos anidado. Por cada pedido devuelve además **celular**, **dirección** y **`saldo_pendiente`**. No expone precios por producto ni otros datos de dinero.
- `PUT /pedidos-cocina/<id>/entregar` — marca `entregada_cocina_at`. Protegido contra doble marcado con el propio `WHERE` del `UPDATE` (condición de carrera entre dos tablets).
- `GET /pedidos-cocina/por-confirmar` — para el admin: ventas que cocina ya entregó y el admin no ha confirmado. Alimenta el aviso "la venta {id} fue entregada en cocina".
- Acceso: solo `token_requerido_cocina` + `rol_requerido(['cocina','admin'])`; el resto de rutas del sistema rechaza a `cocina` con 403.

### Frontend (construido)
- **Archivos:** `src/pages/pedidos/panelcocina.jsx` (pantalla), `src/store/Usepedidoscocinastore.js` (estado, acción de entregar y polling/auto-refresco), `src/api/pedidoscocinaapi.js` (GET pedidos, PUT entregar).
- **Ruta:** `/cocina` en `App.jsx`, envuelta en `RutaProtegida rolesPermitidos={['cocina', 'admin']}` y **sin** `Layout`. El login redirige al rol `cocina` a esta ruta; un `cocina` que intente entrar a `/` es devuelto a `/cocina`. El admin entra desde el ítem **Cocina** del sidebar (`src/components/sidebar.jsx`, sección Operaciones) y ve el panel completo (incluido "Entregar").
- **Estilos:** solo Tailwind, sin archivos CSS aparte.
- **Datos que muestra por pedido:** código (es el `id` del backend), celular, dirección (o el badge **"Recoge en el local"** cuando `pedido.recoge_en_local` es `true`) y `saldo_pendiente` (el mismo valor en la card y en el modal; sin precios por producto), junto con el detalle de productos/combos.
- **Header:** chip con el texto "Cocina" y botón **"Cerrar sesión"** accesible sin sidebar. `cerrarSesion` borra `access_token` y `usuario` y navega a `/login` con `replace`. Si el usuario es `admin`, además se muestra **"Volver al panel"** (`navigate('/')`) para regresar sin cerrar sesión.

### Pendiente del panel
- Confirmar la duración del JWT para turnos largos (ver sección 6).


### Aviso "por confirmar" en Ventas.jsx (admin) — resuelto
- Consume `GET /pedidos-cocina/por-confirmar` (array con `id` de la venta, `nombre_cliente`, `entregada_cocina_at` en UTC y `hora_local` ya en hora Colombia). Función `getPedidosPorConfirmar` en `api/pedidoscocinaapi.js` y store propio (`usePorConfirmarStore.js`), independiente de la lista `ventas` (que está paginada a 20 y filtrada por corte).
- **Banner** entre el header de Ventas y las KPI cards, solo si hay pedidos por confirmar: hasta 3 ítems con "Ver todos", y un botón "Confirmar" por ítem que reutiliza el modal de entrega existente (`setEntregarId`), sin tocar la lógica de `PUT /ventas/<id>` ni el descuento de inventario.
- **Chip** "En cocina · {hora_local}" junto al badge de Estado en la fila de cada venta que cocina ya entregó.
- Refresco silencioso cada ~30 s (pausado con `document.hidden`) y tras entregar o anular una venta.
- Si la petición falla (por ejemplo 403), el aviso simplemente no se muestra: no hay alertas ni cierre de sesión.
- **Botón "i" en el listado por confirmar (2026-12-08):** cada fila del modal tiene además un botón de detalle que llama `verDetalle(p.id)` (el `id` del endpoint es el de la venta) **sin cerrar el listado**. Orden de apilado: listado `z-[55]`, detalle `z-[70]`, comprobante `z-[75]`, abono `z-[80]`.
- **A decidir:** según la regla de acceso, `/pedidos-cocina/*` solo deja pasar a `cocina` y `admin`. Si el rol `cajero` también debe ver el aviso, hay que abrirle `GET /pedidos-cocina/por-confirmar` en el backend.

### Pagar / abonar desde el detalle de venta (2026-12-08)
- El footer del modal de detalle (`Ventas.jsx`) muestra **Pagar / Abonar** cuando `estado !== 'anulada'` y `saldo_pendiente > 0` (si ya está pagada, un chip "Pagada"). Abre `NuevoAbonoModal` con la prop `ventaFija` y `capaClase="z-[80]"`.
- `ventaFija` = `{ id_venta, nombre_cliente, total, saldo_pendiente, valor_domicilio, productos_pendiente, domicilio_pendiente, estado }` (todo viene de `GET /ventas/<id>/detalle`, sin cálculos nuevos). En ese modo se omite la búsqueda de cliente y se precargan **productos y domicilio pendientes** (bajarlos = abono parcial).
- Tras registrar: se refresca el detalle (sigue abierto), la fila de la tabla (`fetchVentas` silencioso), el KPI de ingresos del corte y se invalida la caché de medio de pago de esa venta (`useAbonoStore.invalidarVenta`).
- **Corte:** el abono exige `corte_id`. Sin corte abierto (`/cortes/balance` responde 404) el modal avisa y deshabilita el botón; ya no revienta con `balance.corte_id`.
- **Fecha del abono:** se envía la fecha de HOY en `America/Bogota` (`DD/MM/YYYY`). Antes se usaba la fecha UTC, que desde las 19:00 locales ya es la del día siguiente.
- Fallo parcial (productos OK, domicilio falla): en modo `ventaFija` la recarga se hace con `GET /ventas/<id>/detalle` (no hay `clienteSeleccionado`).
- **Medio de pago sin preselección:** el modal arranca con `{ medio_pago: '', medio_pago_id: null }` en productos y domicilio; el cajero debe elegir. Con monto > 0 y sin medio se bloquea con "Debes seleccionar un medio de pago" (`medioPagoValido` ya devuelve `false` para vacío, igual que en Nueva venta). Aplica también al modal del módulo Abonos (mismo componente).
- **El domicilio hereda el medio de productos:** el `onChange` del selector de productos copia método y cuenta al selector de domicilio; luego el usuario puede cambiarlo.

### Modal "Detalle de venta" (`Ventas.jsx`) — rediseño 2026-12-08
- **Header:** rótulo "Detalle de venta" + `#NNN` en `h2` (el `h2` agrupa rótulo, número y chip de estado para que el diálogo tenga nombre accesible), chip de estado y segunda línea con cliente + dirección de entrega. La X de 44×44 es el único cierre visible.
- **Footer (grande, `px-5 py-4`, `safe-bottom`):** a la izquierda chip de saldo (`Saldo: $X` / `Venta pagada`) y la fecha de entrega; a la derecha las acciones con `min-h-[44px]` y `gap-2.5`: **Entregar** (solo `pendiente`, outlined emerald → abre el modal de confirmación), **Pagar / Abonar** (filled emerald, solo si hay saldo y no está anulada) y **Ver comprobante**. Ya **no** existe el botón "Cerrar" del pie.
- **Cuerpo:** `p-5`, tarjetas de Total/Abonado/Saldo en `grid-cols-1 sm:grid-cols-3`.
- **Escape** cierra el detalle, salvo que haya un modal encima (pago `z-[80]`, comprobante `z-[75]`, confirmar entrega `z-[85]`).
- **Entregar desde el detalle:** reutiliza `entregarId` y, al confirmar, `entregarVenta` refresca el detalle abierto (`verDetalle`) para que el estado pase a Entregada y el botón desaparezca.
- **Chip "Domicilio pagado al domiciliario" (2026-12-08):** dentro de la tarjeta violeta *Domicilio*, debajo del cobro al cliente (Valor/Pagado/Pendiente) y separado con un divisor, se muestra el bloque **"Pago al domiciliario"** con tres estados: pagado (emerald, `Domicilio pagado al domiciliario`, icono `CircleCheckBig`), parcial (ámbar, `Pagado en parte al domiciliario`) y pendiente (slate, `Domicilio sin pagar al domiciliario`), más una línea `Pagado: $X · Falta: $Y`. Datos: `domicilio_pagado_compra`, `domicilio_pendiente_compra` y `domicilio_compra_completa` de `GET /ventas/<id>/detalle` (¡no confundir con `domicilio_pagado/pendiente`, que es el cobro al **cliente**!). Validaciones: solo se pinta si `valor_domicilio > 0` y el backend envía `domicilio_pagado_compra` (sin dato no se afirma nada); "pagado" usa el flag del backend y, si faltara, se deduce de los montos con 1 centavo de tolerancia; el pendiente se recorta a ≥ 0; si la venta está `anulada` y había pago, el chip pasa a gris con la nota de que la compra del domicilio no se anula. La grilla Productos/Domicilio usa `items-start` para que la tarjeta de productos no quede estirada.

---

## 8. Módulos cotizados, no iniciados

Cotización enviada por **$600.000**, 3 semanas, anticipo 30%:
1. Panel de pedidos (arriba) — $150.000.
2. **Medios de pago personalizados** — $300.000. Reemplazar el `ENUM` fijo (`efectivo/transferencia/otro`) por una tabla `medios_pago` administrable (ej. "Nequi de Miguel"). Toca `ventas`/`abonos`, `compras`, `prestamos`, `pagos_prestamos`, `movimientos_caja`, y obliga a rediseñar el balance para sumar dinámicamente por cada medio configurado. Es el módulo más grande de los tres.
3. **Producción con selección de empleado** — $150.000. Pantalla tipo kiosco (sin contraseña) donde un empleado (entidad nueva, separada de `usuarios`) elige su nombre y registra lo producido. Reutiliza la lógica de bandejas/sueltas que ya existe (`_sumar_inventario`). Falta: tabla `empleados`, CRUD desde admin, la pantalla kiosco, y conectar con `auditoria` (hoy pensada para `usuarios`, no para `empleados`).

## 9. Bugs y patrones a vigilar (aprendizajes de esta conversación)

- **Endpoints con `LIMIT` fijo + filtro en frontend**: varios `getX(pagina, limite)` traían todo con un límite fijo (190-200) y filtraban en el cliente — se rompía al superar el límite. Corregido en clientes, compras, inventario, productos, proveedores y préstamos con parámetro `q`, debounce (~400 ms, reinicia a página 1) y paginación en servidor. **Compras:** `GET /compras/` devuelve además `resumen {cantidad_compras, total_gastado}` global del corte (no depende de `q` ni de la página); se guarda en `useComprasStore.resumen` y alimenta las cards. `q` busca en descripción, proveedor o id exacto.
- **Cursores MySQL sin cerrar**: causó `1226 - max_user_connections exceeded`. Revisar que todo `service` cierre su cursor incluso si hay excepción (no está aplicado con `try/finally` en todos lados todavía).
- **Nombres de campo inconsistentes entre servicios de clientes**: unos devuelven `id`/`nombre`, otros (los que usan los modales de abonos y préstamos) devuelven `ID_Cliente`/`Cli_Nombre` (vía `cliente(...).toDic()`). **Nunca asumir el shape de un objeto sin confirmarlo con un dato real.**
- **`usuario_id` hardcodeado en `1`**: se fue corrigiendo módulo por módulo (ventas, compras, préstamos) reemplazándolo por el id real de `localStorage`. Revisar si queda en algún lado más.
- **`BIGINT UNSIGNED value is out of range`**: pasa cuando SQL crudo suma/resta una columna con signo (`stock_actual`) con una columna `UNSIGNED` (`cantidad`), y el resultado da negativo. MySQL promueve toda la expresión a unsigned. Corregido con `CAST(... AS SIGNED)` en `trg_produccion_insert` y `trg_venta_anular`. **Puede haber más casos sin descubrir** en cualquier trigger/SQL crudo que combine estos dos tipos.
- **Bucle de redirección + pantalla en blanco al cerrar sesión (panel de cocina):** `cerrarSesion` borraba la clave `'token'` en vez de `'access_token'`. El token seguía guardado, `Login` mandaba a `/`, y `RutaProtegida` (sin `usuario`, por tanto sin `rol`) se redirigía a sí misma en bucle, sin error en consola. **Regla:** las claves de sesión son `access_token` y `usuario`. Además, conviene que `RutaProtegida` limpie la sesión y mande a `/login` si hay token pero no hay rol.
- **401 del login vs. sesión vencida:** el interceptor de axios no debe actuar sobre el 401 de `/auth/login`, o se pierde el mensaje "Usuario o contraseña incorrectos".
- **Un 503 puntual en Render** (visto una vez, sin confirmar causa raíz) — sospecha de cold start del plan free o crash loop por conexiones agotadas. No se dio seguimiento cerrado a este incidente.
- **Editar dirección de un pedido:** el backend de la rama `feature/camp_edit_direccion` extiende `PUT /ventas/<id>/detalle` con `direccion_entrega` opcional (trim, máx. 255; `""`/`null` guarda `NULL`, campo ausente conserva la actual). `EditarVentaModal` + `useEditarVentaStore` lo cargan de `GET /ventas/<id>/detalle`, lo envían **siempre** (nunca omitido) y actualizan el estado con el valor normalizado de la respuesta 200. Es solo la dirección del pedido: no modifica `clientes.direccion`.
- **Traductor automático de Chrome rompe React (2026-12-09, rama `fix/desactivar_traduccion_chrome`):** `index.html` declaraba `<html lang="en">` con contenido en español, así que Chrome ofrecía/aplicaba la traducción. El traductor cambia nodos de texto por elementos `<font>` sin que React lo sepa. Síntomas: (1) ErrorBoundary con `Failed to execute 'insertBefore' on 'Node'` (mensaje traducido) en Ventas; (2) en `nuevaVentaModal.jsx` los montos `${valor.toLocaleString("es-CO")}` (dos nodos de texto, "$" y el número) quedaban congelados — p. ej. Subtotal/Total en $0 y Domicilio/Saldo en $1 tras escribir 15000 — porque React actualizaba el nodo original, ya fuera de pantalla; además "Cant" aparecía como "No puedo". **Corrección:** `<html lang="es" translate="no">` + `<meta name="google" content="notranslate" />` en `index.html` (sin tocar componentes ni la forma de renderizar montos). **Regla:** la app no debe traducirse (`lang="es"` + `translate="no"`); no quitar esos atributos ni el meta.

## 10. Estructura de tablas relevantes (nombres exactos usados en el código)

`cortes(id, numero, fecha_inicio, saldo_inicial, estado)` · `ventas(id, cliente_id, corte_id, usuario_id, fecha_venta, fecha_entrega, total, total_abonado, saldo_pendiente, estado, observacion, nombre_cliente, entregada_cocina_at, entregada_cocina_por)` · `venta_detalle(id, venta_id, producto_id, combo_id, nombre_producto, cantidad, precio_unitario, subtotal, es_combo, combo_productos)` · `abonos(id, venta_id, corte_id, usuario_id, monto, fecha, medio_pago, observacion)` · `inventario(id, producto_id, stock_actual, unidades_sueltas, stock_minimo, updated_at)` · `productos(id, nombre, unidades_por_bandeja, ...)` · `combo_detalle(combo_id, producto_id, cantidad_unidades)` · `compras(id, proveedor_id, corte_id, usuario_id, fecha, medio_pago, total, descripcion, eliminada)` · `movimientos_caja(id, corte_id, usuario_id, tipo, concepto, referencia_id, monto, descripcion, medio_pago)` · `prestamos(id, cliente_id, corte_id, usuario_id, monto, total_abonado, saldo_pendiente, medio_pago, medio_pago_pago, estado, observacion, fecha, fecha_pago, usuario_pago_id)` · `pagos_prestamos(id, prestamo_id, corte_id, usuario_id, monto, medio_pago, observacion, fecha)` · `usuarios(id, nombre, username, password_hash, rol, activo, created_at, updated_at)` · `auditoria(id, usuario_id, accion, tabla_afectada, registro_id, descripcion, datos_anteriores, datos_nuevos, fecha)` · `producciones(id, producto_id, cantidad, unidades_sueltas, usuario_id, fecha, observacion)`.

*Actualización 2026-10-23 (domicilio en Nueva venta):* `nuevaVentaModal.jsx` agrega el input opcional "Valor del domicilio" (>= 0, máx. 2 decimales, tope 1.000.000). `useNuevaVentaStore` separa `subtotalProductos()`, `totalDomicilio()` y `totalVenta()` (= productos + domicilio), con `abonoDomicilio` propio (monto + medio de pago) y `valorDomicilio`. El bloque "Pagar domicilio" solo aparece si el domicilio es > 0; si baja, el monto se ajusta/limpia. "Pagar completo" llena productos con el subtotal y el domicilio con su valor. El payload envía `valor_domicilio` (número) y `abonos_iniciales[]` con `es_domicilio: false` para productos y `true` para el domicilio; los topes se validan por tipo. `total = subtotal productos + valor_domicilio`.

*Actualización 2026-10-23 (domicilio en edición y abonos):* `useEditarVentaStore` carga `valor_domicilio`, `domicilio_pagado`, `productos_pagado`; `totalActual()` = productos + domicilio. `guardarCambios()` bloquea domicilio menor a lo pagado y detalle menor a `productos_pagado`, y envía `valor_domicilio` en `PUT /ventas/{id}/detalle` solo si cambió. `NuevoAbonoModal` recibe ventas del listado, deriva `productos_pendiente = saldo_pendiente - domicilio_pendiente`, muestra productos y domicilio por separado con su propio `MedioPagoSelector`, y hace `POST /abonos` secuenciales (productos primero) con `es_domicilio` booleano estricto. Si falla el segundo, conserva el modal abierto, avisa que el primero quedó registrado y recarga la venta.

*Actualización 2026-10-23 (domicilio en lectura):* `Ventas.jsx` agrega chip "Domicilio debe" en la lista, desglose Productos/Domicilio en el detalle, chip "Domicilio" en abonos, y en comprobante/impresión usa `subtotal_productos` + línea Domicilio + `total`. `Abonos.jsx` marca abonos con `es_domicilio` y agrega modal e impresión de recibo (`GET /abonos/{id}/recibo`) con concepto "Abono de domicilio/venta" y pendientes cuando `valor_domicilio > 0`. El comprobante del backend no devuelve `abonos`; el marcador `( domicilio )` queda defensivo.

---

## 11. Paginación y búsqueda en servidor (2026-11-03)

Rama `feature/paginacion_parametroq`, creada desde `origin/main`. Se adaptó el frontend a cuatro listados que ahora paginan/buscan en el backend, sin tocar la lógica de negocio:

| Endpoint | Shape | Params usados | Pantalla / consumidor |
|---|---|---|---|
| `GET /prestamos/` | `{ datos, total, pagina, limite, total_paginas, resumen }` | `pagina`, `limite`, `q`, `estado`, `cliente_id` | `pages/prestamos/prestamos.jsx` + `Useprestamosstore.js` |
| `GET /proveedores/` | `{ exito, datos, total, pagina, limite, total_paginas }` | `pagina`, `limite`, `q` | `pages/proveedores/proveedores.jsx` + `useProveedoresStore.js` |
| `GET /inventarios/` | `{ datos, total, pagina, limite, total_paginas }` | `pagina`, `limite`, `q` (nombre) | `useInventarioStore.js` + `pages/Inventario/Inventario.jsx` |
| `GET /productos/` | `{ datos, total, pagina, limite, total_paginas }` | `pagina`, `limite`, `q` (nombre/descripción) | `ProductsManager.jsx`; catálogo completo con `getTodosLosProductos()` |

- Límite máximo aceptado: 200 en inventario/productos (100 en préstamos/proveedores). Los catálogos que necesitan todos los productos recorren páginas de 200 con `getTodosLosProductos()` (`useNuevaVentaStore`, detalle de `Ventas.jsx`).
- Búsqueda con debounce de 400 ms; cada cambio de `q` reinicia a página 1. Las respuestas viejas se descartan con un contador de secuencia en los stores.
- Los selects/dropdowns de proveedores usan `GET /proveedores/activos` (`proveedoresActivos` en `useProveedoresStore`); `/proveedores/` queda solo para la tabla paginada.
- Los KPI calculados sobre la lista recibida se rotularon “(pág.)”, salvo en préstamos. Allí `GET /prestamos/` devuelve `resumen: { total_prestado, total_abonado, saldo_por_cobrar, pendientes, pagados }`; el store lo guarda en `resumen` (con fallback al valor previo si la respuesta no lo trae) y lo actualiza de forma optimista en `nuevoPrestamo` y `abonar`. La pantalla muestra esos KPI como “Resumen global”, mientras los tabs siguen contando la página y el pie usa `saldoPagina`.

---

## 12. Dashboard — métricas de ventas (2026-11-10)

`Dashboard.jsx` pone `VentasPorDiaSemana` y `VentasDelCorte` en una fila (`grid grid-cols-1 lg:grid-cols-2 gap-6`), debajo de las cards KPI y arriba de las tablas; en móvil se apilan.

**Ventas por día de la semana:** `components/VentasPorDiaSemana.jsx` (barras). Endpoint `GET /ventas/por-dia-semana?semanas=1-8`; `useVentasPorDiaStore` mantiene `semanas`=3, `datos` (`{ dias, mejor_dia }`), `loading`, `error` y descarta respuestas viejas. El filtro muestra “Últimas semanas”; encima de cada barra va el monto con `fmtMonto` y, al hover/focus, el tooltip lo reemplaza por monto + cantidad. Columnas focusables (`tabIndex=0`, `aria-label`); `prefers-reduced-motion` desactiva animaciones.

**Ventas del corte (serie diaria):** `components/VentasDelCorte.jsx` (SVG propio, línea + área) consume `GET /ventas/serie-diaria?modo=corte|dias&dias=30` mediante `getVentasSerieDiaria(modo, dias)` y `useSerieDiariaStore` (`modo`, `datos`, `loading`, `error`, contador de petición). El total de la leyenda sale de `datos.total`, no de `balance.total_ventas`. Viewport de 7 días exactos; el resto se explora con rueda/trackpad, arrastre pointer, touch, snap por día o chevrons de 44×44 en escritorio. Eje Y, rejilla y tooltip fijos; línea/puntos/eje X acompañan el scroll. Abre en el día más reciente al cargar y al cambiar de modo. Teclado: grupo focusable, flechas/Home/End mueven el punto, Enter/Espacio fija, Escape suelta y `aria-live` anuncia el punto activo. 404 se trata como vacío tranquilo (sin error ni cierre de sesión); 400 muestra `mensaje`; skeleton, error con “Reintentar” y serie en cero como línea plana. Animaciones (dibujo de línea, fade del área, stagger y count-up) respetan `prefers-reduced-motion`.


**Productos sin movimiento (2026-11-12):** `components/ProductosSinMovimiento.jsx`; `GET /productos/sin-movimiento?dias=1-365&limite=1-50` (cocina recibe 403) → `{ dias, desde, hasta, limite, total, productos:[{ id, nombre, dias_sin_venta, ultima_venta, nunca_vendido, stock_bandejas, unidades_sueltas, stock_unidades }] }`. Solo productos activos con stock > 0; cuenta venta directa y componentes de combos; excluye ventas anuladas. Store `useSinMovimientoStore` (`dias`=15). Layout del Dashboard: `VentasDelCorte` a ancho completo; debajo `VentasPorDiaSemana` + `ProductosSinMovimiento`.


*Actualización 2026-11-11 (domicilio como dinero de paso):* backend: `total_ventas` del balance, series y métricas = solo productos; la caja (efectivo/transferencias) sigue incluyendo el domicilio. Las compras tienen `categoria` (`insumo`/`domicilio`) y `venta_id` obligatorio si es domicilio; una venta puede tener varias compras de domicilio y se considera pagada cuando `domicilio_compra_completa` es true (suma de compras >= `valor_domicilio`). Pagar el domicilio se hace desde el botón de moto de la fila de la venta (o desde Compras eligiendo categoría Domicilio y la venta). `useBalanceStore.fetchDetalleCorte` (detalle de corte en Balance) ya usa `subtotal_productos ?? total` para ventas, `totalComprasInsumos` (categoria != 'domicilio') y `utilidad = productos - insumos`. `Ventas.jsx` muestra un aviso al anular una venta con compras de domicilio (`datos.compras_domicilio`, `compras_domicilio_total`, `advertencia` de `PUT /ventas/<id>/anulacion`): esas compras no se anulan solas.

*Actualización 2026-12-07 (medios de pago sin default):* en Nueva Venta los abonos iniciales y el pago del domicilio ya no nacen en `efectivo`; `useNuevaVentaStore` los crea con `medio_pago: ''`. `MedioPagoSelector` no resalta ninguna opción sin selección y `medioPagoValido()` la considera inválida. Al registrar se exige medio para cualquier fila de abono existente (aunque el monto sea 0) y para el domicilio si se abona. El medio de la primera fila de abono se replica en el domicilio (incluye `medio_pago_id` si es transferencia) y el domicilio se puede editar aparte.

---

## 13. Robustez en móviles (2026-12-08)

Problemas que aparecían **solo en algunos celulares** (“no se ven los totales abajo” y “al confirmar se pone todo en blanco”) y qué se hizo:

- **Alto real del viewport:** `hooks/useViewportHeight.js` (montado en `App.jsx`) publica `--app-vv-height` y `--app-kb-offset` desde `visualViewport`. En `index.css`, `.app-shell` y `.modal-card` usan `--app-vv-height` (con `vh`/`dvh` como respaldo) en vez de depender de `100vh`/`100dvh`: así la tarjeta nunca queda más alta que la pantalla (Safari < 15.4 no entiende `dvh` y `100vh` es el viewport grande) y su pie es alcanzable. Con el teclado abierto en iOS, `.modal-card` recibe `margin-bottom: var(--app-kb-offset)`, que el centrado del overlay reparte y el pie queda por encima del teclado. Sin teclado el valor es 0.
- **Totales siempre visibles en Nueva Venta:** el pie fijo del modal (fuera del `.modal-body` con scroll) muestra `N producto(s)`, **Total**, **Saldo pendiente** (o “Pagada”). Antes los montos solo existían en el bloque “Resumen”, que es el último del área con scroll y en celular queda fuera de vista.
- **Crear/editar venta ya no desmonta la página:** `onVentaCreada` / `onVentaEditada` en `Ventas.jsx` refrescan con `fetchVentas(..., { silent: true })` y limpian la búsqueda; ya no se cierra el modal desde el padre (`setModalNuevaVenta(false)`), así el modal muestra “Venta registrada” 1 s y se cierra solo. Antes el `fetchVentas` normal activaba `cargando` y `Ventas` retornaba solo el spinner (toda la pantalla, modal incluido), que en red lenta se veía como pantalla en blanco.
- **Timeout de red:** `api/axios.js` usa `timeout: 45000`; una petición colgada ya no deja la UI en carga indefinida.
- **`ErrorBoundary` global:** `components/ErrorBoundary.jsx` envuelve `<App/>` en `main.jsx`. Un error de render ya no deja la pantalla blanca: muestra mensaje, detalle técnico y botón “Recargar la página”. (No captura errores de eventos ni promesas rechazadas: eso queda para una barrera/telemetría de la fase de diagnóstico.)
- **Pendiente (fase de diagnóstico):** `?diag=1` con UA/viewport/soporte `dvh`/`color-mix`, versión del build visible, captura de `window.onerror`/`unhandledrejection`, y decisión de soporte mínimo (Tailwind v4 exige Safari 16.4+/Chrome 111+).

---

## 14. Dinero del corte actual vs. próximo corte (2026-12-19)

Rama `feature/error_proxcorte` (desde `origin/main`). El backend (`back_delis`, commit `cd82424`) separa el dinero del **corte actual** del dinero del **próximo corte** (abonos de ventas asignadas al corte `futuro`). Campos **aditivos**; el front usa respaldos `??` a los viejos.

- **`GET /cortes/balance`:** `efectivo_caja` (corte actual), `efectivo_futuro`, `efectivo_cajon_total` (= caja + futuro), `transferencia_cuentas` (saldo total de cuentas), `transferencia_futuro`, `transferencia_corte` (= cuentas − futuro), `dinero_caja_corte` (= efectivo_caja + transferencia_corte), `dinero_futuro` y `corte_futuro` (`null` o `{ id, numero, cantidad_ventas, total_ventas, total_pagado, pagado_efectivo, pagado_transferencia, saldo_pendiente }`, calculado con **todas** las ventas del corte futuro).
- **`GET /medios-pago/saldos`:** por cuenta `saldo_corte` y `saldo_futuro` (`saldo = saldo_corte + saldo_futuro`; `saldo_corte` puede ser negativo en datos viejos); en la raíz `total_futuro` y `total_corte`.
- **Retiros (`POST /medios-pago/<id>/retiros`, `POST /medios-pago/retiros/vaciar`):** solo retiran `saldo_corte`. El individual responde 400 "Saldo insuficiente… (M son del próximo corte)" si se pide más; `vaciar` devuelve `retiros[].saldo_futuro` (lo que quedó en cada cuenta).
- **Balance / Dashboard:** "Total en caja" = `dinero_caja_corte ?? dinero_caja_total ?? dinero_caja_real` (Dashboard además `?? dinero_caja`), con "No incluye $X del próximo corte" si `dinero_futuro > 0`. "Efectivo en caja" = `efectivo_caja` con "En el cajón: $total · $futuro son del próximo corte". "Transferencias" = `transferencia_corte ?? transferencia_cuentas ?? total_transferencia` con "En cuentas: $cuentas · $futuro son del próximo corte". En Balance el texto va en la prop `hint` de `KpiCard` (ya existía); en Dashboard, campo `detalle` de `statsCards`.
- **Resumen del próximo corte:** `fetchResumenFuturo` pide `/cortes/balance` fresco (también actualiza `balance`) y, si trae `corte_futuro`, arma `resumenFuturo` con él (`fecha_inicio: null`, + `pagado_efectivo`, `pagado_transferencia`, `saldo_pendiente`, `cantidad_ventas`). Respaldo (404 sin corte abierto o sin `corte_futuro`): la lógica anterior (`GET /cortes/` + primera página de ventas; `total_pagado = saldo_inicial`). La lista `ventasFuturo` del modal "Ver ventas" sigue siendo la **primera página de 100**.
- **Cuentas:** el retiro (botón, máximo, valor por defecto y "Todo el saldo") usa `saldo_corte`; lo del próximo corte se muestra como reservado y no se retira. `MovimientosCuentaModal` no cambió.

---

## 15. Mover una venta al próximo corte desde Editar Venta (2026-12-20)

Rama `feature/corte_edit` (desde `origin/main`). El backend (`feature/cambios_ped`) acepta `corte_id` opcional en `PUT /ventas/<id>/detalle`:

- **Body:** `{ detalle, valor_domicilio?, direccion_entrega, corte_id? }`. `corte_id` ausente o igual al corte actual de la venta = no cambia el corte; entero > 0 distinto mueve la venta del **corte abierto** al **corte futuro** (solo ventas `pendiente`; no se puede devolver de futuro a abierto). El backend resuelve abonos, `movimientos_caja`, `saldo_inicial` y auditoría; el front solo envía `corte_id`.
- **Detalle:** `GET /ventas/<id>/detalle` ya devuelve `corte_id`; `useEditarVentaStore` lo carga en `corteId`/`corteOriginal` y lo reenvía en el PUT. La respuesta 200 trae el detalle actualizado (incluye el nuevo `corte_id`).
- **Selector:** `EditarVentaModal` agrega "Corte *" usando `cortes` de `useNuevaVentaStore` (abierto/futuro). Venta en corte abierto: permite elegir entre el abierto actual y el próximo corte. Venta en corte futuro o cerrado: muestra su corte actual y deshabilita el cambio.
- **Errores:** 400/404 del PUT muestran el `mensaje` del backend.
- **Refresco:** tras guardar, `Ventas.jsx` refresca silenciosamente el listado y el KPI de ingresos, el detalle abierto si corresponde, y `useBalanceStore.fetchResumenFuturo` (o `fetchBalance(true)`) si el resumen/balance ya estaba cargado.
- **Cocina:** el panel no filtra por corte; sin cambios.

---

## 16. Pago al domiciliario antes de marcar "Entregada" (2026-12-21)

Regla espejo del backend (`back_delis` §19): una venta con `valor_domicilio > 0` no se puede marcar como `entregada` hasta completar el pago al domiciliario (`domicilio_compra_completa === true`).

- **Modal detalle venta (`Ventas.jsx`):** dentro de la tarjeta violeta **Domicilio → Pago al domiciliario** se agregó el botón `Motorbike` **"Pagar domiciliario"** (se deshabilita con "Domicilio pagado" cuando `domicilio_compra_completa`), reutilizando `ModalCompra` con `ventaFija` vía `abrirPagoDomiciliario()`. Si el pago no está completo se muestra el aviso "Paga al domiciliario para poder marcar la venta como entregada" y el botón `Entregar` del pie queda `disabled` (con `title`).
- **Modal confirmar entrega (`entregarId`):** `bloqueoEntregaPorDomicilio(id)` busca el estado en el detalle abierto, en la fila `ventas` (campos `domicilio_compra_completa`/`domicilio_pendiente_compra`) o en `pedidosPorConfirmar` (mismos campos que ahora devuelve `GET /pedidos-cocina/por-confirmar`). Si hay bloqueo, "Sí, entregar" queda deshabilitado y el modal muestra "Falta pagar: $X" con botón **"Pagar domiciliario"** que abre `ModalCompra`.
- **`ModalCompra`:** acepta prop `zIndex` (default 50) para abrirse sobre el detalle (`z-[70]`); `Ventas.jsx` pasa `80` cuando el detalle está abierto. Al guardar una compra de domicilio se refresca el listado, `fetchPorConfirmar` y el detalle abierto (`verDetalle`), habilitando `Entregar` cuando corresponda.
- **Escape:** el detalle no se cierra con Escape mientras `ventaDomicilio` está abierto.
- **Backend:** el `PUT /ventas/<id>` con `estado=entregada` responde 400 con `mensaje` si falta el pago; el front ya lo muestra en el `alert` de `entregarVenta`.

---

## 17. Filtro por proveedor en Compras en el servidor (2026-12-22)

El panel de Filtros de `Compras.jsx` filtraba por proveedor con `compras.filter(...)` sobre la página ya recibida. Como la lista está paginada en servidor, `total`/`total_paginas` seguían siendo los de todas las compras y el usuario debía pasar páginas vacías hasta encontrar las del proveedor.

- **API:** `getCompras(pagina, limite, corteId, busqueda, categoria, proveedorId)` agrega `proveedor_id` a la query cuando hay proveedor seleccionado.
- **Store (`useComprasStore`):** nuevo `proveedorFiltro`; `fetchCompras` lo guarda y lo conserva por defecto en búsqueda, cambios de categoría/corte, paginación y refrescos tras crear/editar/eliminar.
- **UI (`Compras.jsx`):** el select de proveedor llama a `fetchCompras(1, ...)` con el proveedor y se eliminó el `filter` local (`const lista = compras`). “Limpiar filtros” limpia el proveedor y recarga desde página 1. `Mostrando X de Y` y la paginación ahora corresponden al filtro aplicado.
- **Contrato backend:** `GET /compras/?proveedor_id=N` (ver `back_delis` §20 de `SnackFlow_contexto (1).md`). El `resumen` de KPIs sigue siendo global del corte.

---

## 18. Combo congelado visible en el panel de cocina (2026-12-30, rama `cambio_congelado`)

`venta_detalle` **no** tiene columna para la variante frito/congelado: el backend solo guarda `nombre_producto`, `precio_unitario` y (si es personalizado) `combo_productos`, y `GET /pedidos-cocina/` devuelve `items[].nombre` desde `nombre_producto`. Por eso, al agregar un combo con el botón **Congelado**, `nuevaVentaModal` envía `nombre_producto: "<nombre> (Congelado)"`; ese nombre llega tal cual a cocina, a Ventas y al comprobante, y se conserva al editar la venta (el `PUT /ventas/<id>/detalle` reenvía `nombre_producto`).

- `useNuevaVentaStore.agregarItem`: la identidad de un combo de catálogo ahora incluye también `nombre_producto`, para que frito y congelado no se fusionen en una sola línea si `precio_frito === precio_congelado`.
- `panelcocina.jsx`: `ItemsPedido` agrega el chip **CONGELADO** (cyan) junto a `COMBO`/`PERSONALIZADO` cuando el nombre del combo termina en `(Congelado)`.
- Limitación: las ventas de combos congelados creadas **antes** de este cambio no tienen la marca en `nombre_producto` y se ven igual que antes. Si se quiere una variante explícita en BD, habría que agregar una columna/flag en `venta_detalle` (backend) y en el payload de ventas.
- La ruta "editar productos del combo" (sub-modal de composición) sigue sin selector frito/congelado; solo los botones Frito/Congelado de la búsqueda marcan la variante.

---

## 19. Flechas de día anterior/siguiente en el panel de cocina (2026-12-30, rama `cambio_congelado`)

- `panelcocina.jsx`: el selector de fecha del header queda entre dos botones de 40×40 con `ChevronLeft`/`ChevronRight` de `lucide-react` (`aria-label` "Día anterior"/"Día siguiente"). Ambos llaman `setFecha(sumarDias(data.fecha, ±1))`.
- `sumarDias` opera sobre `"YYYY-MM-DD"` al mediodía UTC (`setUTCDate`) para evitar corrimientos de zona; si `data.fecha` viene vacío usa `hoyBogota()` (calculado con `Intl` en `America/Bogota`).
- `Usepedidoscocinastore.cargar`: contador `secuenciaPedidos` para descartar respuestas viejas cuando se pulsa varias veces seguidas o coincide con el polling (también evita que un `cargando: false` atrasado apague el spinner de la petición vigente).

---

## 20. Dirección obligatoria, recogida en el local y confirmación de dirección (2026-12-30, rama `cambio_congelado`)

### Contrato backend (rama `cambio_recoge_local` en `back_delis`)
- Columna nueva `ventas.recoge_en_local TINYINT(1) NOT NULL DEFAULT 0` (migración `migracion_ventas_recoge_en_local.sql`, idempotente con rollback; **correr antes** de desplegar el backend).
- `POST /ventas/` acepta `recoge_en_local` booleano estricto (default `false`). Si es `true`: guarda `direccion_entrega = NULL`, no copia dirección al cliente y responde 400 si `valor_domicilio > 0`.
- `GET /ventas/`, `GET /ventas/<id>/detalle` y `GET /pedidos-cocina/` devuelven `recoge_en_local` booleano. `PUT /ventas/<id>/detalle` no lo modifica (se conserva al editar).

### Frontend
- **`useNuevaVentaStore`:** estado `recogeEnLocal` + `setRecogeEnLocal` (al activarlo limpia `valorDomicilio` y `abonoDomicilio`); `totalDomicilio()`/`totalAbonadoDomicilio()` devuelven 0 con recogida; `setDireccionCliente` precarga `direccionEntrega` con la dirección registrada y resetea `recogeEnLocal`; nueva acción `validarVenta()` (usada por `registrarVenta` y por el modal antes de confirmar) con **dirección obligatoria** salvo recogida; `setErrorMsg`. El payload envía `recoge_en_local` y, con recogida, `valor_domicilio: 0` y sin `direccion_entrega`.
- **`nuevaVentaModal.jsx`:** el campo **Dirección \*** queda siempre visible (precargado y editable; se eliminó el toggle "Cambiar/Agregar dirección" y "Restablecer"). Checkbox **"El cliente pasa a buscar el pedido al local"** dentro del bloque del cliente: deshabilita la dirección, oculta y limpia el bloque "Valor del domicilio". Al pulsar "Registrar venta" se valida y se abre un **modal de confirmación de dirección/recogida** (`z-[60]`, estilo modal existente) con "Cancelar" (vuelve al formulario) y "Confirmar y registrar"; Escape/overlay cierran solo la confirmación.
- **`panelcocina.jsx`:** `DatosCliente` muestra el badge "Recoge en el local" en lugar de `📍 dirección` cuando `pedido.recoge_en_local`.
- **`Ventas.jsx`:** el header del detalle muestra `· Recoge en el local` en lugar de `direccion_entrega` cuando `detalleVenta.recoge_en_local`.
- El modal de edición de venta no expone el checkbox de recogida; el backend conserva el valor.

---

## 21. Observación editable en el panel de cocina (2026-12-31, rama `feature/obser_panel`)

En cada tarjeta del panel de cocina la observación del pedido ahora es editable (antes era solo lectura). También es editable en el modal de detalle del pedido. Ambos roles del panel (`cocina` y `admin`) pueden editarla.

- **Contrato backend (implementado en `back_delis`, rama `feature/obser_cocina`):** `PUT /pedidos-cocina/<id>/observacion` con body `{ observacion }` (`string` o `null`), `token_requerido_cocina` + `rol_requerido(['cocina','admin'])`. El backend hace `strip()` y guarda `NULL` si queda vacío; solo permite ventas `pendiente` y no eliminadas (400/404). Responde 200 `{ mensaje, datos: { id, observacion } }`. El front lee `res.data.datos.observacion` (con respaldo en `res.data.observacion` y el valor enviado).
- **API:** `actualizarObservacionPedidoCocina(id, observacion)` en `src/api/pedidoscocinaapi.js`.
- **Store (`Usepedidoscocinastore.js`):** `guardandoObservacion` (`{ [id]: true }`) y `actualizarObservacion(id, observacion)` → `{ ok: true }` o `{ ok: false, error }`. Actualiza el pedido en `data.pedidos` de forma local y lanza un `cargar({ silencioso: true })` para confirmar lo persistido; el error se guarda en `error` (banner global) y se devuelve para mostrarlo inline.
- **UI (`panelcocina.jsx`):** componente `ObservacionEditable`, usado en `TarjetaPedido` (variante tarjeta) y `ModalDetalle` (variante modal). En modo lectura es un botón con el texto actual (o "Sin observaciones…"); al hacer clic se convierte en `<textarea>` + **Guardar** / **Cancelar**. `Escape` cancela (no cierra el modal) y `Ctrl/Cmd+Enter` guarda. Mientras guarda, los botones quedan deshabilitados ("Guardando…"). En el modal el bloque de observación se muestra siempre (permite agregarla aunque esté vacía).

---

## 22. Búsqueda y observación en el aviso "por confirmar" y detalle de venta (2026-12-31, rama `feature/obser_panel`)

- **Backend (`back_delis`, rama `feature/obser_cocina`):** `GET /pedidos-cocina/por-confirmar` agrega `observacion` a cada pedido (aditivo); `GET /ventas/<id>/detalle` también devuelve `observacion` (aditivo). El nuevo `PUT /pedidos-cocina/<id>/observacion` actualiza `ventas.observacion`. Sin cambios de esquema.
- **Modal "entregados en cocina por confirmar" (`Ventas.jsx`):** input de búsqueda arriba de la lista; filtra en cliente (la lista no está paginada) por `#pedido`, nombre de cliente, **observación**, hora de entrega en cocina y etiqueta de día (sin distinguir mayúsculas ni tildes; varios términos = todos deben coincidir). Al buscar muestra "Mostrando X de Y"; si no hay coincidencias mantiene el input y muestra "Sin pedidos que coincidan con la búsqueda". La búsqueda se limpia al cerrar el modal.
- **Cada fila del modal:** además de `#id`, cliente, hora y día, muestra una línea **"Observación:"** con `p.observacion` (o "Sin observación" atenuado).
- **Modal de detalle de venta (botón "i" del listado / del modal por confirmar):** muestra un bloque **Observación** (solo lectura) con `detalleVenta.observacion` o "Sin observación".
