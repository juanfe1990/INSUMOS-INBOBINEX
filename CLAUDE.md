# Inbobinex — Guía de Arquitectura y Contexto para Claude Code

## 1. 🏭 Descripción del Negocio
**Inbobinex** es una empresa de manufactura y distribución de películas plásticas (stretch film / vinipel) y materiales de embalaje en Medellín, Colombia.

El sistema unifica dos aplicaciones sobre un mismo backend en **Supabase**:
1. **Panel Web de Administración y Ventas (Next.js 14 App Router):**
   - Gestión integral de pedidos y solicitudes para planta.
   - Control de inventarios de materia prima (bobinas madre en kg) y cores/tubos de cartón por medida.
   - Auditoría de movimientos con Kardex valorizado en pesos colombianos (COP).
   - Administración de clientes y catálogo de categorías.
2. **App Móvil para Operarios de Planta (React Native + Expo):**
   - Visualización de pedidos en cola para embobinado.
   - Cambio de estados de producción en tiempo real.
   - Registro rápido de cortes de cores realizados en planta.

---

## 2. 🗂️ Estructura del Proyecto

```
c:\Users\jubla\Desktop\Inbobinex\
├── app/                                # Next.js 14 App Router
│   ├── (admin)/admin/page.tsx         # Panel principal: Pedidos, Clientes, Inventarios, Catálogo
│   ├── (tienda)/                      # Catálogo y tienda pública informativa
│   └── api/categories/                # API REST de categorías conectada a Supabase
│       ├── route.ts                   # GET (lista) y POST (crear / { seed: true })
│       └── [id]/route.ts              # PUT (actualizar) y DELETE (eliminar con desvinculación)
├── components/admin/                  # Módulos del Panel de Administración
│   ├── orders-panel.tsx               # Gestión de pedidos: stretch (varias medidas) + productos de bodega + pedido habitual
│   ├── orders/order-products-editor.tsx # Líneas de productos de inventario dentro del pedido
│   ├── inventory-panel.tsx            # KPIs, bobinas madre, cores, otros inventarios y Kardex
│   ├── inventory/general-inventory.tsx # Otros inventarios: cintas, cartón industrial, etc. (categorías)
│   ├── clients-panel.tsx              # Directorio de clientes con NIT/RUT, plazo de pago y cupo
│   ├── clients/                       # Pedido habitual, importar/exportar CSV, estadísticas de clientes
│   ├── admin-sidebar.tsx              # Menú lateral plegable (módulos, usuario, salir)
│   ├── expenses/                      # Gastos fijos y operativos
│   │   ├── expenses-panel.tsx         # Vista del mes, plantillas de gastos fijos, resumen anual
│   │   ├── recurring-expense-modal.tsx # Alta/edición de gasto fijo (frecuencia, créditos)
│   │   ├── expense-modal.tsx          # Pagar / editar / gasto ocasional
│   │   └── utils.ts                   # Frecuencias, grupos, helpers de mes
│   ├── treasury/                      # Caja, bancos, caja menor, cierre diario, conciliación
│   │   ├── treasury-panel.tsx         # Resumen, movimientos (soportes), caja menor
│   │   ├── daily-closing-tab.tsx      # Arqueo / saldo al final del día (con conteo por billetes)
│   │   ├── reconciliation-tab.tsx     # Conciliación bancaria contra extracto
│   │   ├── treasury-modals.tsx        # Cuenta, movimiento/transferencia, gasto de caja menor
│   │   ├── account-select.tsx         # Selector de cuenta usado en TODOS los formularios de pago
│   │   ├── support-button.tsx / utils.ts # Soportes en Storage (bucket privado "soportes")
│   ├── finance/                       # DASHBOARD (1.º del menú): indicadores, estado de resultados y clientes y ventas
│   │   ├── financial-dashboard.tsx    # KPIs por proceso + alertas tempranas (umbrales en THRESHOLDS)
│   │   └── income-statement.tsx       # P&G con filtros: periodo, base, cliente, comparativo, renta
│   ├── workers/                       # Trabajadores (cores / servicios): por pagar, pagos, personas
│   │   ├── workers-panel.tsx          # Por pagar (por día, selección y pago), Pagos (lotes, anular), Personas
│   │   ├── worker-modals.tsx          # Persona, Registrar trabajo, Asignar/Repartir, Pagar (división por persona)
│   │   ├── core-assembly-modal.tsx    # "Registrar trabajo" = armado de cores como la app (medida, cantidad, fecha, personas; descuenta material)
│   │   └── worker-split-editor.tsx    # Elegir personas y repartir cores (partes iguales o editable)
│   ├── receivables/                   # Cuentas por Cobrar (cartera)
│   │   ├── receivables-panel.tsx      # KPIs, antigüedad, saldo por cliente, filtros, export CSV
│   │   └── order-payments-modal.tsx   # Pagos/abonos del pedido (con retención)
│   ├── confirm-dialog.tsx             # useConfirm(): diálogo de confirmación (reemplaza confirm())
│   └── suppliers/                     # Proveedores & Cuentas por Pagar
│       ├── suppliers-panel.tsx        # Tabs: Resumen CxP, Proveedores, Facturas (+ export CSV)
│       ├── supplier-form-modal.tsx    # Alta/edición (NIT + DV DIAN, plazo, datos bancarios)
│       ├── supplier-detail-modal.tsx  # Ficha: KPIs, historial de precios, facturas
│       ├── invoice-form-modal.tsx     # Factura de compra multi-línea (RPC register_purchase_invoice)
│       ├── invoice-detail-modal.tsx   # Detalle, pagos/abonos, anulación (RPC annul_purchase_invoice)
│       └── utils.ts                   # Formatos COP, aging, computeNitDV, downloadCSV
├── lib/
│   ├── types.ts                       # Tipos TypeScript centralizados (Order, RawMaterial, Core, etc.)
│   ├── types/database.types.ts        # Tipos generados de Supabase
│   ├── supabase/                      # Clientes de Supabase
│   │   ├── client.ts                  # Cliente browser (createBrowserClient)
│   │   ├── server.ts                  # Cliente servidor Next.js (createServerClient)
│   │   └── middleware.ts              # Middleware de sesión
│   └── auth-context.tsx               # Contexto React de autenticación y perfil de usuario
├── app-operarios/                     # App móvil Expo / React Native
│   ├── src/screens/
│   │   ├── LoginScreen.tsx            # Login con Supabase Auth
│   │   ├── OrdersScreen.tsx           # Lista de pedidos en cola / embobinado
│   │   ├── OrderDetailModal.tsx       # Transiciones de estado de producción
│   │   ├── RegisterCoresModal.tsx     # Registro de cores armados (agrupados por material)
│   │   ├── NewOrderScreen.tsx         # (admin) Pedido rápido vía RPC create_order
│   │   ├── PayablesScreen.tsx         # (admin) CxP: resumen, facturas abiertas, registrar pago
│   │   └── NewInvoiceForm.tsx         # (admin) Factura de compra vía RPC register_purchase_invoice
│   ├── src/components/Notice.tsx      # NoticeProvider / useNotice / InlineNotice (reemplaza Alert.alert)
│   ├── src/components/ui.tsx          # UI compartida: ScreenHeader, Card, Input, SearchPicker, Segmented, Stepper...
│   ├── src/components/TabBar.tsx      # Barra inferior (solo admin): Planta / Nuevo pedido / Proveedores
│   ├── src/theme.ts                   # Colores, sombras, PRIORITY, STATUS, relativeDay()
│   └── types/index.ts                 # Tipos móviles compartidos
├── supabase/migrations/               # Migraciones SQL (políticas RLS, FKs)
├── .claude/
│   └── settings.json                  # Permisos de herramientas para Claude Code
└── CLAUDE.md                          # Este archivo de contexto
```

---

## 3. 🗄️ Base de Datos Supabase (PostgreSQL + Realtime)

- **URL:** `https://jfyqafrsnjqlwjxuezjp.supabase.co`
- **Anon Key (Pública):** `sb_publishable_eLt8Hvw50SMKvyP73Js-YA_JTrpSJn9`
- **Moneda:** Todos los precios y costos se expresan en **COP (Pesos Colombianos)** sin decimales.

### Enums de PostgreSQL:
- `user_role`: `'admin' | 'vendedor' | 'operario' | 'cores'` (`cores` desde 2026-12-01: solo app, sin pedidos)
- `order_status`: `'pendiente' | 'en_cola' | 'en_embobinado' | 'listo_despacho' | 'enviado' | 'entregado' | 'cancelado'`
- `order_priority`: `'baja' | 'normal' | 'alta' | 'urgente'`
- `film_type`: `'manual' | 'maquina' | 'preestirado' | 'color_negro' | 'color_azul' | 'otro'`
- `inventory_movement_type`: `'entrada_compra' | 'produccion_core' | 'consumo_pedido' | 'merma_desperdicio' | 'ajuste_manual' | 'anulacion_compra' | 'consumo_armado_core' | 'salida_venta' | 'consumo_interno'`
- `supplier_category`: `'materia_prima' | 'cores_tubos' | 'cintas' | 'insumos' | 'servicios' | 'transporte' | 'otro'`
- `purchase_invoice_status`: `'pendiente' | 'parcial' | 'pagada' | 'anulada'`
- `payment_method`: `'transferencia' | 'efectivo' | 'cheque' | 'tarjeta' | 'otro'`
- `expense_group`: `'operacional' | 'no_operacional' | 'financiero'`
- `expense_frequency`: `'quincenal' | 'mensual' | 'bimestral' | 'trimestral' | 'semestral' | 'anual' | 'unico'`
- `expense_status`: `'pendiente' | 'pagado' | 'anulado'`
- `treasury_account_type`: `'caja_general' | 'banco' | 'caja_menor'`
- `treasury_direction`: `'ingreso' | 'egreso'`
- `treasury_movement_type`: `'saldo_inicial' | 'cobro_cliente' | 'pago_proveedor' | 'pago_gasto' | 'pago_mano_obra' | 'transferencia_entrada' | 'transferencia_salida' | 'otro_ingreso' | 'otro_egreso' | 'ajuste'`
- `receivable_status`: `'pendiente' | 'parcial' | 'pagado'`
- `purchase_item_type`: `'bobina' | 'core' | 'insumo' | 'otro'`
- `waste_reason`: `'refile' | 'arranque' | 'rollo_defectuoso' | 'rotura' | 'core_danado' | 'dano_bodega' | 'obsoleto' | 'otro'`

