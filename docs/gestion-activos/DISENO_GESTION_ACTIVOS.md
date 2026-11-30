# Nodex Gestión de Activos: diseño

_Aprobado para empezar · 2026-11-16_

## 1. Decisiones tomadas

| Tema | Decisión | Fecha |
|---|---|---|
| Backend | El mismo de Nodex, organizado por módulos. Gestión de Activos es un módulo más (modelos, rutas y servicios propios; tablas con prefijo `activos_`) | 2026-10-27, confirmada 2026-11-16 |
| Frontend | App propia **Nodex Gestión de Activos** (`Frontend/gestionactivos`), con su login (el mismo `POST /auth/login` de Nodex) y **accesos a Nodex Trámites y Nodex Gastos** en el menú. **Sin portal**: la rama `portal` se borró el 2026-11-16 | 2026-11-16 |
| Regla de frontera | El módulo no escribe en las tablas de Trámites ni de Gastos: usa sus servicios (`crearCargue`, `crearGastoEnTransaccion`, `crearAnticipo`) | 2026-10-27 |
| Administración | Dos perfiles nuevos del módulo, **separados de los de Trámites y Gastos** (como `ADMIN_GASTOS` y `ADMIN_TRAMITES`): **Administrador Gestión Activos** (`ADMIN_GESTION_ACTIVOS`) y **Coordinador Gestión Activos** (`COORDINADOR_GESTION_ACTIVOS`). Ninguno da administración de Gastos ni de Trámites. El usuario tiene por aparte los tres administradores (`ADMIN_TRAMITES`, `ADMIN_GASTOS`, `ADMIN_GESTION_ACTIVOS`) | 2026-11-16 |
| Color | **Turquesa** (cyan → teal; degradado `#5eead4 → #06b6d4 → #0e7490`), distinto de Trámites (sky), Gastos (emerald) y Tramitadores (indigo). Primero fue coral; el usuario lo cambió porque no le gustó el naranja | 2026-11-16 |
| Usuarios | Los de Nodex. Hoy entran los que tienen el perfil **Gestión de activos** en Trámites; los permisos se dan **por línea de negocio** | 2026-11-16 |
| Banco | Usuarios de Nodex con el perfil **Banco (consulta)** en la línea; sin Entra ID por ahora | 2026-11-16 |
| Corresponsal | Es el **Tramitador** de Nodex (no hay catálogo nuevo) | 2026-11-16 |
| Notarías | Catálogo compartido nuevo, **enlazado a `Entidad`** de Trámites | 2026-11-16 |
| Correo | SendGrid de Nodex, remitente `finalizacionesinmuebles@` | 2026-11-16 |
| WhatsApp | Ninguno en la primera entrega | 2026-11-16 |
| OCR | Después. En la primera entrega la abogada revisa todo | 2026-11-16 |
| Apps viejas | `apiInmuebles`/`NodexInmuebles` y `ApiVehiculos`/`NodexVehiculos` se reemplazan **sin migrar**; los casos entran por el cargue inicial | 2026-11-16 |
| Alcance de la 1.ª entrega | Inmuebles completo: operativa, coordinador, banco y **portal del locatario** | 2026-11-16 |
| Código | En `nodex_automatizacion`, con ramas cortas que se fusionan a `desarrollo` y el módulo apagado en producción (`MODULO_ACTIVOS`) hasta el ensayo | 2026-11-16 |

## 2. Líneas de negocio

Las líneas son **filas de un catálogo**: agregar una no exige código para que aparezca en la portada y se den permisos. Solo su proceso (etapas, reglas, plantillas) se construye.

| # | Línea | Estado inicial |
|---|---|---|
| 1 | Finalizaciones Leasing Inmuebles | En construcción (primera) |
| 2 | Finalizaciones Leasing Vehículos | Próximamente |
| 3 | Daciones en Pago | Próximamente (Daciones y Daciones en Pago son **una sola** por ahora) |
| 4 | Diferente Vivienda | Próximamente |
| 5 | Hipotecario | Próximamente |
| 6 | Vehículos Davivienda | Próximamente |
| 7 | Escrituración | Próximamente |
| 8 | Leasing Financiero | Próximamente |

