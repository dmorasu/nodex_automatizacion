# Gestión de Activos: instrucciones para continuar (leer primero)

_Preparado el 2026-11-16. El diseño aprobado está en `DISENO_GESTION_ACTIVOS.md` (misma carpeta): leerlo completo antes de empezar._

**Pruebas pendientes del usuario:** `PRUEBAS_PENDIENTES.md` (misma carpeta). Cuando el usuario pida las pruebas o qué falta probar, mostrársela y ofrecer encender el ambiente de prueba que describe.

## Qué es

**Nodex Gestión de Activos** es una app nueva de Nodex para los procesos del área de Gestión de activos, organizada por **líneas de negocio**. La primera línea es **Finalizaciones Leasing Inmuebles**.

- Un coordinador de procesos hizo un prototipo con Claude a partir del manual operativo. Tiene las pantallas y las reglas de negocio probadas, pero **no tiene servidor**: los datos viven en el navegador.
- Nuestro trabajo es construir el servidor dentro del backend de Nodex y adaptar esas pantallas a una app nueva.
- La app nueva debe permitir crear **trámites, gastos y anticipos desde el caso**, sin cambiar de pantalla.

## Dónde está cada cosa

| Qué | Ruta |
|---|---|
| Esta carpeta (worktree, rama `activos/base`) | `~/Documents/desarrollos/nodex_activos` |
| Carpeta del día a día (rama `desarrollo`) | `~/Documents/desarrollos/nodex_automatizacion` |
| Material del coordinador (**solo lectura, no copiar al repo**) | `~/Documents/desarrollos/nodex_gestionactivos/Recursos/Entrega info app Inmueble/` |
| · Prototipo (Next 16; reglas en `lib/dominio`, contrato de datos en `lib/datos/store.tsx`) | `…/plataforma-finalizaciones/` |
| · Manual técnico (contrato de API, vistas, correos, recordatorios, lista de trabajo) | `…/01 Manual/Arquitectura y manual tecnico V3.docx` (leer con `textutil -convert txt`) |
| · Flujo funcional por etapas | `…/01 Manual/Flujo completo Nodex V3.docx` |
| · Demostración (referencia de comportamiento) | `…/02 Demostracion/Plataforma Finalizaciones V3.html` |
| · Tablas de referencia: actividades, notarías (924), comerciales (220), municipios, festivos, plantillas, permisos, parámetros | `…/03 Tablas/Tablas de referencia para Tecnologia.xlsx` |
| · Datos ficticios para pruebas | `…/04 Datos de prueba/` |

**Datos:** el paquete no trae datos reales de locatarios, y la base real llegará aparte. Las tablas solo traen catálogos (notarías, comerciales, municipios). Esos se cargan con un script que lee el Excel desde su ruta; **el Excel no se sube a git**.

## Las dos carpetas

Son el **mismo repositorio** (`git worktree`), cada una en su rama. Se abren en **dos ventanas de VS Code**.

- **`nodex_automatizacion`** (rama `desarrollo`): los cambios de siempre de Trámites, Gastos y Tramitadores, sus despliegues y el resumen.
- **`nodex_activos`** (rama `activos/base` y las que sigan): solo Gestión de Activos.

**Para traer a Activos lo nuevo de `desarrollo`**, hacerlo seguido, por lo menos después de cada despliegue:

```bash
cd ~/Documents/desarrollos/nodex_activos && git merge desarrollo
```

**Para llevar una etapa terminada a `desarrollo`**, el módulo debe estar apagado en producción con `MODULO_ACTIVOS=no`. Se hace solo cuando el usuario lo pida:

```bash
cd ~/Documents/desarrollos/nodex_automatizacion && git merge activos/base
```

Las ramas deben vivir poco (días o un par de semanas) y fusionarse seguido, para no acumular conflictos en `server.ts`, `middleware/auth.ts`, los seeds y `package.json`.

## Preparar esta carpeta (una sola vez)