### Tablas y Esquemas DDL:

#### `profiles`
```sql
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id),
  email text NOT NULL,
  full_name text NOT NULL,
  role user_role NOT NULL DEFAULT 'operario',
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

#### `clients`
```sql
CREATE TABLE public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  nit_rut text UNIQUE,
  contact_name text NOT NULL,
  phone text NOT NULL,
  email text,
  delivery_address text NOT NULL,
  city text NOT NULL DEFAULT 'Medellín',
  notes text,
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

#### `categories`
```sql
CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  description text,
  created_at timestamptz DEFAULT now()
);
```

#### `products`
```sql
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.categories(id),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  image_url text,
  gallery text[] DEFAULT '{}',
  film_type film_type DEFAULT 'manual',
  width_cm numeric,
  caliber_microns numeric,
  weight_kg numeric,
  core_weight_grams numeric,
  is_active boolean NOT NULL DEFAULT true,
  display_order integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

#### `orders` y `order_items`
```sql
CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number serial UNIQUE,
  client_id uuid NOT NULL REFERENCES public.clients(id),
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  assigned_operator_id uuid REFERENCES public.profiles(id),
  status order_status NOT NULL DEFAULT 'en_cola',
  priority order_priority NOT NULL DEFAULT 'normal',
  delivery_date date NOT NULL,
  delivery_address text NOT NULL,
  notes text,
  total_amount numeric NOT NULL DEFAULT 0.00,
  started_at timestamptz,
  completed_at timestamptz,
  shipped_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- REGLA DE NEGOCIO: order_items = stretch FABRICADO, UNA FILA POR MEDIDA (ej. 15 cm y 45 cm en el mismo
-- pedido / factura; desde 2026-11-05 ya no existe el índice único de una sola medida).
-- 0 registros si el pedido es solo de productos de bodega.
CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  completed_quantity integer NOT NULL DEFAULT 0,
  custom_length_cm numeric,          -- Medida del ROLLO (= core.length_cm); puede ser un corte de la bobina
  bobina_width_cm numeric,           -- Snapshot del ancho de la bobina madre de la que se corta
  rolls_per_pass integer,            -- Rollos por pasada (60 cm → 15 cm = 4)
  custom_caliber_microns numeric,     -- Snapshot del calibre de la bobina madre (se llena solo, no se digita)
  weight_grams numeric,               -- Peso TOTAL por rollo en gramos = core + película (ej: 1500g)
  raw_material_id uuid REFERENCES public.raw_materials(id) ON DELETE SET NULL,     -- Bobina exacta
  core_id uuid REFERENCES public.core_specifications(id) ON DELETE SET NULL,       -- Core exacto
  core_weight_grams numeric NOT NULL DEFAULT 0,  -- Snapshot del peso del core al crear el pedido
  film_weight_grams numeric GENERATED ALWAYS AS (weight_grams - core_weight_grams) STORED,
  -- CHECK (weight_grams > core_weight_grams)
  unit_price numeric NOT NULL DEFAULT 0.00,
  subtotal numeric NOT NULL DEFAULT 0.00,
  notes text,
  created_at timestamptz DEFAULT now()
);
```

#### Pedidos históricos (ver `supabase/migrations/20261117010000_historical_orders.sql`)
- ⚠️ **2026-11-27: base vaciada** a pedido del dueño para recargar el historial de facturas e ingresos. Se conservaron usuarios, clientes (50), proveedores (6), categorías y plantillas de gastos fijos, trabajadores, bobinas/material/medidas de cores, cortes por ancho, categorías y productos de otros inventarios (**stock y costo en 0**). Se borraron pedidos (numeración reiniciada), pagos, cartera, facturas de compra, gastos, cuentas y movimientos de tesorería, Kardex, desperdicios, armados y pagos a trabajadores, pedido habitual y catálogo web. Lo que sigue describe la carga anterior (feb–nov 2026), que ya **no** está en la base.
- ✅ **2026-11-27: recarga desde `Archivo Cargue Aplicativo 27.11.2026.xlsx`** (hojas `FACTURAS ` y `REMISIONES`), mismos criterios históricos (entregado, sin inventario, pagadas con pago histórico bloqueado sin cuenta y fecha = mín(fecha límite, hoy), pendientes en cartera, costo del Excel en el P&G):
  - **317 facturas** (FE 1–FE 327; FE 190 y FE 228 venían en dos filas -1/-2 y se unieron; FE 300 con la fecha del archivo, 11-dic-2026 (corregido el mismo día: **respetar siempre las fechas del archivo**, no aplicar correcciones de cargas anteriores); números con espacios / "No. FE 6" normalizados; IVA 19 %): ventas sin IVA $393.227.028, total $467.940.176, costo $312.626.897; **47 pendientes por $88.627.211**.
  - **91 remisiones** (sin IVA): ventas $105.672.914, costo $87.737.667; **13 pendientes por $8.506.429**. REM 1020 repetida → la segunda `REM 1020-2`; REM 1014–1019 vencimiento = fecha; **4 de Esteban sin número** (17-sep, 22-sep, 24-sep, 2-oct) quedaron con `invoice_number` NULL.
  - Pedidos #1–#408 en orden cronológico. Sin clientes nuevos (los 3 nombres sin punto final se asociaron al existente). La carga se subió con una función temporal protegida por token y una tabla de paso, ambas eliminadas.
  - Gastos fijos históricos feb–oct **recargados** el mismo día (migración `20261127020000`, imagen `gastosfijos.jpeg`): 9 gastos pagados sin cuenta, $77.668.000. `generate_recurring_expenses` **no genera plantillas** en un mes que tiene su total de "Gastos fijos (histórico)" (evita duplicar).
- `orders.invoice_number` (ej. "FE 310", único), `is_historical`, `historical_cost` (costo sin IVA del Excel), `historical_description`.
- 2026-11-17: se cargaron 302 pedidos (FE 1–FE 310) desde `ARCHIVO PARA CARGAR JUANES.xlsx`: estado `entregado`, sin `order_items`/`order_products`, **sin inventario**; FE 190 y FE 228 venían en dos filas y se unieron; FE 300 tenía fecha 11-dic (error) y se cargó 11-nov.
- Pagadas: un `customer_payments` por el total con fecha = fecha límite, **sin `account_id`** y con `customer_payments.is_historical = true` (migración `20261117020000`): el trigger `tr_protect_historical_payments` impide editarlos o borrarlos (nadie les asigna cuenta → el ingreso no se registra dos veces). Las históricas **pagadas no aparecen en Cuentas por Cobrar** y sus pagos no cuentan como "cobrado" (CxC ni estadísticas). Pendientes: quedan en cartera con `due_date` = fecha límite y se cobran normal, con cuenta.
- Cuentan en **cartera**, **estadísticas de clientes** y en el **Estado de resultados** (migración `20261117030000`, decisión del dueño): ventas = `subtotal`; costo de ventas = `historical_cost` (no pasaron por el Kardex); se informan aparte como `revenue_historical` / `cost_historical` ("Ventas históricas (Excel)"). Ojo: los gastos fijos/nómina de esos meses no están cargados, así que la utilidad neta de esos meses sale alta. El control "pagos sin cuenta" del Dashboard los ignora.
- 39 clientes nuevos con contacto/teléfono/dirección "Por completar" y el plazo de pago más usado en el Excel.
- 2026-11-19: **remisiones** desde `ARCHIVO REMISIONADOS JUANES.xlsx`: 83 pedidos `invoice_number = 'REM 1001'…`, `document_type = 'remision'`, **sin IVA**, mismo tratamiento histórico (pagadas con pago histórico bloqueado; 12 pendientes en cartera por $4.893.460). La REM 1020 venía repetida: la segunda (13-ago, Juan Carlos Serna) quedó como `REM 1020-2`. REM 1014–1019 tenían fecha límite anterior a la remisión: vencimiento = fecha de la remisión. 10 clientes nuevos "Por completar".
- Gastos fijos históricos feb–oct 2026 (imagen `gastosfijos.jpeg`, migración `20261119020000`): un gasto ocasional **pagado sin cuenta** por mes (último día), categoría `Gastos fijos (histórico)` (operacional, 5195). Ojo: las ocurrencias de "ARRIENDO BODEGA" jul–oct (pendientes) podrían duplicar el arriendo incluido en esos totales.

#### Rol `cores` y aviso de pedidos URGENTES (ver `20261201010000_role_cores.sql` y `20261201020000_cores_role_and_urgent_push.sql`)
- **Rol `cores`** (2026-12-01, pedido del dueño): personas que solo arman cores. App → `src/screens/CoresScreen.tsx` (sin pedidos ni $): "Armar cores" (`RegisterCoresModal`), "Desperdicio" (`WasteModal` con `allowedKinds` core/material_core), pestañas **Stock** (material kg y cores por medida agrupados por material, alerta de mínimo) e **Historial** (14 días, RPC **`core_assembly_history(p_days)`** sin valores: medida, unidades, material, quién armó / cortó). Permisos: `register_core_assembly`, `register_waste` (solo core/material_core, sin pedido), `workers_select`; **no** está en las políticas de `orders`/`order_items`/`clients`. La web lo rechaza (como al operario). `handle_new_user` acepta `role: 'cores'` en los metadatos. Aún no hay usuarios con este rol (se asigna en `profiles.role`).
- **Pedido urgente en embobinado:** trigger `tr_notify_urgent_winding` (AFTER UPDATE OF status, priority): cuando un pedido queda `en_embobinado` + `urgente` envía con **pg_net** (esquema `extensions`, funciones en `net`) un push de Expo (`https://exp.host/--/api/v2/push/send`, canal `urgentes`, sonido `urgente.wav`) a los tokens de **`push_tokens`** de usuarios activos **admin y operario** (nunca cores). Una falla del envío no bloquea el cambio de estado. RPC `register_push_token` / `unregister_push_token` (al cerrar sesión).
- App (`src/notifications.ts`, `useUrgentAlerts` en `App.js`): crea el canal Android `urgentes` con `assets/sounds/urgente.wav` (plugin `expo-notifications` en `app.json`), pide permiso y registra el token. **Push real requiere Firebase** (`google-services.json` + clave FCM en EAS); sin eso `getExpoPushTokenAsync` falla y se usa el **aviso local** por Realtime de `orders` (solo con la app abierta o en segundo plano). Requiere APK nuevo (módulo nativo).