## 3. Cómo encaja en Nodex

```
tramites.nodexgpa.com      Nodex Trámites
gastos.nodexgpa.com        Nodex Gastos
gestionactivos.nodexgpa.com Nodex Gestión de Activos  ← nuevo (login, portada con las líneas, accesos a Trámites y Gastos)
tramitadores.nodexgpa.com  App de tramitadores (corresponsales)
portalinmuebles.nodexgpa.com Portal de Inmuebles (público, todas las líneas de Inmuebles; finalizaciones. redirige) ← etapa 5, ampliado el 2026-11-30

Procesos (mismo código del Backend):
   nodex-api              API interna (127.0.0.1), ahora con /api/activos/*
   nodex-worker           cola "notifications" de siempre (sin cambios)
   nodex-worker-activos   cola "activos-correos" + recordatorios programados ← nuevo
   nodex-portal-locatario solo /api/portal-locatario/* ← nuevo, etapa 5
```

**Por qué un worker propio:** los recordatorios de Inmuebles (P2, P4, P6, PNS, P8.1) pueden ser cientos en una mañana. En su propia cola, con límite de velocidad, nunca retrasan un aviso de pago o de trámite. Y no se toca la cola ni el programador que ya funcionan.

## 4. Modelo de datos

Hay tres grupos:
- **Núcleo de Nodex:** se reutiliza; a lo sumo se le agregan columnas.
- **Comunes del módulo:** sirven a todas las líneas.
- **Propias de Inmuebles:** lo que solo existe en ese proceso.

Todo cambio sobre tablas existentes solo agrega (`ALTER … ADD COLUMN IF NOT EXISTS` en `seeds/ajustesEsquemaActivos.ts`).

### 4.1 Núcleo de Nodex: qué se reutiliza

| Tabla | Uso en Activos | Cambio |
|---|---|---|
| `Usuarios` | Analistas, abogadas, coordinación y banco | Ninguno |
| `gastos_roles` + `usuario_roles` | Perfiles `ADMIN_GESTION_ACTIVOS` y `COORDINADOR_GESTION_ACTIVOS` (módulo nuevo `GESTION_ACTIVOS`, con su propia lista de asignables, como `ROLES_GASTOS_ASIGNABLES` / `ROLES_TRAMITES`) | Filas nuevas en el seed |
| `Clientes` | Locatario / deudor / titular (tercero maestro) | **+ `correo`, `tipoIdentificacion`** |
| `Municipios` | Municipio del inmueble y del locatario; regional | **+ `codigoDane`, `abreviatura`** |
| `Tramitador` | Corresponsal | Ninguno |
| `Entidad` | La notaría o la ORIP en el trámite | Ninguno |
| `Operaciones` | Cada línea apunta a su operación (centro de costos) | Ninguno |
| `gastos_clientes_empresariales` | El banco de la línea (Bancolombia, Davivienda) | Ninguno |
| Azure File Share | Documentos: `activos/<línea>/<contrato>/…` | Ninguno |

### 4.2 Catálogos compartidos nuevos

| Tabla | Contenido | Origen |
|---|---|---|
| `nucleo_notarias` | Nombre, municipio, teléfonos, correo, dirección, horario, notario, `entidadId` (FK a `Entidad`) | Hoja «Notarías» (924) |
| `nucleo_festivos` | Fecha y nombre; base de los días hábiles de todo Nodex | Hoja «Festivos» |
| `activos_comerciales` | Gerentes comerciales del banco, por cliente empresarial | Hoja «Comerciales» (220) |

### 4.3 Comunes del módulo (todas las líneas)