Los `.env` y `node_modules` no están en git: hay que crearlos aquí.

1. `cp ../nodex_automatizacion/Backend/.env Backend/.env` y luego cambiar en `Backend/.env`:
   - `PORT=4100`, para que corra a la par con el backend del día a día, que usa el 4000.
   - `REDIS_DB=2`. **Obligatorio:** si no, el worker de esta carpeta tomaría los trabajos de la cola `notifications` del otro.
   - `MODULO_ACTIVOS=si`.
   - Misma base de desarrollo (`nodex_do`). Los cambios del módulo solo agregan tablas y columnas.
2. `cd Backend && npm ci`.
3. Para la app nueva (etapa 1): `Frontend/gestionactivos/.env` con `API_URL=http://localhost:4100/api`, `URL_NODEX_TRAMITES=http://localhost:3000` y `URL_NODEX_GASTOS=http://localhost:3001`.
4. Reglas de `CLAUDE.md` vigentes:
   - No arrancar el backend completo para probar: usar scripts aislados.
   - Nada de envíos reales.
   - Validar con `tsc --noEmit` y lint.

## Decisiones del usuario (no volver a discutirlas)

Están en la sección 1 del diseño. Las más importantes:

- **Arquitectura:**
  - Mismo backend de Nodex (módulo `activos`, tablas con prefijo `activos_`) y frontend propio `Frontend/gestionactivos`.
  - Login propio, con **accesos a Trámites y Gastos** en el menú.
  - **No hay portal:** la rama `portal` se borró el 2026-11-16. Si el resumen técnico menciona «pendiente de pasar a `portal`» o «Portal Nodex», eso ya no aplica: anotarlo así en el resumen.
- **Perfiles:**
  - Dos perfiles nuevos, **separados de los de Trámites y Gastos**: **Administrador Gestión Activos** (`ADMIN_GESTION_ACTIVOS`) y **Coordinador Gestión Activos** (`COORDINADOR_GESTION_ACTIVOS`, administra Gestión de Activos pero **no** Trámites). Ninguno da administración de Gastos ni de Trámites. Diferencia (confirmada): solo el Administrador crea y desactiva líneas; el Coordinador maneja todo lo demás del módulo.
  - El usuario tiene por aparte los tres administradores (`ADMIN_TRAMITES`, `ADMIN_GASTOS`, `ADMIN_GESTION_ACTIVOS`). `ADMIN_GESTION_ACTIVOS` se asigna con una variable propia, `ACTIVOS_ADMIN_CORREOS`; **no** con `GASTOS_ADMIN_CORREOS`.
  - Permisos **por línea**: `COORDINADOR`, `ANALISTA`, `ABOGADO`, `BANCO`.
  - Los usuarios son los que tienen el perfil **Gestión de activos** en Trámites.
- **Líneas** (8, catálogo): Finalizaciones Leasing Inmuebles, Finalizaciones Leasing Vehículos, Daciones en Pago (Daciones es la misma), Diferente Vivienda, Hipotecario, Vehículos Davivienda, Escrituración, Leasing Financiero.
- **Catálogos y terceros:**
  - Corresponsal = `Tramitador` de Nodex.
  - Notarías: catálogo nuevo enlazado a `Entidad`.
  - Locatario = `Clientes`, con `correo` y `tipoIdentificacion` nuevos.
- **Crear desde el caso:** la analista elige el **tipo de trámite** del catálogo y el **tipo de gasto** de cada fila, y puede crear **varios gastos a la vez**. Los campos llegan precargados. Se usan los servicios que ya existen: `crearCargue`, `crearGastoEnTransaccion` y `crearAnticipo`.
- **Envíos:**
  - Correo por SendGrid, desde `finalizacionesinmuebles@`, en cola propia (`activos-correos`) con su worker `nodex-worker-activos`. La cola `notifications` y el programador actual **no se tocan**.
  - Sin WhatsApp en la primera entrega.
  - OCR después.
