# Nodex: guía rápida para Claude

Responder siempre en español. El detalle de cada módulo, decisiones y pendientes está en `RESUMEN_TECNICO_NODEX.md` (~900 líneas): **no leerlo completo**; buscar la sección con `grep -n "^#" RESUMEN_TECNICO_NODEX.md` y leer solo ese rango. Despliegue: `deploy/GUIA_DESPLIEGUE_ENSAYO.md` y `deploy/GUIA_PASO_A_PRODUCCION.md`. Manual de usuario: `docs/manual-usuario-nodex.html`.

## Proyectos
| App | Ruta | Puerto dev / ensayo | Notas |
|---|---|---|---|
| Backend | `Backend/` | 4000 / 9000 | Express + Sequelize-typescript + Postgres, archivos en Azure File Share, colas BullMQ (Redis) |
| Nodex Trámites | `Frontend/frontend` | 3000 / 9001 | Next 14, color sky; proxy `/api/backend/[...ruta]` + `encabezadosSesion()` |
| Nodex Gastos | `Frontend/gastos` | 3001 / 9002 | Next 14, color emerald; `fetchApi`, zod en `src/schemas/gastos.ts`, acciones que devuelven `{ok, datos \| errores}` |
| Nodex Tramitadores | `Frontend/tramitadores` | 3002 / 9003 | PWA para celular, color indigo; cookie `TOKEN_TRAMITADOR`, API `/api/app-tramitadores` |

Producción desde el 2026-10-23: https://{tramites,gastos,tramitadores}.nodexgpa.com (`/home/desarrolloti/nodex5.0`, PM2 `nodex-api`, `nodex-worker`, `nodex-tramites`, `nodex-gastos`, `nodex-tramitadores`, base `nodex`). Ya no hay ensayo. Puertos, bases de Redis y de Postgres de todo el servidor (Nodex, Tutelas, pruebas de Activos): resumen, sección «Mapa del servidor».
Ramas: `desarrollo` (se trabaja aquí) → `produccion` (lo que corre en el servidor; solo recibe por merge lo ya probado, cuando el usuario lo pida) · `main` es la 4.5 y no se toca.

## ESTA CARPETA ES GESTIÓN DE ACTIVOS
Worktree `nodex_activos`, rama `activos/base` (sale de `desarrollo`). **Antes de cualquier cosa leer `docs/gestion-activos/LEEME_CLAUDE.md`** (instrucciones, decisiones y lista de trabajo) y `docs/gestion-activos/DISENO_GESTION_ACTIVOS.md` (diseño aprobado). Los cambios del día a día de Trámites, Gastos y Tramitadores se hacen en `../nodex_automatizacion` (rama `desarrollo`), no aquí. Backend de esta carpeta: puerto 4100, `REDIS_DB=2`.
La rama `portal` se borró el 2026-11-16 (decisión del usuario): no hay portal de login único.

## Arranque del backend
`authenticate` → `ajustarEsquemaTramitadores()` + `ajustarEsquemaTramites()` → `db.sync()` → `ajustarEsquemaMensajeria()` → `ajustarEsquemaGastos()` → `seedGastos()`. Si un paso falla, `connectDB()` solo imprime "Fallo la Conexion a la base de Datos" y el servidor sigue arriba sin los pasos siguientes: revisar siempre el log.

## Reglas de trabajo
- Código y comentarios en español; los comentarios explican el porqué.
- **Cambios de base:** solo agregar, `ALTER` idempotentes en los `seeds/ajustesEsquema*.ts` (antes o después de `sync()` según el caso), y anotarlos en el resumen y en la guía de ensayo ("Variables por versión").
- Con `underscored: true`, los índices van en `@Table({ indexes })` con nombres de columna.
- Dinero en centavos. Bolsas: `registrarMovimientos`. Estado del gasto: `cambiarEstadoGasto`. Estado del trámite: `cambiarEstadoTramite` / `registrarEstado`. Errores: `ErrorGastos(msg, status)` + `responderError`.
- Includes: en `order` usar `{ model, as }`; con límite y `hasMany`, `separate: true`. `$nested$` en el `where` superior falla.
- Nada de `toLocale*` en componentes de cliente (errores de hidratación): usar los formateadores propios.
- Next 16 / React 19 (desde el 2026-10-24): `cookies()`, `headers()`, `params` y `searchParams` con `await`; `useActionState` + `onReset={conservarCampos}` en los `<form action>`; `useParams<{ id: string }>()`; `ssr: false` solo en componentes de cliente; modales en la dirección con `src/lib/modalesDetalle.ts` (no `router.push`); sin punto y coma, nunca empezar una línea con `(`. Detalle en el resumen, sección "Migración de las tres apps a Next 16".
- Detrás de Nginx no armar URLs con `request.url` (usar `Host` / `X-Forwarded-Proto`).
- Sin textos de ayuda nuevos en las pantallas (decisión del usuario) y sin rediseños no pedidos.

## Validar sin romper nada
- Tipos y lint: `npx tsc --noEmit` y `npm run lint` (ESLint 9; `next lint` ya no existe en Next 16). El build de las tres apps falla con errores. No correr `next build` con el dev server de esa app encendido.
- No arrancar el backend completo (programa WhatsApp). Probar servicios con scripts aislados **fuera de `Backend/`** (sin `nodemon.json`, nodemon vigila toda la carpeta y reinicia el backend del usuario a mitad del arranque): en la raíz del repo, desde `Backend/`, `NODE_PATH=$PWD/node_modules TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.json npx ts-node ../<script>.ts`; terminar con `process.exit` (Redis deja el proceso vivo); borrarlos al terminar.
- Sin efectos reales: no pagos, no WhatsApp, no correos; Azure con stub `require('./services/azureFileStorage').subirArchivo = async()=>{}`. Restaurar los datos de prueba.
- Mac: Redis en `~/redis` (`~/redis/bin/redis-server --daemonize yes --dir ~/redis`); worker aparte: `npx ts-node src/workers/notificacionesWorker.ts`.

## Al terminar un cambio
Agregar al resumen una sección corta (qué, dónde, decisiones del usuario, cambios de base, qué se probó y qué falta) y actualizar "Estado del código y del despliegue". Actualizar el manual si cambia algo visible.