| Tabla | Para qué |
|---|---|
| `activos_lineas` | Código, nombre, ícono, color, estado (`ACTIVA` / `PROXIMAMENTE` / `INACTIVA`), `operacionId`, `clienteEmpresarialId`, orden |
| `activos_perfiles_linea` | Usuario × línea × perfil (`COORDINADOR`, `ANALISTA`, `ABOGADO`, `BANCO`), equipo, orden en el reparto, activo; quién y cuándo |
| `activos_movimientos_equipo` | Entradas y salidas de los equipos (nunca se borran) |
| `activos_ausencias` | Ausente, reemplazo, desde, hasta, motivo |
| `activos_actividades` | Por línea: etapa, actividad, nombre en el banco, responsable, equipo, seguimiento y ANS en días hábiles, hitos al entrar y al salir, paso del portal, plantilla, siguientes, guía |
| `activos_parametros` | Por línea: clave, valor, quién cambió |
| `activos_plantillas` | Por línea: código (P1…), asunto, cuerpo, destinatarios, adjuntos |
| `activos_casos` | Línea, código, `clienteId`, `municipioId`, matrícula o placa, estado, actividad, analista, responsable manual, próxima gestión, honorarios y facturación, `datos` (JSONB con los campos propios de la línea) |
| `activos_contactos` | Contactos del caso (nombre, correo, teléfono, orden) |
| `activos_tramos` | Historial de actividades del caso (entrada, salida, responsable, fecha Bizagi): base de los tiempos y del ANS |
| `activos_hitos` | Fechas del proceso que el sistema registra solo |
| `activos_gestiones` | Bitácora: comentario, actividad anterior y nueva, origen (GPA / PORTAL / SISTEMA), `interno`, lote |
| `activos_documentos` | Tipo, archivo en Azure, versión, estado de revisión, observación, quién revisó |
| `activos_notificaciones` | Cada correo: plantilla, destinatarios, estado (EN_COLA / ENVIADO / REBOTADO / ERROR), id de SendGrid |
| `activos_vinculos` | Caso ↔ trámite, gasto o anticipo creado desde el caso (`tipo`, `registroId`, quién y cuándo) |
| `activos_auditoria` | Consultas, descargas, cambios de configuración |

### 4.4 Propias de Finalizaciones Leasing Inmuebles

| Tabla | Para qué |
|---|---|
| `activos_inm_contratos` | Contratos del caso (un caso puede tener varios) |
| `activos_inm_prg` | Hasta 5 PRG por caso; el último es el actual |
| `activos_inm_asignacion_contrato` | Analista de contacto por contrato (único), con su historial |
| `activos_inm_escritura` | Notaría, número y fecha de la escritura, apoderado, tipo de firmante, ORIP, turno, boleta, radicado de catastro |
| `activos_inm_consultas_portal` | Cada consulta del portal del locatario (con el documento cifrado con hash) |
| `activos_inm_cortes_semanales` | Corte de los jueves para el informe de evolución del banco |

> El `schema.prisma` del prototipo sirvió de base. No se usa Prisma: los modelos van en Sequelize, como el resto de Nodex, en `Backend/src/models/activos/`.

## 5. Permisos

**Quién entra a la app:** quien tenga al menos un perfil activo en alguna línea, o el perfil `ADMIN_GESTION_ACTIVOS` o `COORDINADOR_GESTION_ACTIVOS`.

| Perfil | Qué ve y qué hace |
|---|---|
| `ADMIN_GESTION_ACTIVOS` (global) | Todo en la app: crea, edita y activa líneas, configuración del módulo, y da y quita perfiles por línea. **No** es administrador de Gastos ni de Trámites |
| `COORDINADOR_GESTION_ACTIVOS` (global) | Administra la operación de Gestión de Activos en **todas** las líneas (lo del coordinador de línea en cada una, y da y quita perfiles por línea). **No** es administrador de Trámites ni de Gastos. **No crea ni desactiva líneas** (eso es solo del Administrador; confirmado por el usuario el 2026-11-16) |
| `COORDINADOR` (por línea) | Todo en su línea: casos del equipo, reasignar, desistir, configuración, equipos, ausencias, cargue inicial |
| `ANALISTA` (por línea) | Su cola, sus casos, gestiones, documentos, crear trámites, gastos y anticipos desde el caso |
| `ABOGADO` (por línea) | Lo del analista, más revisar documentos y los vistos buenos |
| `BANCO` (por línea) | Solo consulta, sin notas internas (el servidor las filtra) |