#### Aviso "Listo para despacho" y confirmación animada (2026-12-03, `20261203050000_notify_ready_dispatch.sql`)
- Trigger `tr_notify_ready_dispatch`: al pasar un pedido (no histórico) a `listo_despacho` (planta o entrega parcial) envía push de Expo a los **administradores** activos, **excepto a quien hizo el cambio** (`auth.uid()`): canal Android `despachos`, sonido `listo.wav`, título "Pedido listo para despacho" / "Entrega parcial lista para despacho" y cuerpo `#N · cliente · rollos`. Sin push (Expo Go / sin Firebase) la app de admin lo avisa en local por Realtime (`listenUrgentWindingLocally(isAdmin)`; `markOwnReadyAction` evita avisarse a sí mismo).
- App: al **Marcar listo para despacho** o confirmar una **Entrega parcial**, `src/components/PackingCelebration.tsx` (Animated de React Native: el rollo cae en una caja, se cierran las tapas, cinta, salto y check) reproduce `assets/sounds/confirmacion.wav` (**expo-audio**, `useAudioPlayer`) con vibración de éxito (**expo-haptics**) y al terminar (~2,4 s) cierra el detalle. Sonidos `confirmacion.wav`, `listo.wav` y `urgente.wav` son originales (sintetizados), no copias de sonidos de terceros. Plugin `expo-audio` sin micrófono ni segundo plano y `android.blockedPermissions: RECORD_AUDIO`.

#### Envío parcial (ver `20261203060000_partial_shipment.sql`, 2026-12-03)
- Para cuando el transporte no alcanza a llevar todo. **RPC `partial_shipment(p_order_id, p_items, p_products?)`** (admin y vendedor): solo pedidos **`listo_despacho`** sin pagos. Lo digitado sale como pedido hijo (`parent_order_id`, **`split_kind = 'envio'`**) que se inserta ya `listo_despacho` (un INSERT no descuenta) y pasa a **`enviado`**; el original sigue `listo_despacho`. Puede llevar solo productos. Bloquea enviar todo (usar "Marcar Salida / Enviado").
- **No descuenta inventario otra vez:** `fn_move_order_kardex` reparte al hijo los movimientos `consumo_pedido`/`salida_venta` del original (película kg, cores, productos), partiendo filas si hace falta, para que costo y margen de cada parte sean correctos.
- `orders.split_kind`: `'produccion'` (entrega parcial, `partial_dispatch`) | `'envio'`. `order_partial_info` recorre toda la cadena (una parte puede volver a dividirse).
- Web: botón verde **"Envío parcial"** junto a "Marcar Salida / Enviado" (`partial-dispatch-modal.tsx` con `mode="shipment"`), etiqueta "Envío parcial de #N". App (admin): botón "Envío parcial (el transporte no lleva todo)" en el detalle de pedidos listos; animación "¡Envío parcial en camino!"; etiquetas "Envío parcial" en la lista y en la sección de partes.