- **Primera entrega:** completa (operativa, coordinador, banco y portal del locatario).
- **Apps viejas:** `apiInmuebles`/`NodexInmuebles` y `ApiVehiculos`/`NodexVehiculos` se reemplazan sin migrar.
- **Color: turquesa** (cambió del coral el 2026-11-16: al usuario no le gustó el naranja).
  - Tailwind `cyan` como color principal, con acento `teal`.
  - Degradado del saludo y de la franja de los correos: `#5eead4 → #06b6d4 → #0e7490`.
  - Ícono «N» en turquesa, como los de las otras apps.
  - Diseño: el de siempre de Nodex (menú arriba con íconos, saludo con degradado, tarjetas de colores), **sin textos de ayuda** (tampoco los que traía el prototipo: se quitaron el 2026-11-23, también en el portal del locatario; se dejan avisos de una situación concreta y textos legales). Tablas de casos con fila desplegable al estilo de Nodex Gastos.

## Siguiente paso: etapa 0 (sección 7 del diseño)

Lista de trabajo, en orden:

1. [x] Preparar esta carpeta (sección anterior).
2. [x] Agregar `MODULO_ACTIVOS` en `server.ts`: con `no` no se monta nada del módulo y el arranque queda idéntico al de hoy.
3. [x] Crear los modelos en `Backend/src/models/activos/` (el `db.ts` carga `models/**/*`) y `seeds/ajustesEsquemaActivos.ts`:
   - Columnas nuevas en `Clientes` y `Municipios`.
   - Perfiles `ADMIN_GESTION_ACTIVOS` y `COORDINADOR_GESTION_ACTIVOS` (módulo `GESTION_ACTIVOS` en `constantes.ts`, con su lista de asignables) y las 8 líneas.
   - Asignación de `ADMIN_GESTION_ACTIVOS` por `ACTIVOS_ADMIN_CORREOS`.
   - Que **falle con un mensaje claro**, no en silencio.
   - Anotar los cambios en «Variables por versión» de la guía.
4. [x] Script de catálogos desde el Excel de tablas: notarías (enlazadas a `Entidad` por nombre, con un informe de las que no casen), festivos, comerciales y código DANE de los municipios. Sin `--aplicar`, solo informa.
5. [x] Cola `activos-correos`, `workers/activosWorker.ts`, y el programador de recordatorios con job schedulers de BullMQ (BullMQ 5.76 ya los tiene). Debe respetar `MODO_ENSAYO`.
6. [x] Validar:
   - `tsc` del Backend.
   - Ajuste corrido dos veces (debe ser idempotente) contra `nodex_do`.
   - Arranque con `MODULO_ACTIVOS=no` sin cambios.
7. [x] Agregar la sección corta al `RESUMEN_TECNICO_NODEX.md` y mostrarle al usuario lo hecho antes de hacer commit.

**Etapa 0 hecha el 2026-11-16, sin commit** (detalle en la sección «Gestión de Activos, etapa 0» del resumen). Lo que cambió respecto al plan:
- `Entidades` es un catálogo de tipos (una sola «Notaría»): las notarías quedan enlazadas a esa entidad, no una por una.
- La hoja «Municipios» no trae código DANE: sale del ID de las notarías (solo los municipios con notaría lo tienen).
- El ajuste de `Clientes` y `Municipios` corre **siempre** (sus modelos ya declaran las columnas); lo demás solo con `MODULO_ACTIVOS=si`.
- Variables nuevas: `ACTIVOS_EMAIL_FROM`, `ACTIVOS_CORREOS_POR_SEGUNDO`, `ACTIVOS_CRON_RECORDATORIOS`.

Luego viene la **etapa 1**: la app `Frontend/gestionactivos` con login, portada de líneas, accesos a Trámites y Gastos, y la administración de perfiles por línea.