**Reglas:**
- Los permisos se revisan **en el servidor**, en cada llamada: un middleware `requierePerfilLinea(linea, perfiles)`.
- Un usuario puede tener perfiles distintos en líneas distintas.
- Crear un trámite o un gasto desde el caso pasa además por los permisos de Trámites y de Gastos de siempre. Por eso el analista debe tener también el perfil **Gestión de activos** en Trámites, y el trámite queda a su nombre y en su área.

## 6. Crear trámites, gastos y anticipos desde el caso

En la ficha del caso, la pestaña **«Trámites y gastos»** tiene tres botones. Cada uno abre una ventana con los datos del caso ya puestos. **La analista elige y confirma; nada se crea solo.**

| Botón | Lo que llega lleno | Lo que elige ella | Servicio que se usa |
|---|---|---|---|
| **Crear trámite** | Cliente (locatario), municipio, matrícula, dirección, operación de la línea, entidad (la notaría o la ORIP del caso), corresponsal si ya hay | **Tipo de trámite** (catálogo de Trámites), fecha de entrega, documentos aportados, y si lleva gastos | `crearCargue([fila])` de `cargueMasivoTramites.ts`: una transacción con trámite y gastos, analista por municipio, historial y aviso a Tesorería |
| **Crear gastos** | Matrícula, cliente, operación, trámite (si se elige uno del caso) | **Tipo de gasto** por fila, valor, concepto, beneficiario, bolsa, forma de pago, reembolsable. **Varias filas a la vez** | `crearGastoEnTransaccion` de `solicitudesGasto.ts` (retención de inmueble incluida) |
| **Solicitar anticipo** | Cliente, matrícula, operación | Valor, concepto, referencia | `crearAnticipo` de `anticipos.ts` |

**Después de crear:**
- Se guarda el vínculo en `activos_vinculos` y en la bitácora del caso queda «Creó el trámite #1234».
- La pestaña muestra el estado vivo de cada trámite, gasto y anticipo, con enlace a Nodex Trámites o a Nodex Gastos.
- En el detalle del trámite sale «Viene del caso COD123 · Finalizaciones Leasing Inmuebles».

**Eventos de vuelta (etapa 4):**
- Trámite finalizado → gestión automática en el caso.
- Boleta o documento que sube el tramitador → copia en los documentos del caso.

## 7. Etapas

### Etapa 0: base técnica (sin efecto visible; no toca lo que funciona)

1. Rama `activos/base` desde `desarrollo`.
2. Variable `MODULO_ACTIVOS=si|no`. Con `no` (producción) no se montan las rutas `/api/activos` ni arranca nada del módulo.
3. Modelos del núcleo del módulo (4.2 y 4.3) en `models/activos/` y `seeds/ajustesEsquemaActivos.ts`:
   - Columnas nuevas en `Clientes` y `Municipios`.
   - Perfiles `ADMIN_GESTION_ACTIVOS` y `COORDINADOR_GESTION_ACTIVOS`, y las 8 líneas.
   - Variable propia **`ACTIVOS_ADMIN_CORREOS`** para dar `ADMIN_GESTION_ACTIVOS` (no se toca `GASTOS_ADMIN_CORREOS`: los administradores de cada app son independientes).
   - Si este paso falla, **detiene el arranque del módulo con un mensaje claro**: no se repite el caso de `connectDB()` que esconde errores.