#### Entrega parcial (ver `20261130030000_partial_dispatch.sql`)
- **RPC `partial_dispatch(p_order_id, p_items [{id, quantity}], p_products? [{id, quantity}])`** (admin, vendedor y operario): solo con el pedido **`en_embobinado`**. Crea un pedido **hijo** (`orders.parent_order_id` = original) con los rollos/productos digitados (mismo cliente, IVA, plazo, documento) y lo pasa a **`listo_despacho`** (descuenta SOLO su inventario); el original sigue `en_embobinado` con lo restante. Totales de ambos con `fn_recalc_order_totals`. Bloquea: despachar todos los rollos (usar "listo para despacho"), sin rollos, o si el pedido tiene pagos.
- **Seguimiento en la app** (2026-12-03, RPC **`order_partial_info(p_order_id)`** admin/vendedor/operario, SECURITY DEFINER porque el operario no ve entregados; migración `20261203040000`): `src/components/PartialDeliveries.tsx` en el detalle del pedido (original o parcial) muestra total del pedido original, despachados y lo que queda, y cada entrega con fecha, quién la registró, estado y rollos por medida ($ y # solo admin). Las tarjetas de planta llevan la etiqueta "Entrega parcial".
- Cada parte se factura (al entregar), se cobra y sale en reportes por separado. Web: botón **"Entrega parcial"** en pedidos en embobinado (`components/admin/orders/partial-dispatch-modal.tsx`) y etiqueta "Parcial de #N"; app: botón "Entrega parcial" en el detalle (operario y admin, sin precios).

#### Número de factura de Siigo al ENTREGAR (ver `20261130020000_invoice_on_delivery.sql`, reemplaza el momento "al enviar")
- 2026-11-30: la factura se digita al pasar **Enviado → Entregado** (pedido del dueño). Marcar Enviado ya no pide nada.
- **RPC `deliver_order(p_order_id, p_invoice_number)`** (admin y vendedor): `enviado` → `entregado` + número (factura obligatoria, remisión opcional); en uno ya entregado solo corrige. Validación común en `fn_check_invoice_number` (normaliza y avisa si el número ya está en otro pedido).
- Trigger `tr_orders_require_invoice`: ninguna factura (no histórica) pasa a **`entregado`** sin número. `ship_order` sigue existiendo (app 1.4) con número **opcional**.
- Web: "Marcar Salida / Enviado" cambia el estado directo; "Marcar entregado" abre `ship-order-modal.tsx` (`mode="deliver"`); el número en enviados/entregados abre el modal en `mode="edit"`. App (admin): nueva pestaña **Enviado**; en el detalle "Marcar como entregado" pide la factura y "Confirmar entrega".

#### (Histórico) Envío con número de factura de Siigo (ver `20261127010000_ship_order_invoice_number.sql`)
- **RPC `ship_order(p_order_id, p_invoice_number)`** (admin y vendedor): `listo_despacho` → `enviado` + `shipped_at` + `orders.invoice_number`; si ya está enviado/entregado solo **corrige** el número. Normaliza con `fn_normalize_invoice_number` ("fe-311", "FE311", "311" → "FE 311"; remisión "88" → "REM 88"); factura = número **obligatorio**, remisión = opcional; avisa si el número ya está en otro pedido (índice único).
- Trigger `tr_orders_require_invoice`: ninguna **factura** (no histórica) pasa a `enviado` sin número, aunque se actualice el estado directo (apps viejas).
- Web: "Marcar Salida / Enviado" abre `components/admin/orders/ship-order-modal.tsx` (`normalizeInvoiceNumber`); en enviados/entregados el número (o "+ N.º factura") es un botón para corregirlo. App: en el detalle, "Marcar como enviado" (solo admin) muestra el campo de la factura y "Confirmar envío".

#### Remisiones: consecutivo automático, búsqueda con margen y PDF (ver `20261130050000_remision_auto_number.sql`)
- 2026-11-30 (decisiones del dueño): formato **`REM N`** (como `FE N`, sin ceros a la izquierda). Renumeración: `REM 10NN` → `REM NN` (REM 1001 → REM 1); `REM 1020-2` → **REM 29** (la 1029 que faltaba); según `REGISTRO CENTRAL INSUMOS INBOBINEX 30 NOV.xlsm`: #410 = **REM 88** (venía como REM 1090) y #411 = **REM 89**; las 4 de Esteban sin número → **REM 90–93** por fecha. Quedó REM 1–93 sin huecos. Ninguna remisión del registro central faltaba en la base.
- **Consecutivo automático:** trigger `tr_orders_remision_number` (INSERT o cambio de `document_type`/`invoice_number`): toda remisión sin número recibe `fn_next_remision_number()` = mayor `REM N` + 1 (con advisory lock). Las entregas parciales de una remisión reciben su propio número. `deliver_order` conserva el número si no se digita otro. `fn_normalize_invoice_number` quita ceros a la izquierda ("REM 0088" → "REM 88").
- **RPC `invoice_lookup(p_query?, p_documents?, p_from?, p_to?, p_limit?)`** (solo admin): busca por número (`FE 310`, `REM 88`, `88`), cliente, NIT o # de pedido; devuelve venta sin IVA, costo (histórico = `historical_cost`; real = Kardex `consumo_pedido` + `salida_venta`; `cost_pending` si aún no pasó a listo para despacho), margen y margen %. Web: **Dashboard → Buscar factura** (`components/admin/finance/invoice-search.tsx`).
- **PDF de remisiones** (`lib/remision-pdf.ts`, jsPDF + jspdf-autotable, carta): individual, seleccionadas o todas las listadas; también botón "PDF remisión" en el detalle del pedido. Datos de empresa: Insumos Inbobinex, Medellín, WhatsApp 300 409 3658, gerencia@insumosinbobinex.com (sin NIT ni dirección). No imprime "Por completar" ni notas de planta.

#### Factura vs. remisión: `orders.document_type` (ver `20261119010000_order_document_type.sql`)
- `'factura' | 'remision'` (por defecto factura). `create_order` lo toma de `p_order->>'document_type'`; en la web el pedido tiene el selector **Factura / Remisión** (remisión apaga el IVA por defecto). La app crea siempre factura.
- Filtro `p_documents` = `'todos'` (facturados y remisionados) | `'factura'` | `'remision'` en `income_statement`, `clients_dashboard` y `financial_dashboard`; aplica a ventas/costo/cartera, no a gastos, mermas ni tesorería. Web: selector "Documento" en Estado de resultados, Clientes y ventas e Indicadores (`lib/documents.ts`).

#### Tesorería (ver `supabase/migrations/20261104010000_treasury.sql`)
- `treasury_accounts` (caja general 110505, bancos 111005, caja menor 110510 con `petty_cash_fund`): `opening_balance` + `current_balance` (lo mantiene el trigger `tr_treasury_movements_balance`).
- `treasury_movements`: `direction`, `movement_type`, `amount`, `support_path` (Storage), origen único: `customer_payment_id` | `supplier_payment_id` | `expense_id` | `transfer_group`; `reconciled` + `reconciliation_id`.
- **El dinero no se digita dos veces:** `customer_payments`, `supplier_payments` y `expenses` tienen `account_id`; los triggers `tr_sync_*_treasury` crean/borran su movimiento. Sin `account_id` el pago no mueve caja/banco (alerta en el panel).
- RPC: `register_treasury_movement` (solo otro_ingreso/otro_egreso/ajuste), `transfer_between_accounts` (dos patas con `transfer_group`; reembolso caja menor / consignación), `register_daily_closing` (arqueo con ajuste opcional), `close_bank_reconciliation` (exige saldo extracto = inicial + conciliados), `undo_bank_reconciliation` (solo la última).
- **Movimientos conciliados bloqueados:** no cambian monto/fecha/cuenta ni se borran (ni su pago de origen).
- Caja menor: cada gasto es un `expenses` pagado con `account_id` de caja menor → aparece en Gastos y en el P&G.
- Categoría `Gastos bancarios y GMF` (5305) para comisiones y 4x1000 registrados desde la conciliación.

#### Reportes (ver `supabase/migrations/20261104020000_financial_reports.sql`)
- **RPC `income_statement(p_from, p_to, p_basis 'despacho'|'pedido', p_client?, p_tax_rate)`**: ventas = `orders.subtotal`; costo de ventas = Kardex (`consumo_pedido` + `salida_venta`) de esos mismos pedidos; mermas/consumo interno; gastos por `due_date` (amount − principal) por grupo; otros ingresos y ajustes de caja de tesorería.
- **RPC `financial_dashboard(p_from?, p_to?, p_documents?)`** (migración `20261119030000`): indicadores del **periodo** (ventas, P&G, márgenes, desperdicio, DSO/DPO/DIO sobre la duración del periodo) vs. periodo anterior (si empieza el día 1: mismos días de los meses anteriores; si no, misma duración); **saldos al corte `p_to`** (caja/bancos = saldo actual − movimientos posteriores, CxC y CxP con pagos hasta el corte, gastos pendientes al corte); inventario, producción y controles **a hoy**. Devuelve `period {from,to,days,prev_from,prev_to,is_today,documents}`; conserva las claves antiguas (`month`/`_90` = periodo). Sin parámetros = mes en curso. Las alertas se arman en el frontend (punto de equilibrio escalado a la duración del periodo).

#### Gastos fijos (ver `supabase/migrations/20261103070000_fixed_expenses.sql`)
- `expense_categories(name, expense_group, puc_code, color)`: sembradas Nómina 5105, Arriendo 5120, Servicios públicos 5135, Créditos 5305 (financiero), Industria y comercio 5115, Transporte 5135, Mantenimientos 5145, Insumos y suministros 5195, No operacionales 5315.
- `recurring_expenses` (plantilla): `amount`, `is_variable`, `frequency`, `due_day`, `start_date`/`end_date`, créditos: `installments_total` + `principal_amount` por cuota.
- `expenses` (ocurrencia): `period_month` (día 1), `due_date`, `amount`, `principal_amount` (créditos: capital, **no es gasto**; gasto = amount − principal), `status`, `paid_date`, `payment_method`, `reference`. Índice único `(recurring_id, due_date)`.
- **RPC `generate_recurring_expenses(p_month)`** (admin, idempotente): crea las ocurrencias del mes desde las plantillas activas; quincenal = día 15 y último; día > fin de mes se ajusta al último; créditos se detienen al llegar a `installments_total`. El panel la llama al abrir cada mes.
- Gastos recurrentes no se borran del mes: se **anulan** (si se borraran, el generador los recrearía). Los ocasionales sí se eliminan.
- RLS: solo `admin`.

#### Cuentas por Cobrar e IVA (ver `supabase/migrations/20261103060000_receivables_and_vat.sql`)
- `clients.payment_terms_days` (0 = contado) y `clients.credit_limit` (null = sin límite; solo **avisa** al crear pedidos).
- `orders`: `subtotal` (antes de IVA) + `tax_amount` = `total_amount`; `apply_vat` (interruptor por pedido, 19%), `payment_terms_days` (por defecto el del cliente), `due_date`, `paid_amount`, `payment_status`.
- **La cuenta por cobrar nace al ENTREGAR** (2026-11-30, migración `20261130040000`): solo los pedidos `entregado` son cartera (Cuentas por Cobrar, `financial_dashboard`, `clients_dashboard`, saldo en la tabla de pedidos). `orders.delivered_at` = momento de la entrega.
- **Vencimiento:** al crear = `delivery_date + plazo` (estimado); al pasar a `'entregado'` el trigger `tr_orders_receivable_fields` lo recalcula = `delivered_at + plazo`. Los anticipos antes de entregar se siguen permitiendo. El aviso de cupo al crear pedidos sigue sumando todos los pedidos abiertos.
- `customer_payments(order_id → RESTRICT, payment_date, amount, withholding_amount, method, reference, notes)`: el trigger `tr_sync_order_payments` recalcula `paid_amount` (= recibido + retención) y `payment_status`; bloquea sobrepagos y pagos a pedidos cancelados. Un pedido con pagos **no se puede borrar**.
- RLS pagos: admin y vendedor leen/registran; solo admin edita/elimina.
- Los precios del pedido se digitan **antes de IVA**.

#### `order_products` (productos que salen de bodega en un pedido)
Ver `supabase/migrations/20261103050000_order_products.sql`.
- `kind` ∈ `insumo` (→ `inventory_item_id`) | `bobina` (→ `raw_material_id`, kg) | `core` (→ `core_id`, und) | `material_core` (→ `core_material_id`, kg); `description`, `unit`, `quantity`, `unit_price`, `subtotal` (generada).
- **RPC `create_order(p_order, p_stretch | null, p_products[])`** (admin/vendedor, atómica): valida stock combinado (stretch + productos de la misma referencia), crea cabecera, el stretch y los productos. **Sin stretch** el pedido pasa de inmediato a `'listo_despacho'`.
- `fn_descontar_inventario_despacho` (al pasar a `'listo_despacho'`) descuenta el stretch (`consumo_pedido`) y cada producto (`salida_venta`, con `order_id`); si falta stock de un producto, **bloquea** el cambio de estado.

#### `raw_materials` (Bobinas Madre de Película en Kg)
```sql
CREATE TABLE public.raw_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  material_type text NOT NULL DEFAULT 'stretch',
  color text NOT NULL DEFAULT 'transparente', -- 'transparente' | 'negro' | 'azul'
  width_cm numeric NOT NULL,                  -- 30, 45, 50, 60 cm (cortes permitidos en film_cut_widths)
  caliber_microns numeric NOT NULL,           -- Calibre en micras (ej: 17), se digita al crear la bobina
  current_stock_kg numeric NOT NULL DEFAULT 0,
  cost_per_kg numeric NOT NULL DEFAULT 0,
  min_stock_alert_kg numeric NOT NULL DEFAULT 50,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

- **RPC `adjust_raw_material_stock(p_raw_id, p_new_stock_kg, p_unit_cost?, p_notes?)`** (solo admin, atómica): conteo físico / inventario inicial de una bobina; Kardex `ajuste_manual` con signo; si sube con `p_unit_cost` recalcula `cost_per_kg` ponderado. **Nunca** usar para compras (esas van por factura).
- **RPC `adjust_core_stock(p_core_id, p_new_units, p_notes?)`** (solo admin): conteo / vaciado de cores armados.

#### `film_cut_widths` (Cortes de bobina madre)
Ver `supabase/migrations/20261104030000_film_cut_widths.sql`. Una bobina se corta en varias pistas:
30 cm → 10, 15, 30 · 45 cm → 15, 45 · 50 cm → 8.3, 10, 12.5, 25, 50 · 60 cm → 15, 20, 30.
- `film_cut_widths(bobina_width_cm, roll_width_cm, rolls_per_pass GENERATED = floor(bobina/rollo + 0.05))`, único por par. Lectura: autenticados; gestión: admin (Inventarios → Bobinas → "Cortes por ancho de bobina").
- **`film_rolls_per_pass(bobina, rollo)`** → rollos por pasada o NULL (tolerancia 0.05 cm, para 8.3). Un ancho **sin cortes configurados** solo admite su mismo ancho.
- Misma regla en frontend: `lib/film-cuts.ts` (web) y `app-operarios/src/filmCuts.ts` (app).

#### `core_materials` (Material de Cores en Kg)
El proveedor vende el cartón de cores **por kg y costo/kg**. Los operarios unen piezas (mano de obra) para armar
las medidas (15, 30, 45, 50, 60 cm...). Ver `supabase/migrations/20261103020000_core_material_kg_assembly.sql`.
```sql
CREATE TABLE public.core_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  current_stock_kg numeric NOT NULL DEFAULT 0 CHECK (current_stock_kg >= 0),
  cost_per_kg numeric NOT NULL DEFAULT 0,      -- Promedio ponderado (lo recalcula cada factura)
  min_stock_alert_kg numeric NOT NULL DEFAULT 20,
  notes text,
  created_at timestamptz, updated_at timestamptz
);
```

#### `core_specifications` (Cores armados por medida, en unidades)
```sql
CREATE TABLE public.core_specifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  length_cm numeric NOT NULL,                 -- Medida del rollo: 8.3, 10, 12.5, 15, 20, 25, 30, 45, 50 cm...
  weight_grams numeric NOT NULL DEFAULT 0,    -- Peso promedio del core armado (g): convierte kg <-> unidades
  standard_cost numeric NOT NULL DEFAULT 0,   -- Costo PROMEDIO por core (material + mano de obra), lo recalcula cada armado
  labor_cost_per_unit numeric NOT NULL DEFAULT 0,  -- Mano de obra de ARMADO por core (COP)
  has_cardboard_part boolean NOT NULL DEFAULT false, -- Lleva una parte de cartón (el resto es plega)
  cardboard_cut_cost_per_unit numeric NOT NULL DEFAULT 0, -- Mano de obra de CORTE DE CARTÓN por core (si aplica)
  core_material_id uuid REFERENCES public.core_materials(id) ON DELETE SET NULL,
  current_stock_units integer NOT NULL DEFAULT 0,
  -- UNIQUE NULLS NOT DISTINCT (core_material_id, length_cm): una medida por material
  -- (45 cm cartón y 45 cm color pueden coexistir; dos 45 cm cartón no)
  min_stock_alert_units integer NOT NULL DEFAULT 30,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);