## Etapa 1: entrada y permisos (hecha el 2026-11-16, sin commit)

1. [x] App `Frontend/gestionactivos` (puerto 3004): login, portada de líneas, accesos a Trámites y Gastos.
2. [x] Administración de líneas, perfiles por línea y perfiles generales.
3. [x] API `/me`, `/mis-lineas`, `/lineas`, `/lineas/:id/perfiles`, `/usuarios`, `/catalogos` y `requierePerfilLinea`.
4. [x] Verla en el navegador (aspecto, celular, guardar desde los formularios). Revisada por el usuario el 2026-11-22.
5. [x] Logo, ícono y favicon en turquesa a partir de los de Gastos (edificio en lugar de la billetera).
6. [ ] Operación y banco de cada línea (los llena el Administrador en la app).

Para probarla aquí: backend de esta carpeta en el 4100 con `MODULO_ACTIVOS=si` y `cd Frontend/gestionactivos && npm run dev`. `next dev` crea `AGENTS.md`: borrarlo.

## Etapa 2: Inmuebles en el servidor (en curso)

Plan aprobado el 2026-11-16 (detalle y decisiones en el resumen, sección «etapa 2a»):

1. [x] **2a. Reglas en el servidor:** copia idéntica de `lib/dominio` y `lib/datos` en `Backend/src/services/activos/inmuebles/lib`, pruebas (`npm run test:activos`, 210/210), verificación de copias (`npm run verificar:activos`), actividades sembradas, usuarios de las reglas, equipos fijos y cargo.
2. [x] **2b. Guardar el caso:** tablas de Inmuebles y la capa cargar → aplicar regla → guardar (transacción con bloqueo del caso y sus hermanos del contrato); cambios de configuración guardados y reaplicados al arrancar; catálogos (notarías, comerciales, tarifa, abogados de firma) desde la base.
3. [x] **2c. API** del contrato del manual, con permisos por perfil (el banco sin notas internas): `/api/activos/inmuebles`, probada 34/34.
4. [x] **2d. Cargue inicial** desde el Excel de la base, por lotes, con revisión de fechas (2026-11-17; API `/cargue/revision`, `/cargue`, `/cargues`, `/fechas`). Decidido: persona sin perfil bloquea, código existente se omite, un cargue se deshace si no tiene trabajo hecho.
5. [ ] **2e. Pantallas** en `Frontend/gestionactivos` (copia de las reglas en `lib/inmuebles`, verificada). Decidido: «store por API» (`components/inmuebles/store.tsx` con la forma de `useDatos()` del prototipo; acciones asíncronas que refrescan los casos tocados).
   - [x] Parte 1, operación diaria (2026-11-17): Mi día, Casos, Ficha, Nuevo caso, Gestión masiva.
   - [x] Parte 2, cargue y coordinación (2026-11-17): Control general (con tableros, evolución, facturación y fechas del cargue) y Configuración. Decidido: altas, perfiles y coordinación solo en Administración.
   - [x] Parte 3 (2026-11-17): Mis indicadores, Documentos por revisar, vista del banco (perfil Banco en `/inmuebles`). Pre-revisión simulada apagada en el servidor (`PRE_REVISION_ACTIVA`).
   - [x] Revisar con el usuario textos y detalles de las partes 1 a 3 en el navegador (2026-11-22: el usuario las aprobó sin cambios).
   - [x] Mi día y Ficha más simples (2026-11-17, decisión del usuario: él decide qué se quita del prototipo).
   - [x] Control general y Mis indicadores más simples (2026-11-17), vistos con datos sintéticos.
   - [x] Aspecto de Nodex (letra, botones turquesa, avisos), ficha con relojes e historial unificado, modal para gestionar (también desde Mi día; era panel lateral, cambiado a modal el 2026-11-23 por decisión del usuario) y campana de notificaciones con lo visto en el servidor (2026-11-17). Decidido: panel lateral para trabajar y modal solo para lo corto.