4. Cargue de catálogos desde las tablas de referencia: notarías (enlazándolas a `Entidad` por nombre; las que no casen quedan para revisar), festivos, comerciales y código DANE de los municipios.
5. Cola `activos-correos` y el proceso `nodex-worker-activos` con límite de velocidad, reintentos con espera y registro en `activos_notificaciones`. Respeta `MODO_ENSAYO`.
6. Programador de recordatorios con **job schedulers de BullMQ** (en Redis, no en memoria), dentro del worker del módulo.
7. Validación: `tsc` del Backend; arranque con `MODULO_ACTIVOS=no` idéntico al de hoy; con `si`, tablas creadas dos veces sin error (idempotente).

### Etapa 1: entrada y permisos

1. **App `Frontend/gestionactivos`:**
   - Next 16, mismo stack que Gastos (copiar su estructura: `fetchApi`, zod, acciones `{ok, datos | errores}`, `src/auth/dal.ts`). Puerto 3004 en desarrollo y 9005 en el servidor. Color turquesa.
   - Login propio con `POST /auth/login` (como Gastos: `X-IP-Cliente`, cookie `TOKEN`, sesión de 7 días, política de contraseña).
   - Portada con el diseño de siempre de Nodex (saludo con degradado, tarjetas de colores; sin textos de ayuda): tarjetas de las líneas del usuario; las «Próximamente» se ven apagadas.
   - En el encabezado, **accesos a Nodex Trámites y Nodex Gastos** (`URL_NODEX_TRAMITES`, `URL_NODEX_GASTOS`), solo si el usuario tiene perfil en esa app.
2. **Administración de perfiles por línea** (`ADMIN_GESTION_ACTIVOS` y `COORDINADOR_GESTION_ACTIVOS`): tabla usuario × línea, con perfil, equipo y orden en el reparto. La lista de usuarios propone primero a los que tienen Gestión de activos en Trámites.
3. API: `GET /api/activos/mis-lineas`, `GET|POST|PUT /api/activos/lineas`, `GET|PUT /api/activos/lineas/:id/perfiles`.

### Etapa 2: Inmuebles en el servidor

- Tablas de 4.4.
- `lib/dominio` del prototipo pasa al backend sin cambiar las reglas: `services/activos/inmuebles/`, con sus pruebas.
- API según el contrato del manual: casos, gestiones, datos, reasignación, documentos, migración y equipos.
- La app cambia `store.tsx` por llamadas a la API.
- Cargue inicial en el servidor, por lotes y en una transacción, con la revisión de fechas.

### Etapa 3: documentos, correos y recordatorios

- Archivos en Azure: carpeta por contrato, el soporte de radicación por PRG, versiones, PDF/JPG/PNG de hasta 10 MB.
- Correos con el texto oficial y los adjuntos.
- Recordatorios en días hábiles que respetan el plazo ampliado.
- Rebote → «Correo electrónico rebotado» en la gestión.

### Etapa 4: trámites, gastos y anticipos desde el caso (sección 6)

### Etapa 5: banco y portal del locatario

- Vista del banco: usuarios de Nodex con el perfil BANCO, y el Excel del informe.
- Portal del locatario como proceso aparte, en `finalizaciones.nodexgpa.com`:
  - Consulta con contrato y documento, con límite de intentos en Redis.
  - Nunca devuelve listados.
  - Carga de documentos, cita de firma, «llámenme».

### Etapa 6: ensayo y producción

- Pruebas por perfil.
- Apagar `apiInmuebles`/`NodexInmuebles` y `ApiVehiculos`/`NodexVehiculos` (respaldo de sus bases antes).
- Cargue de la base real.
- `MODULO_ACTIVOS=si` en producción.

**Después:** lectura de documentos (OCR local), WhatsApp, Finalizaciones Leasing Vehículos y las demás líneas sobre el mismo núcleo.

## 8. Por confirmar

1. **Correos reales del equipo** de Finalizaciones y de Marbel y Michael en el banco.