```

- **RPC `register_core_assembly(p_core_id, p_units, p_notes?)`** (admin u operario, atómica): kg = `units × weight_grams / 1000` (**siempre** por el peso promedio del core armado, no se digitan kg); exige `weight_grams > 0`; bloquea si el material no alcanza; resta kg de `core_materials`, suma unidades, recalcula `standard_cost` por promedio ponderado y registra en Kardex `consumo_armado_core` (kg) + `produccion_core` (unidades).
- **RPC `adjust_core_material_stock(p_material_id, p_new_stock_kg, p_notes?)`** (solo admin): ajuste por conteo físico; Kardex `ajuste_manual` con cantidad **con signo**.
- **Mano de obra separada por oficio** (`supabase/migrations/20261109010000_core_labor_split.sql`): armado (`labor_cost_per_unit`) y corte de cartón (`cardboard_cut_cost_per_unit`, solo si `has_cardboard_part`). Cada `register_core_assembly` inserta en **`core_assembly_labor`** (fecha, medida, unidades, total armado, total corte de cartón, material) para liquidar a los trabajadores; solo admin lee, sin escritura directa. Web: Inventarios → Cores → "3. Mano de obra por pagar" (quincena / mes / personalizado, Excel; `components/admin/inventory/core-labor-summary.tsx`).

#### Trabajadores y pago de mano de obra (`workers`, `worker_earnings`, `worker_payments`)
Ver `supabase/migrations/20261109020000_workers_labor_payments.sql` y `20261109030000_workers_tables_rpcs.sql`.
- `workers`: personas (nombre, cédula, teléfono, `work_type` cores|servicios|ambos, banco/cuenta, activo). Gestión admin. No se borran: se desactivan. **Datos privados (2026-12-03):** la web admin lee la ficha completa con **RPC `admin_list_workers()`** (solo admin; migración `20261203020000`); `worker_payments` embebe solo `workers(full_name)` y el banco se toma de esa lista. Migración **`20261203030000` (PENDIENTE de aplicar tras publicar la web)**: `GRANT SELECT` solo de `id, full_name, work_type, is_active, created_at, updated_at` → operarios/cores (apps 1.x piden solo id y nombre) no pueden leer cédula, teléfono, banco, cuenta ni notas.
- `worker_earnings`: lo causado **por persona** (`kind` armado | corte_carton | servicio, `work_date`, `units`, `rate`, `amount`, `assembly_labor_id`). `worker_id NULL` = **sin asignar**; `payment_id NULL` = **por pagar**. Solo admin lee; escritura solo por RPC.
- `worker_payments`: un pago por persona; `batch_id` agrupa los pagados juntos; `account_id` obligatorio. El trigger `tr_sync_worker_payment_treasury` crea el egreso `pago_mano_obra` (`treasury_movements.worker_payment_id`). **No es gasto del P&G** (la mano de obra ya está en el costo del core).
- **`register_core_assembly(p_core_id, p_units, p_notes?, p_workers?, p_date?)`**: `p_workers = [{worker_id, trade: armado|corte_carton}]`. **Los cores NO se dividen, se divide el dinero** (migración `20261119040000`, pedido del dueño): cada persona queda con el total de cores (`units`) y el valor del oficio se reparte en partes iguales (`amount`, residuo de pesos a los primeros; `worker_earnings.shared_with` = entre cuántos). Un `units` por persona (app ≤ 1.3.0) se ignora. Sin personas de un oficio → una línea **sin asignar**. `p_date` hasta 31 días atrás.
- Corte de cartón: en app y web hay un interruptor **"¿Dividir también el corte de cartón?"** (sí = mismas personas del armado; no = elegir otras o dejarlo sin asignar). En la app viene **apagado** por defecto; en la web, encendido.
- RPC admin: `add_worker_earnings(p_workers [{worker_id, amount?}], p_date, p_kind, p_description, p_amount, p_units?, p_rate?)` (trabajo manual de **una o varias personas**: partes iguales, o `amount` por persona que debe sumar el total; `add_worker_earning` de una persona sigue existiendo), `reassign_worker_earning(p_id, p_splits [{worker_id, amount?}])` (asignar / repartir el **dinero** de una línea por pagar; mismos cores para todos), `delete_worker_earning` (solo por pagar), **`pay_worker_earnings(p_earning_ids[], p_account_id, p_date?, p_method?, p_reference?, p_notes?)`** (bloquea si hay líneas sin asignar o ya pagadas; divide por persona), `annul_worker_payment_batch(p_batch_id)` (devuelve el dinero y las líneas vuelven a por pagar; lo impide si un egreso está conciliado).
- Web: módulo **Trabajadores** (solo admin) y el modal "Registrar Armado" de Inventarios pide las personas y la fecha; componente `worker-split-editor.tsx` (`WorkerShare`, `equalAmounts`, `shareStatus`, `sharesPayload`: búsqueda, marcar todos, $ por persona, partes iguales / valor por persona). App: el modal "Armar cores" pide **quién trabajó** (Hoy/Ayer/Antier y personas, `src/components/WorkerSplit.tsx` = `WorkerPicker`; el armado es obligatorio si hay personas registradas). El operario no ve valores en $.
- Pendiente sugerido: incluir la mano de obra por pagar en las obligaciones del Dashboard financiero.

#### Otros inventarios: `inventory_categories` + `inventory_items`
Cintas, cartón industrial, papel burbuja, zuncho, bolsas, etc. Ver `supabase/migrations/20261103040000_general_inventory_items.sql`.
- `inventory_categories(id, name UNIQUE, display_order)`: chips/filtros del panel; solo admin gestiona.
- `inventory_items(id, category_id → SET NULL, name, sku UNIQUE, unit, current_stock ≥ 0, avg_cost, sale_price, min_stock_alert, is_active, notes)`: cada producto tiene **su propia unidad** (und, rollo, caja, lámina, kg...).
- Entradas: factura de compra con línea `insumo` (`purchase_invoice_items.inventory_item_id`, promedio ponderado de `avg_cost`) o **RPC `adjust_inventory_item_stock(p_item_id, p_new_stock, p_unit_cost?, p_notes?)`** (solo admin; conteo físico / inventario inicial).
- Salidas: **RPC `register_inventory_exit(p_item_id, p_movement, p_quantity, p_notes?)`** (admin y vendedor) con `p_movement` ∈ `salida_venta | consumo_interno | merma_desperdicio`; bloquea si no hay stock.

#### Pedido habitual por cliente: `client_order_templates` + `clients.reorder_days`
Ver `supabase/migrations/20261105010000_multi_stretch_client_templates.sql`.
- `client_order_templates(client_id → CASCADE, position, kind ∈ stretch|insumo|bobina|core|material_core, raw_material_id, core_id, inventory_item_id, core_material_id, weight_grams (solo stretch), quantity, unit_price)`. Es una **plantilla**: no valida stock (eso pasa al crear el pedido). RLS: admin y vendedor.
- `clients.reorder_days`: **quitado de la interfaz** (2026-11-30, pedido del dueño): ya no se digita ni se muestra la alerta "deberían pedir pronto" (web ni app) ni va en el CSV. La columna y `clients_dashboard.reorder` siguen en la base sin uso; `replace_client_templates` no la toca si no viene la clave.
- **RPC `replace_client_templates(p_data)`** (atómica): reemplaza el pedido habitual de los clientes enviados. La usan el editor por cliente y la importación masiva.
- Al elegir el cliente en **Nuevo pedido** (web y app) se carga solo su pedido habitual; botón "Recargar pedido habitual". La app solo carga stretch + insumos (avisa si hay otros tipos).
- Importar / exportar CSV (`lib/client-templates.ts`): columnas `cliente_nit; cliente; tipo; referencia; medida_cm; material_core; peso_g; cantidad; precio`. Se resuelve por nombre (bobina, material, producto o SKU) sin tildes/mayúsculas; NIT sin puntos ni DV; números con formato colombiano (`1.100`, `8,3`). Vista previa con errores por fila antes de aplicar.

#### Estadísticas de clientes: RPC `clients_dashboard(p_from, p_to)` (admin y vendedor)
Pedidos no cancelados por fecha de creación: resumen (ventas sin IVA, pedidos, clientes, ticket, rollos, kg, stretch vs bodega, cobrado, cartera), periodo anterior equivalente, serie diaria, ventas por cliente (con saldo y vencido), rollos por medida, película por tipo, productos de bodega top, estados, **recompra** (según `reorder_days`) e inactivos. Web: Dashboard → Clientes y ventas (`components/admin/clients/clients-dashboard.tsx`); app: `src/screens/ClientsStatsScreen.tsx` (pestaña Clientes). Parámetro **`p_delivered_only`** (migración `20261201030000`, por defecto false = web como antes): la **app la llama con true** → solo pedidos `entregado` por fecha de entrega (`delivered_at`; históricos = fecha del documento).

#### `waste_records` (Desperdicios / mermas)
Ver `supabase/migrations/20261104060000_waste_records.sql`. Documento fuente de toda merma.
- Campos: `waste_date`, `kind` ∈ `bobina` (kg) | `core` (und) | `material_core` (kg) | `insumo` (unidad del producto) con su FK, `item_name`/`unit` (snapshot), `quantity`, `unit_cost` (promedio al registrar), `total_cost`, `reason` (`waste_reason`), `order_id` (desperdicio de producción de un pedido, opcional), `notes`, `status` `activo|anulado` + `annul_reason`, `created_by`.
- **RPC `register_waste(p_kind, p_ref_id, p_quantity, p_reason, p_order_id?, p_notes?, p_date?)`** (atómica): valida stock, descuenta, crea el documento y Kardex `merma_desperdicio` con `waste_record_id`. Roles: admin todo; **operario** bobina/core/material_core (app de planta); vendedor solo insumo.
- **RPC `annul_waste(p_id, p_reason)`** (solo admin): devuelve el stock y deja un Kardex `merma_desperdicio` **negativo** (reverso). **Nunca borrar** registros de desperdicio; el trigger `tr_protect_waste_kardex` impide borrar sus movimientos del Kardex.
- `register_inventory_exit(..., 'merma_desperdicio')` delega en `register_waste` (causa `otro`).
- RLS: lectura admin/operario/vendedor; sin escritura directa (solo RPC). En realtime.
- Reportes: `income_statement.mermas` es **neto** (`SUM(total_cost)`, las anulaciones restan) + `mermas_by_reason`; `financial_dashboard.waste` (costo mes / mes anterior, kg de película desperdiciada vs. usada en pedidos, causa principal). Alertas: `filmWasteWarn` 3 %, `filmWasteCritical` 6 %, `wasteGrowthWarn` +50 %.
- El descuento teórico del pedido (`fn_descontar_inventario_despacho`) **no cambia**: el desperdicio real de producción se registra aparte, asociado al pedido.

#### `inventory_transactions` (Kardex & Auditoría de Movimientos)
```sql
CREATE TABLE public.inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_type text NOT NULL,               -- entrada_compra, produccion_core, consumo_pedido, ajuste_manual, etc.
  raw_material_id uuid REFERENCES public.raw_materials(id) ON DELETE SET NULL,
  core_id uuid REFERENCES public.core_specifications(id) ON DELETE SET NULL,
  core_material_id uuid REFERENCES public.core_materials(id) ON DELETE SET NULL,
  inventory_item_id uuid REFERENCES public.inventory_items(id) ON DELETE SET NULL,
  quantity numeric NOT NULL,                 -- en la unidad del producto si es inventory_item                 -- kg si es raw_material/core_material, unidades si es core
                                             -- ajuste_manual guarda el signo (negativo = salida)
  unit_cost numeric NOT NULL DEFAULT 0,
  total_cost numeric NOT NULL DEFAULT 0,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz DEFAULT now()
);
```

#### Proveedores y Cuentas por Pagar
Ver DDL completo en `supabase/migrations/20261103010000_suppliers_purchase_invoices_payables.sql`.

| Tabla | Propósito | Campos clave |
|---|---|---|
| `suppliers` | Directorio | `nit` (único) + `verification_digit`, `category`, `payment_terms_days`, datos bancarios, `is_active` |
| `purchase_invoices` | Factura de compra | `UNIQUE(supplier_id, invoice_number)`, `cufe`, `issue_date`, `due_date`, `subtotal`, `tax_amount`, `withholding_amount`, `total` (generada), `paid_amount`, `status` |
| `purchase_invoice_items` | Líneas | `item_type` (`bobina`→`raw_material_id`, `core`→`core_material_id` **en kg**, `insumo`→`inventory_item_id` (unidad del producto), `otro` (gasto sin inventario); `core_id` solo en facturas antiguas), `quantity`, `unit`, `unit_cost`, `subtotal` (generada) |
| `supplier_payments` | Pagos / abonos | `amount`, `payment_date`, `method`, `reference` |

- `inventory_transactions.purchase_invoice_id` enlaza el Kardex con la factura que originó el movimiento.
- **RPC `register_purchase_invoice(p_invoice, p_items)`** (solo admin, atómica): crea factura + líneas; por cada bobina suma kg y recalcula `cost_per_kg` por **promedio ponderado**; por cada línea `core` suma kg a `core_materials` con el mismo promedio ponderado; registra `entrada_compra` en Kardex. Vencimiento por defecto = emisión + `payment_terms_days`.
- **RPC `annul_purchase_invoice(p_invoice_id, p_reason)`** (solo admin): exige 0 pagos; resta el stock ingresado y registra `anulacion_compra`. No recalcula el costo promedio hacia atrás.
- **Trigger `tr_sync_invoice_payments`**: recalcula `paid_amount` y `status` al insertar/editar/borrar pagos; bloquea sobrepagos y pagos a facturas anuladas.
- RLS: solo `admin` gestiona todo; `vendedor` puede leer `suppliers`.

---

## 4. ⚖️ Reglas de Negocio Inviolables

1. **Varias medidas de stretch por pedido (cambio pedido por el dueño, 2026-11-05):**
   - Un pedido puede llevar **varias medidas** de stretch fabricado (una fila de `order_items` por medida), p. ej. rollos de 15 cm y de 45 cm en la misma factura. La regla anterior de "una sola medida" quedó **derogada**.
   - `create_order` recibe `p_stretch` como **arreglo** (sigue aceptando un objeto único) y calcula el stock **combinado** (kg por bobina y unidades por core de todas las medidas + productos de la misma referencia) para **avisar** si no alcanza (ver regla 3).
   - Frontend: `lib/stretch-lines.ts` (`analyzeStretch`, misma validación) + `components/admin/orders/stretch-lines-editor.tsx`; app: `src/stretchLines.ts`.
   - Además del stretch, un pedido puede llevar **cualquier cantidad de productos de bodega** (`order_products`). Un pedido puede ser solo de productos (no pasa por planta).
2. **Correspondencia de Medidas:**
   - El pedido se crea eligiendo una **bobina madre con stock** (define color, ancho y calibre) y un **core** cuya medida sea un **corte permitido** de esa bobina (`film_cut_widths`; ej. bobina 60 cm → cores de 15, 20 o 30 cm). `create_order` lo valida con `film_rolls_per_pass`.
   - `custom_length_cm` = medida del rollo (core); `custom_caliber_microns` se copia de la bobina; `bobina_width_cm` y `rolls_per_pass` quedan como snapshot para planta.
   - El consumo **no cambia** por el corte: se descuenta de la bobina exacta el peso real de todos los rollos, `(weight_grams − core) × cantidad / 1000`. Si la cantidad no es múltiplo de los rollos por pasada, el formulario solo **avisa** (pistas sin usar), no bloquea.
3. **Pedidos sin stock (cambio del dueño, 2026-11-30, migración `20261130010000`):**
   - Si no alcanza la **película** (kg de la bobina) o los **cores armados** para el stretch, el pedido **SE CREA** igual y se **avisa** ("Con el inventario actual no alcanza para producir…"): `create_order` devuelve `warnings[]`; web (`stretchAnalysis.stockWarnings`, aviso por medida y sobre el botón, toast al crear) y app (`st.stockWarnings`, aviso por medida y en la barra inferior). Se pueden elegir bobinas **sin stock**.
   - Los **productos de bodega** (`order_products`) **sí** siguen bloqueando por su propia cantidad (al despachar se exige su stock). Al pasar a `listo_despacho` el stretch se descuenta sin bloquear (mínimo 0).
4. **Roles y Flujos de Producción:**
   - Los operarios en la app móvil únicamente ven pedidos en estados: `'en_cola'` y `'en_embobinado'`.
   - Al completar un embobinado en planta, el estado avanza a `'listo_despacho'`.
   - La oficina/admin marca la salida a `'enviado'` y entrega a `'entregado'`.
5. **Peso y Consumo de Película:**
   - `weight_grams` del pedido es el peso total del rollo = peso del core + película.
   - Película por rollo = `weight_grams - core_weight_grams`; kg a descontar = película × cantidad / 1000.
   - El descuento real ocurre en el trigger `fn_descontar_inventario_despacho` al pasar a `'listo_despacho'`, sobre la bobina (`raw_material_id`) y el core (`core_id`) exactos del pedido.
6. **Compras y Proveedores:**
   - Las compras de bobinas/cores deben entrar por **factura de compra** (no editar stock a mano): así quedan proveedor, costo real, Kardex y cuenta por pagar enlazados.
   - Las facturas **no se borran**: se anulan con motivo. Un proveedor con facturas no se elimina: se desactiva.
   - Toda la lógica de stock/costo/saldo vive en la base (RPC + triggers); el frontend solo valida y muestra.
7. **Cores: compra en kg, consumo en unidades:**
   - Compras e inventario del material se digitan en **kg** (`core_materials`). Nunca sumar unidades de core directamente: las unidades solo entran por **armado** (`register_core_assembly`).
   - Costo de un core = `weight_grams/1000 × cost_per_kg` del material + `labor_cost_per_unit` (armado) + `cardboard_cut_cost_per_unit` si `has_cardboard_part`.
   - El pedido descuenta 1 core armado por rollo al pasar a `'listo_despacho'`.

---

## 5. ✅ Estado de Avance Implementado

### A. Módulo de Pedidos (`components/admin/orders-panel.tsx`)
- [x] **Vista por despachar** (por defecto): pendientes de salir (`pendiente`, `en_cola`, `en_embobinado`, `listo_despacho`) ordenados por fecha de entrega; tarjetas clicables (Por despachar, Atrasados, Se entregan hoy, En planta, Listos para despacho); pestañas por estado con conteo, incluido **Entregados**, y **Histórico (Excel)** aparte (los históricos no se mezclan con los pedidos reales); búsqueda por cliente / # / FE / producto, filtro de entrega (atrasados, hoy, 7 días), orden y paginación ("Ver más"). Indicador "Atrasado N d / Hoy / Mañana" y botón **Marcar entregado** para pedidos enviados.
- [x] **Ver pedido completo** (`components/admin/orders/order-detail-modal.tsx`, solo lectura): ícono de ojo en cada fila o clic en el #. Cliente, entrega, recorrido (creado → entregado), rollos con bobina/color/calibre/core/pesos (rollo, core, stretch)/kg/precio, productos de bodega, valores, cobro, pagos, entregas parciales (navega entre padre e hijos), desperdicio y notas.
- [x] Modal con **varias medidas de stretch** (`StretchLinesEditor`, "Agregar otra medida") + **productos de bodega** (`OrderProductsEditor`), total del pedido y creación atómica vía RPC `create_order`.
- [x] Al elegir el cliente se carga su **pedido habitual** (y botón para recargarlo).
- [x] Pedidos solo de productos quedan "Listo Despacho" al crearse; la tabla muestra rollos + productos + total.
- [x] Interruptor **Con IVA / Sin IVA** (19%), plazo de pago editable (prellenado del cliente), desglose subtotal/IVA/total y aviso de cupo excedido; la tabla muestra saldo y vencimiento.

### G. Gastos Fijos (`components/admin/expenses/`)
- [x] Plantillas de gasto fijo por categoría (PUC) con frecuencia, día de pago, vigencia, valor variable y créditos (cuotas + capital/intereses).
- [x] Vista del mes autogenerada: KPIs (gasto, pagado, por pagar/vencido, ventas del mes y % gasto/ventas), lista por categoría con pagar / deshacer / editar / anular, distribución por categoría y grupo, export CSV.
- [x] Gastos ocasionales (pendientes o ya pagados).
- [x] Resumen anual categoría × mes (solo intereses como gasto; capital aparte) con export CSV.

### H. Caja, Bancos y Conciliación (`components/admin/treasury/`)
- [x] Cuentas (caja general, bancos, caja menor con fondo fijo) con saldo automático; movimientos con filtros, soportes (foto/PDF) y export CSV.
- [x] Selección de cuenta en cobros a clientes, pagos a proveedores (web y app) y pago de gastos (sugiere según el medio).
- [x] Caja menor: gasto con soporte y categoría, reembolso por transferencia, % del fondo.
- [x] Cierre diario con conteo por billetes/monedas y ajuste por diferencia; conciliación bancaria con partidas en tránsito, gastos bancarios/4x1000 y deshacer.

### I. Dashboard (`components/admin/finance/finance-panel.tsx`, primer módulo del menú y vista inicial)
- [x] Pestañas: **Indicadores y alertas** y **Estado de resultados** (solo admin) + **Clientes y ventas** (`clients/clients-dashboard.tsx`, admin y vendedor; el vendedor solo ve esta).
- [x] Panel de indicadores: liquidez (cobertura, capital de trabajo, razón corriente, prueba ácida), rentabilidad (márgenes, punto de equilibrio), ciclo de caja (DSO/DPO/DIO), ventas, inventario, producción.
- [x] Alertas tempranas por proceso con severidad (crítico/atención/aviso) e ícono.
- [x] Estado de resultados con filtros (periodo, base despacho/pedido, cliente, comparativo, % renta), detalle por categoría PUC, márgenes, ventas por cliente, Excel e impresión.

### F. Cuentas por Cobrar (`components/admin/receivables/`)
- [x] KPIs: por cobrar, vencido, vence en 7 días, cobrado en el mes.
- [x] Antigüedad de cartera, saldo por cliente, filtros (por cobrar / vencidas / por vencer / pagadas), búsqueda y export CSV.
- [x] Registro de pagos y abonos con retención (botón ReteFuente 2,5%), historial y eliminación (admin).
- [x] Validación en tiempo real del stock de cores con badge de advertencia.
- [x] Selector de **bobina madre en bodega** (solo con stock > 0) en lugar de tipo de stretch fijo; el core se filtra por el ancho de la bobina. Sin campo de micras.
- [x] Validación de **kilos de película** con `computeRoll()`: `((weight_grams - core.weight_grams) / 1000) * quantity <= bobina.current_stock_kg`, con desglose core + película visible en el formulario. Bloquea también si el peso del rollo no supera el peso del core.
- [x] **Eliminación de pedidos** solo en estado **En cola** (botón papelera visible solo ahí; el trigger `tr_orders_delete_only_en_cola` lo exige en la base). Pasado ese estado ya movieron producción, inventario o cartera. `order_items` y `production_logs` caen en cascada; el Kardex queda con `order_id = NULL`.
- [x] Si falla el insert de `order_items`, se borra la orden recién creada (sin pedidos huérfanos).
- [x] Sincronización Realtime con Supabase (`orders`, `core_specifications`, `raw_materials`).
- [x] Filtros por estado (`en_cola`, `en_embobinado`, `listo_despacho`, `enviado`, etc.).

### B. Módulo de Inventarios & Kardex (`components/admin/inventory-panel.tsx`)
- [x] **KPIs Globales:** Kilos totales en bodega, valorización económica en COP, tubos de cartón disponibles y alertas de mínimos.
- [x] **Bobinas Madre:** Creación con calibre (micras) obligatorio; botón **Compra** abre la factura de compra (`InvoiceFormModal` con la bobina prellenada → proveedor, CxP, Kardex y costo promedio); **Ajustar** = conteo físico / inventario inicial / vaciar vía RPC `adjust_raw_material_stock`; eliminación (el historial del Kardex se conserva).
- [x] **Material de cores (kg):** alta/edición (costo/kg, alerta), ajuste por conteo físico (RPC) y vista de cuántos cores de cada medida alcanzan.
- [x] **Cores armados por medida:** material asignado, peso promedio (g), mano de obra por core, costo promedio automático; **Registrar Armado** con desglose material + mano de obra y bloqueo si no alcanza el material.
- [x] **Otros inventarios** (`components/admin/inventory/general-inventory.tsx`): chips por categoría con conteo y alerta, búsqueda, inactivos, valor y margen; nuevo producto con inventario inicial; salida (venta/consumo/merma), ajuste por conteo, edición y gestor de categorías.
- [x] **Kardex:** Historial con filtros, búsqueda y eliminación de registros individuales (no altera el stock actual; los de desperdicio no se borran).
- [x] **Detalle de la operación** (2026-12-03, `components/admin/inventory/kardex-detail-modal.tsx`, RPC **`kardex_movement_detail(p_id)`** admin/vendedor, migración `20261203010000`): clic en la fila o en el ojo. Muestra producto, cantidad con signo, costo unitario/total, fecha y hora, usuario y notas; el documento de origen: **pedido** (cliente, factura/remisión, estado, la línea que usó el producto y botón al pedido completo), **factura de compra** (proveedor, NIT, fechas, total, pagado y líneas, resaltando la de este movimiento), **desperdicio** (causa, estado/anulación) o **armado de cores** (`core_assembly_labor` de la misma transacción: kg, costo, mano de obra y quién armó/cortó, pagado o por pagar); y los **otros movimientos de la misma operación** (mismo `created_at` + usuario = misma transacción).
- [x] **Desperdicios** (`components/admin/inventory/waste-panel.tsx`): filtros (periodo, tipo, causa, anulados), KPIs (costo, kg de película y % sobre lo usado, causa principal), costo por causa, productos con más desperdicio, tabla con pedido asociado, registrar (`WasteFormModal`), anular con motivo y Excel. El P&G muestra las mermas por causa y el panel financiero alerta si el desperdicio de película supera la meta.

### J. Clientes (`components/admin/clients-panel.tsx` + `components/admin/clients/`)
- [x] Directorio (las estadísticas de clientes se movieron al **Dashboard → Clientes y ventas**).
- [x] **Pedido habitual** por cliente (`client-template-modal.tsx`): medidas de stretch + productos + frecuencia en días.
- [x] **Exportar / Importar** pedidos habituales de todos los clientes en CSV (`templates-import-modal.tsx`, vista previa con errores).
- [x] **Estadísticas** (`clients-dashboard.tsx`, se muestra en el Dashboard): KPIs con variación vs. periodo anterior, ventas por día/semana/mes (con tabla), ventas por cliente, rollos por medida, película por tipo, productos de bodega, recompra, inactivos y estados; export Excel.

### K. Trabajadores (`components/admin/workers/`)
- [x] Personas (cores / prestación de servicios) con datos de pago; activar/desactivar; por pagar y pagado del mes por persona.
- [x] **Por pagar** agrupado por día: seleccionar línea, día completo o todo el periodo (semana, semana anterior, mes, personalizado); filtro por persona; líneas **sin asignar** con botón Asignar/Repartir; eliminar errores.
- [x] **Pagar seleccionado**: total y división por persona (con su cuenta bancaria), cuenta de tesorería de la que sale, medio, fecha y referencia → un pago y un egreso por persona.
- [x] **Pagos realizados** por lote con detalle por persona, anular y Excel.
- [x] **Registrar trabajo** abre por defecto **Armado de cores** (igual que la app: medida agrupada por material, cantidad con +10/+25/+50/+100, Hoy/Ayer/Antier o fecha, personas e interruptor de corte de cartón apagado por defecto) con el cálculo en vivo de kg a descontar, stock, mano de obra y costo por core → `register_core_assembly`. Pestaña **Servicio u otro** para trabajos manuales de una o varias personas.

### C. Módulo de Categorías (`app/api/categories/` y `app/(admin)/admin/page.tsx`)
- [x] Categorías 100% en Supabase (`public.categories`); las rutas ya **no** importan Firebase.
- [x] Sin siembra automática (hacía reaparecer categorías borradas). Si la tabla está vacía, el modal ofrece "Cargar categorías predeterminadas" (`POST /api/categories { seed: true }`).
- [x] El modal "Gestionar Categorías" se renderiza fuera de las pestañas: funciona desde cualquier pestaña.
- [x] Las rutas devuelven errores reales y 403 cuando RLS no afecta filas (sin falsos "éxito").

### E. Proveedores & Cuentas por Pagar (`components/admin/suppliers/`)
- [x] Directorio con NIT + DV calculado (algoritmo DIAN), categoría, plazo de pago y datos bancarios; activar/desactivar.
- [x] Facturas de compra multi-línea con IVA 19% sugerido, ReteFuente 2,5% rápida, CUFE y vencimiento automático.
- [x] Ingreso automático a inventario + Kardex + costo promedio ponderado al registrar la factura.
- [x] Pagos parciales/totales con estado automático; anulación con reverso de stock.
- [x] Resumen CxP: total por pagar, vencido, vence en 7 días, compras del mes, antigüedad de saldos y próximos pagos.
- [x] Ficha del proveedor con historial y variación de precios; exportación CSV (Excel) de facturas filtradas.
- [ ] Pendiente sugerido: adjuntar PDF/XML de la factura (Supabase Storage) y alertas de vencimiento por email.

### D. App Móvil de Operarios (`app-operarios/`)
- [x] Autenticación contra Supabase Auth.
- [x] Pantalla de pedidos priorizados para planta.
- [x] **Búsqueda y filtros** (2026-12-03, `src/components/OrderFilterBar.tsx` + lógica en `src/orderFilters.ts`): buscador sin tildes por cliente, medida ("15", "15 cm"), peso, color, productos y notas (admin además #pedido, factura/remisión, contacto y NIT; varias palabras = todas deben coincidir); botón "Filtros" con prioridad (urgentes / alta y urgente), entrega (atrasados / hoy / próximos 7 días), solo entregas parciales y orden (prioridad —por defecto, como antes—, fecha de entrega, más recientes, más rollos). Los contadores de las pestañas reflejan la búsqueda; "Limpiar filtros".
- [x] Modal de cambio de estado en un clic.
- [x] Modal para registrar **cores armados** vía RPC `register_core_assembly` (muestra kg a descontar y bloquea si no alcanza) con **quién trabajó** (`src/components/WorkerSplit.tsx`: fecha Hoy/Ayer/Antier, personas y cores por persona para armado y corte de cartón).
- [x] **Desperdicio en planta** (`src/screens/WasteModal.tsx`, RPC `register_waste`): botón flotante "Desperdicio" y, en el detalle del pedido, "Registrar desperdicio de este pedido" (prellena bobina y pedido). Película, cores o material de cores con causa.
- [x] Avisos no bloqueantes (`src/components/Notice.tsx`) en lugar de `Alert.alert`.
- [x] El detalle del pedido muestra los productos de bodega a "Incluir en el despacho".
- [x] Expo SDK 58. Interfaz con íconos Ionicons (sin emojis), cabecera con secciones-contador y botón flotante "Armar cores".
- [x] Pedido rápido con **varias medidas** y carga automática del **pedido habitual**; tarjetas de planta muestran todas las medidas.
- [x] Fecha de entrega: Hoy / Mañana / Pasado o **Calendario** (`src/components/CalendarModal.tsx`, JS puro: meses adelante, sin días pasados, atajos +1 semana / +15 días / +1 mes) para pedidos a largo plazo.
- [x] Pestaña **Clientes** (admin): estadísticas por rango (7/30/90 días, mes) con la misma RPC `clients_dashboard`.
- [x] **Admin en la app** (barra inferior): pedido rápido (cliente, stretch, insumos, entrega, IVA, plazo) y Proveedores/CxP (KPIs, facturas abiertas/vencidas, registrar pago, nueva factura con bobina / material cores / insumo / otro, IVA y ReteFuente). Reutilizan las mismas RPC que la web.

---

## 6. 📒 Hoja de Ruta Contable (largo plazo)

El objetivo es llevar **toda la contabilidad** de la empresa en el sistema. Toda nueva captura de datos debe respetar:

1. **Documento fuente → asiento:** cada hecho económico nace de un documento (pedido, factura de compra, pago, gasto, ajuste) con fecha, valor, tercero y soporte (`reference`). Los asientos contables (`journal_entries` / `journal_lines`, partida doble) se **generarán** desde estos documentos; nunca digitar contabilidad aparte.
2. **Cuenta PUC en la clasificación:** toda categoría que mueva resultados lleva `puc_code` (ya: `expense_categories`). Pendiente: mapear ventas (4135), costo de ventas (6135), inventarios (1405/1435), CxC (1305), CxP (2205), IVA (2408), retenciones (1355/2365), obligaciones financieras (2105).
3. **Separar gasto de abono a capital, IVA y retenciones:** nunca mezclar en un solo valor (ver `principal_amount`, `tax_amount`, `withholding_amount`).
4. **Terceros con NIT:** clientes (`nit_rut`) y proveedores (`nit` + DV). Pendiente: unificar en una tabla de terceros y exigir NIT para documentos contables; beneficiarios de gastos hoy son texto libre o `supplier_id`.
5. **No borrar documentos con efecto contable:** anular con motivo (facturas, gastos recurrentes); los pagos con historial bloquean borrados (`ON DELETE RESTRICT`).
6. **Tesorería implementada:** todo pago debe llevar `account_id` (de dónde salió / a dónde entró). Pendientes sugeridos: centros de costo (planta / ventas / administración); empleados y nómina detallada (salario, seguridad social, prestaciones, provisiones); cierre de periodo (bloquear edición de meses cerrados); IVA y ReteFuente por periodo para declaraciones.

## 7. ⚠️ Gotchas Conocidos

- **Dependencias (2026-12-03):** Next.js **16.4.6** (corrige los avisos de 16.1.6), jsPDF **4.2.1** + jspdf-autotable **5.0.9** (la 3.0.1 tenía avisos críticos). pnpm 11: `pnpm-workspace.yaml` → `allowBuilds` debe decidir cada paquete con script de instalación (p. ej. `core-js: false`); si queda "set this to true or false", `pnpm install` y `pnpm dev` fallan con `ERR_PNPM_IGNORED_BUILDS`. Avisos restantes de `pnpm audit` vienen sobre todo de `firebase`/`firebase-admin` (catálogo web) y herramientas de compilación.

- **RLS y borrados silenciosos:** un `DELETE`/`UPDATE` bloqueado por RLS **no devuelve error**, solo afecta 0 filas. Siempre encadenar `.select('id')` y comprobar `data.length > 0`.
- **Políticas de borrado:** solo `admin` puede borrar en `raw_materials`, `core_specifications`, `inventory_transactions` y `categories`; `admin` y `vendedor` en `orders`. Ver `supabase/migrations/`.
- **Firebase:** `lib/firebase-admin.ts` ya no tumba las rutas si las credenciales fallan; en ese caso `isFirebaseConfigured = false` y el catálogo web (`/api/products`) devuelve lista vacía. Si el catálogo aparece vacío, revisar `FIREBASE_PRIVATE_KEY` en `.env` (debe ir entre comillas con `\n` escapados).
- **Modales en React Native:** un `<Modal>` tapa el banner global de `NoticeProvider`; dentro de modales usar `<InlineNotice />`.


## 8. 🎨 Convenciones de Diseño y Código

- **Paleta de Colores Corporativa:**
  - Verde Principal (Acciones primarias / Éxito): `#3F8346` (hover: `#2d6332`)
  - Oscuro Principal (Cabeceras / Botones oscuros): `#2E4040`
  - Gris Borde / Separador: `#C8CDC9`
  - Gris Texto Secundario: `#949E97`
  - Fondo Blanco Limpio: `#FDFDFD` o `#FFFFFF`