6. [x] **Etapa 3** (2026-11-17): documentos en Azure (`inmuebles/archivos.ts`), correos reales por la cola (`inmuebles/envios.ts`), rebotes por webhook firmado (`services/activos/rebotes.ts`), recordatorios automáticos (`inmuebles/recordatorios.ts`) y configuración sincronizada entre procesos (`sincronizarInmuebles`). Detalle, lo probado y lo pendiente en el resumen, sección «etapa 3».

## Etapa 4: trámites, gastos y anticipos desde el caso (hecha el 2026-11-22; falta probarla con la línea configurada)

1. [x] **4a. Servidor** (2026-11-22): `inmuebles/vinculos.ts`, rutas `/casos/:codigo/vinculos|tramites|gastos|anticipos` y `/beneficiarios`; todo en la transacción de `ejecutar()`. Decidido: crea quien gestiona el caso sin perfil en Gastos; bolsa y forma de pago las elige la analista.
2. [x] **4b. Pantalla** (2026-11-22): pestaña «Trámites y gastos» de la ficha (`components/inmuebles/tramites-gastos.tsx`).
3. [x] **4c. Lo que vuelve al caso** (2026-11-22, `inmuebles/eventosTramites.ts`): trámite finalizado → gestión automática; documento del tramitador → copia en el caso; «Viene del caso…» en el detalle del trámite. Toca Trámites: cambio pequeño, con `MODULO_ACTIVOS=si` y sin frenar al trámite si falla.
4. [ ] Configurar en Administración la operación (en `nodex_do`: «Finalizaciones Leasing Inmuebles», id 8) y el cliente empresarial de la línea Inmuebles, y crear de verdad desde la pantalla.

## Etapa 5: portal del locatario (hecha el 2026-11-22)

1. [x] **5a. Servidor:** `inmuebles/portal.ts`, proceso `src/portalLocatario.ts` (puerto 4101) y `routes/portalLocatario.ts`. Vista armada en el servidor, límite de intentos en Redis, consultas en `activos_inm_consultas_portal`.
2. [x] **5b. App** `Frontend/portal-locatario` (puerto 3005, `.env` con `PORTAL_API_URL`). Decidido: aspecto de Nodex, Nodi, encuesta y autorización de avisos registrada.
3. [ ] Excel del informe del banco: solo si el banco lo pide.

Para verlo aquí: `cd Backend && TS_NODE_TRANSPILE_ONLY=1 npx ts-node src/portalLocatario.ts` (sin la variable, ts-node falla por tipos de otros módulos) y `cd Frontend/portal-locatario && npm run dev`; entrar con un contrato 9788… y su documento (800 + los 6 dígitos del caso, ej. 97880001 / 800880001). Prueba de servidor: `prueba_portal.ts` (devuelve los casos como estaban).

Lo que sigue: etapa 6 (ensayo y producción). **Pruebas en el servidor sobre `nodex_do` instaladas el 2026-11-30** (`/home/desarrolloti/nodex_activos_pruebas`, PM2 `pruebas-*`, puertos 9200–9205, Redis 7; mapa completo en el resumen, «Mapa del servidor»): `deploy/GUIA_PRUEBAS_ACTIVOS.md` (dominios definitivos `gestionactivos.nodexgpa.com` y `finalizaciones.nodexgpa.com`; accesos a Trámites y Gastos apagados por decisión del usuario). Base real ya cargada en `nodex_do` (2.660 casos). **2026-11-30:** el backend hace el trabajo pesado (`inmuebles/indice.ts`, índice en memoria; la ficha pide el caso completo) y el portal pasa a ser **Portal de Inmuebles** para todas las líneas de Inmuebles en `portalinmuebles.nodexgpa.com` (Vehículos tendrá el suyo). Pendiente: aplicarlo en el servidor y, cuando crezca el volumen, paginar Casos y servir calculados tableros e indicadores (detalle en el resumen).

Prueba de servidor: `prueba_vinculos.ts` en la raíz (borra por id todo lo que crea). `limpiar_vista.ts` también borra lo creado desde los casos de prueba.

## Antes de la etapa 4 (referencia)

Antes de empezar: leer la sección 6 del diseño y la regla de frontera (usar `crearCargue`, `crearGastoEnTransaccion`, `crearAnticipo`; el módulo no escribe en tablas de Trámites ni de Gastos). Decidido: el locatario se crea en `Clientes` al crear el primer trámite desde el caso. Después: etapa 5 (portal del locatario como proceso aparte en `finalizaciones.nodexgpa.com`; la vista del banco ya quedó en la 2e parte 3, falta el Excel del informe si el banco pide otro formato) y etapa 6 (ensayo y producción).

Reglas de trabajo de la etapa 2:
- **El reductor del prototipo no valida** (lo hace la pantalla): toda acción pasa por `ejecutar()`, que valida con `inmuebles/validaciones.ts`. Nunca llamar `aplicar` directo desde la API.
- **Decidido (2026-11-16):** el locatario no se crea en `Clientes` hasta que se cree el primer trámite desde el caso (etapa 4).
- **La API nunca confía en el navegador:** campos permitidos en `inmuebles/entrada.ts`; quién, cuándo, origen y lote los pone el servidor; el correo se arma en el servidor desde `{ plantilla }`.
- **No editar las copias de las reglas.** Si algo no compila en el servidor, se declara aparte (`src/types/navegadorActivos.d.ts`) o se adapta afuera (`inmuebles/*.ts`). `npm run verificar:activos` debe pasar siempre.
- **Copiar pantallas del prototipo:** a `components/inmuebles` (imports a `@/lib/inmuebles/…` y `./store`), rutas `/operacion/…` → `/inmuebles/…`, sin `toLocale*`, sin textos de ayuda, y toda acción con `await` (el resultado viene del servidor).
- **Ver las pantallas sin el backend completo:** servidor aislado con solo `/api/activos` (autenticación real) en el 4100, `npm run dev` de la app y Chrome sin ventana por el protocolo de depuración con la cookie `TOKEN` (firmada con `generateJWT`); al terminar, deshacer el cargue de prueba y borrar perfiles temporales.
- **`test:activos` depende de la fecha** (semilla del prototipo): el 2026-11-17 da 209/210 sin cambios en las reglas. Comparar siempre con el resultado del mismo día antes de culpar un cambio.
- **Correos de verdad desde la etapa 3:** toda gestión nueva con `notificacion` o `avisoBanco` deja un correo en `activos_notificaciones` y en la cola. En pruebas, interceptar la cola (`require('./Backend/src/queues/activosQueues').colaCorreosActivos = () => ({ addBulk: async () => {} })`) y `@sendgrid/mail` `send`; Azure en memoria (`subirArchivo`, `obtenerArchivo`, `eliminarArchivo`). Nunca arrancar `activosWorker` con correos en cola en la base de desarrollo.
- **El servidor aislado de pruebas no corre el ajuste de esquema** (`ajustarEsquemaNucleoActivos`, lo corre `connectDB` antes de `sync()`): si una etapa agrega columnas, correrlo una vez con un script antes de probar.
- **Pre-revisión simulada apagada** (`PRE_REVISION_ACTIVA = false` en `inmuebles/reductor.ts`): la del prototipo es simulada. Se prende solo cuando haya lectura real (OCR).
- **El usuario ya tiene datos en `nodex_do`** (perfiles creados desde la app): las pruebas no reemplazan ni borran lo que no crearon.
- Crear o cambiar archivos en `Backend/` reinicia el backend del usuario (nodemon); probar la preparación del módulo antes de dejar cambios que la toquen.



## Al terminar cada etapa

Actualizar la lista de arriba y el resumen técnico. Preguntar al usuario antes de hacer commit, fusionar o desplegar.