- **Inputs estándar:** `w-full rounded border border-[#C8CDC9] px-2.5 py-1.5 text-xs focus:border-[#3F8346] focus:outline-none`
- **Labels estándar:** `block text-[10px] font-semibold text-[#949E97] mb-1`
- **Responsive (móvil primero):**
  - Modal: overlay `fixed inset-0 ... p-2 sm:p-4`; panel `max-h-[calc(100dvh-1rem)] overflow-y-auto sm:max-h-[92vh]` y rellenos `p-4 sm:p-6` / `px-4 sm:px-6`.
  - Formularios: nunca `grid-cols-3`+ sin prefijo → `grid-cols-1 sm:grid-cols-3` (y los `col-span-N` hijos como `sm:col-span-N`, o el grid de 1 columna crea columnas implícitas y se desborda). En grids de 12: dar spans de móvil (`col-span-6 sm:col-span-4`).
  - Tablas siempre dentro de `<div className="overflow-x-auto">`.
  - Filas de botones/filtros con `flex-wrap`; cabeceras de módulo `flex flex-col sm:flex-row`.
- **Nunca usar `alert()` / `confirm()` / `Alert.alert`:** en web usar `toast` (sonner) para avisos y `useConfirm()` de `components/admin/confirm-dialog.tsx` para confirmaciones; en móvil `useNotice()` (`notify` / `confirm`) e `<InlineNotice />`.
- **Validación de Código:** Siempre ejecutar `pnpm tsc --noEmit` antes de finalizar cambios para asegurar 0 errores de tipos TypeScript.

---

## 9. 🛠️ Comandos de Desarrollo

```bash
# Iniciar servidor web Next.js
pnpm dev

# Comprobar tipos TypeScript (debe salir limpio)
pnpm tsc --noEmit

# Iniciar app móvil Expo (desde app-operarios)
cd app-operarios
npx expo start
```
