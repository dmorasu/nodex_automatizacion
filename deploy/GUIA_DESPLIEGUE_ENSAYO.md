# Despliegue de ensayo de Nodex en nodexgpa.com

Servidor Ubuntu `SRVWEBNOX02` (IP pública `20.186.19.92`, privada `10.0.4.4`) con PM2, donde ya corre la producción actual
(`/home/desarrolloti/nodex4.0`, procesos `apiNodex4.5`, `Nodex4.5` y `worker4.5`, puertos 4000 y 3000, base `nodex`)
y otras apps (Vehículos, Inmuebles: puertos 3001, 3002, 5000, 5001, 6001). Nada de eso se toca.
El ensayo usa la base **`nodex_pruebas`** (copia de producción), **otra base de Redis** (la 1) y los puertos **9000–9003**,
desde la carpeta **`/home/desarrolloti/nodex5.0`**.

| App | Puerto (solo 127.0.0.1) | Dirección pública |
|---|---|---|
| API (backend) | 9000 | https://api.nodexgpa.com (solo `/api/externa`; lo demás da 404: las apps la llaman por dentro) |
| Nodex Trámites | 9001 | https://tramites.nodexgpa.com |
| Nodex Gastos | 9002 | https://gastos.nodexgpa.com |
| Nodex Tramitadores | 9003 | https://tramitadores.nodexgpa.com |
| Worker de notificaciones | — | — |

> **Modo ensayo (`MODO_ENSAYO=si`)**: la base es una copia con teléfonos y correos reales. Con este modo
> no se programan los WhatsApp automáticos, ningún WhatsApp sale a Twilio y todos los correos llegan
> solo a `CORREO_ENSAYO`. **Quitarlo solo cuando el ensayo pase a ser la producción.**

---

## 1. Revisar el servidor (5 min)

```bash
node -v                      # Next 16 pide 20.9 o más (recomendado 22)
pm2 list                     # procesos de producción: anotar los nombres para no tocarlos
sudo ss -tlnp | grep -E ':(80|443|3000|4000|900[0-3]|5432|6379)\b'
redis-cli ping               # PONG
psql --version
```
- Los puertos 9000–9003 deben estar **libres**.
- Si algo ya usa el 80 o el 443 (Apache, otro Nginx), avisar antes de seguir.

## 2. DNS del dominio (hacerlo primero: tarda en propagar)

En el proveedor de nodexgpa.com, crear 4 registros **A** a la **IP pública del servidor**:

| Nombre | Tipo | Valor |
|---|---|---|
| tramites | A | IP del servidor |
| gastos | A | IP del servidor |
| tramitadores | A | IP del servidor |
| api | A | IP del servidor |

Comprobar (debe responder la IP):
```bash
dig +short tramites.nodexgpa.com
```
En Azure: la VM con **IP pública estática** y el grupo de seguridad (NSG) con entrada **80 y 443** abiertos.
**No** abrir 9000–9003.

## 3. Base de datos de ensayo (copia de producción)

Postgres corre en este mismo servidor (IP privada `10.0.4.4`). Producción usa la base `nodex`;
el ensayo usa **`nodex_pruebas`**, recreada como copia de `nodex` y a nombre de `desarrolloti`
(así el backend puede hacer los `ALTER TABLE` de los ajustes de esquema al arrancar).
Hecho el 2026-10-06. Para volver a refrescarla (cerrar antes cualquier pgAdmin conectado):

```bash
cd /tmp && FECHA=$(date +%Y%m%d)
sudo -u postgres pg_dump -Fc nodex_pruebas > /tmp/nodex_pruebas_respaldo_$FECHA.dump   # respaldo
sudo -u postgres pg_dump -Fc nodex > /tmp/nodex_prod_$FECHA.dump                      # solo lee producción
sudo -u postgres dropdb nodex_pruebas
sudo -u postgres createdb -O desarrolloti nodex_pruebas
sudo -u postgres pg_restore -d nodex_pruebas --no-owner --role=desarrolloti /tmp/nodex_prod_$FECHA.dump
sudo mkdir -p /var/backups/nodex && sudo mv /tmp/nodex_*_$FECHA.dump /var/backups/nodex/
```

### 3.1 Asignación de analistas (ANTES del primer arranque)

Al primer arranque, `ajustesEsquemaTramites.ts` crea `Municipios.analistaId` y lo llena **una sola vez**
con: `'Maria Orlinda' → 24`, `'Jenny Velosa' → 45`, `'Johan Diaz' → 55`. Revisar en la copia:

```bash
sudo -u postgres psql -d nodex_pruebas
```
```sql
-- 1) Los ids deben ser de esas tres personas
SELECT id, "nombreUsuario", "correoUsuario" FROM "Usuarios" WHERE id IN (24, 45, 55);

-- 2) El texto de responsable debe coincidir EXACTO (se ignoran espacios al inicio y al final)
SELECT TRIM(responsable) AS responsable, COUNT(*) FROM "Municipios" GROUP BY 1 ORDER BY 2 DESC;
```
Si un nombre aparece distinto (tilde, mayúsculas, otro apellido), corregirlo **antes** de arrancar:
```sql
UPDATE "Municipios" SET responsable = 'Maria Orlinda' WHERE TRIM(responsable) = 'María Orlinda';
UPDATE "Municipios" SET responsable = 'Johan Diaz'    WHERE TRIM(responsable) = 'Johan Díaz';
```
Los municipios con otro responsable (o vacío) quedan sin analista y se asignan después en
Nodex Trámites → Asignación de analistas.

## 4. Código

```bash
# La carpeta ya existe y es de desarrolloti (debe estar vacía para clonar)
git clone -b desarrollo https://github.com/dmorasu/nodex_automatizacion.git /home/desarrolloti/nodex5.0
cd /home/desarrolloti/nodex5.0
```
> El repositorio ya no trae `node_modules` (se sacaron el 2026-10-06): `npm ci` las instala en el paso 6.

## 5. Variables de entorno

### 5.1 `Backend/.env`
```ini
PORT=9000
HOST=127.0.0.1
NODE_ENV=production
JWT_SECRET=<uno NUEVO, distinto al de producción>

# Base de ensayo
DB_HOST=10.0.4.4
DB_PORT=5432
DB_NAME=nodex_pruebas
DB_USER=desarrolloti
DB_PASSWORD=<la del usuario>

# Redis: producción usa la base 0; el ensayo la 1 (cada worker solo ve sus trabajos)
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_DB=1

# MODO ENSAYO: sin WhatsApp reales y todos los correos a CORREO_ENSAYO
MODO_ENSAYO=si
CORREO_ENSAYO=dmora@gomezpinedaabogados.com

# Azure: usar un recurso compartido APARTE para no tocar los archivos de producción
# (los documentos viejos no abrirán en el ensayo; los nuevos sí)
AZURE_STORAGE_CONNECTION_STRING=<la misma>
AZURE_FILE_SHARE_NAME=nodex-ensayo

SENDGRID_API_KEY=<la misma>
EMAIL_FROM=<el mismo>
GASTOS_ADMIN_CORREOS=dmora@gomezpinedaabogados.com
TWILIO_SID=<el mismo>
TWILIO_AUTH_TOKEN=<el mismo>
TWILIO_WHATSAPP_FROM=<el mismo>

CORREO_TESORERIA=grupotesoreria@gomezpinedaabogados.com
CORREO_LEGALIZACION=legalizaciongastos@gomezpinedaabogados.com
CORREO_TORRE_CONTROL=torredecontrol@gomezpinedaabogados.com
CORREO_NOVEDADES_VEHICULOS=novedadesvehiculos@gomezpinedaabogados.com
URL_NODEX_GASTOS=https://gastos.nodexgpa.com
URL_NODEX_TRAMITES=https://tramites.nodexgpa.com

GOOGLE_MAPS_API_KEY=<clave del servidor>
API_KEY_EXTERNA=<una nueva>

# Notificaciones push de la app de tramitadores. Generarlas UNA vez en el servidor con
#   cd Backend && npx web-push generate-vapid-keys
# y conservarlas (pasan iguales a producción): si cambian, los celulares deben volver a abrir la app
VAPID_PUBLIC_KEY=<clave pública>
VAPID_PRIVATE_KEY=<clave privada>
VAPID_CONTACTO=https://tramitadores.nodexgpa.com
```
Crear el recurso compartido `nodex-ensayo` en la cuenta de Azure Storage (Portal → Cuenta de
almacenamiento → Recursos compartidos de archivos → + Recurso compartido).

### 5.2 Frontends (las `NEXT_PUBLIC_` se fijan al compilar: ponerlas ANTES del paso 6)

`Frontend/frontend/.env`
```ini
API_URL=http://127.0.0.1:9000/api
GASTOS_URL=https://gastos.nodexgpa.com
NEXT_PUBLIC_URL_APP_TRAMITADORES=https://tramitadores.nodexgpa.com
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=<clave del navegador>
NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID=
```
`Frontend/gastos/.env` y `Frontend/tramitadores/.env`
```ini
API_URL=http://127.0.0.1:9000/api
```

## 6. Instalar y compilar

```bash
cd /home/desarrolloti/nodex5.0/Backend && npm ci && npm run build
cd /home/desarrolloti/nodex5.0/Frontend/frontend && npm ci && npm run build
cd /home/desarrolloti/nodex5.0/Frontend/gastos && npm ci && npm run build
cd /home/desarrolloti/nodex5.0/Frontend/tramitadores && npm ci && npm run build
```
Usar `npm ci` **sin** `--production`: el build necesita las dependencias de desarrollo.

## 7. Arrancar con PM2

```bash
cd /home/desarrolloti/nodex5.0
pm2 start deploy/ecosystem.ensayo.config.js
pm2 logs nodex-ensayo-api --lines 40
```
En el log deben salir, en este orden aproximado:
- `REST API en el puerto 9000`
- `Conexion Exitosa` (si sale **"Fallo la Conexion a la base de Datos"**, detener con
  `pm2 stop nodex-ensayo-api` y revisar el error de arriba)
- `🧪 MODO ENSAYO: notificaciones automáticas NO programadas…`

Comprobar todo:
```bash
pm2 list                                   # 5 procesos nodex-ensayo-* en "online"
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:9001   # 200 o 307
redis-cli -n 1 keys 'bull:notifications:*' | head   # el ensayo usa la base 1
pm2 save                                   # recordar los procesos tras un reinicio
```

## 8. Nginx y HTTPS

```bash
sudo apt install -y nginx certbot python3-certbot-nginx      # si no están
sudo cp /home/desarrolloti/nodex5.0/deploy/nginx-nodexgpa.conf /etc/nginx/sites-available/nodexgpa
sudo ln -s /etc/nginx/sites-available/nodexgpa /etc/nginx/sites-enabled/nodexgpa
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d tramites.nodexgpa.com -d gastos.nodexgpa.com -d tramitadores.nodexgpa.com -d api.nodexgpa.com
```
Firewall (si `ufw` está activo):
```bash
sudo ufw allow 'Nginx Full'
sudo ufw status            # 9000-9003 NO deben aparecer abiertos
```

## 9. Después del primer arranque

**Primer acceso (descubierto en el ensayo, 2026-10-06):** la producción actual (4.5) no tiene perfiles: al primer arranque se crean los roles en `gastos_roles`, pero **nadie los tiene asignados** y todos los usuarios caen en "Sin acceso". Hay que darle ADMIN a quien administre (por SQL, una sola vez) y desde **Administración** asignar el perfil de cada usuario:
```bash
sudo -u postgres psql -d BASE -c "INSERT INTO gastos_usuario_roles (usuario_id, rol_id, created_at, updated_at) SELECT u.id, r.id, NOW(), NOW() FROM \"Usuarios\" u JOIN gastos_roles r ON r.codigo = 'ADMIN' WHERE LOWER(u.\"correoUsuario\") = 'dmorasu@gmail.com' ON CONFLICT (usuario_id, rol_id) DO NOTHING;"
```


```bash
cd /home/desarrolloti/nodex5.0/Backend
# Estado actual de los trámites (primero sin --aplicar para ver qué cambia)
node dist/scripts/sincronizarEstadoActual.js
node dist/scripts/sincronizarEstadoActual.js --aplicar
```
- En Nodex Trámites → Administración: asignar perfiles **Analista de trámites**,
  **Administrador Torre de control**, **Tesorería - Certificados** y **Dirección de Negocio**.
- Revisar en Asignación de analistas que los municipios tengan su analista (paso 3.1).

## 10. Pruebas del ensayo

1. Entrar a las 3 apps por https (candado válido) con un usuario de cada perfil.
2. Nodex Gastos: crear un gasto → **Programar pago** → con un usuario Dirección de Negocio
   **Aprobar** → en Tesorería → Programados, **adjuntar soporte y confirmar**. Revisar la bolsa,
   el gasto en Pagado y la lista de egresos de Contabilidad.
3. Certificados: pagar directo desde Tesorería - Certificados.
4. Correos: todos deben llegar **solo** a `CORREO_ENSAYO`, con el asunto `[ENSAYO · para …]`.
   En `pm2 logs nodex-ensayo-worker` los WhatsApp salen como "NO enviado".
5. Trámites: desistir, finalizar y programar un trámite; revisar los correos.
6. App de tramitadores desde un celular (https://tramitadores.nodexgpa.com).

## Pasar a producción

Ver [GUIA_PASO_A_PRODUCCION.md](GUIA_PASO_A_PRODUCCION.md): apuntar esta misma instalación a la base `nodex`, quitar el modo ensayo y apagar la 4.5.

## Actualizar el ensayo con cambios nuevos

Todo como `root` (`sudo -i`). La producción 4.5 no se toca.

1. **Respaldar la base del ensayo** (el arranque puede crear tablas y columnas):
   ```bash
   cd /tmp && sudo -u postgres pg_dump -Fc nodex_pruebas > /tmp/nodex_pruebas_antes_$(date +%Y%m%d_%H%M).dump
   ```
2. **Traer el código** y anotar el commit anterior (para volver si hace falta):
   ```bash
   cd /home/desarrolloti/nodex5.0 && git log --oneline -1 && git pull origin desarrollo && git log --oneline -1
   ```
3. **Variables nuevas** del `.env` que pida la versión (ver "Variables por versión" abajo).
4. **Compilar** el backend y las apps que cambiaron, **una por una** (para no quedarse sin memoria). Si un build falla, no seguir:
   ```bash
   cd /home/desarrolloti/nodex5.0/Backend && npm ci && npm run build
   cd /home/desarrolloti/nodex5.0/Frontend/frontend && npm ci && npm run build
   cd /home/desarrolloti/nodex5.0/Frontend/gastos && npm ci && npm run build
   cd /home/desarrolloti/nodex5.0/Frontend/tramitadores && npm ci && npm run build
   ```
5. **Reiniciar** y revisar el log (`Conexion Exitosa`, `🧪 MODO ENSAYO…`; si sale "Fallo la Conexion…", `pm2 stop nodex-ensayo-api` y revisar el error):
   ```bash
   pm2 restart nodex-ensayo-api nodex-ensayo-worker nodex-ensayo-tramites nodex-ensayo-gastos nodex-ensayo-tramitadores --update-env
   pm2 logs nodex-ensayo-api --lines 40 --nostream | grep -v "dotenv@"
   pm2 list
   ```
6. **Volver atrás** si algo sale mal: `git checkout <commit anterior>`, recompilar (paso 4), reiniciar (paso 5) y, si hace falta, restaurar la base:
   `sudo -u postgres pg_restore --clean --if-exists -d nodex_pruebas --no-owner --role=desarrolloti /tmp/nodex_pruebas_antes_XXXX.dump`. Para volver a la versión nueva: `git checkout desarrollo`.

### Variables por versión

**Gastos: seis pedidos del 2026-12-02** (cuentas bancarias de las bolsas, fecha de radicación obligatoria, Cuentas por contabilizar con filtros y Excel, aprobar varios lotes, descargar documentos sin tope de 50, filtros en Contabilidad con egresos "No aplica" y visor de documentos) — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables.** **Cambios de base (los hace el arranque, idempotentes, solo agregan):**
  - `sync()` crea las tablas `gastos_bancos`, `gastos_cuentas_bancarias` (con `banco_id`) y `gastos_saldos_cuentas_bancarias`.
  - Después de `sync()`, `ajustarEsquemaGastos` → `cuentaBancariaDeLasBolsas`: `gastos_bolsas.cuenta_bancaria_id INTEGER REFERENCES gastos_cuentas_bancarias (id) ON DELETE SET NULL`; `egresoQueNoAplica`: `gastos_lotes_pago.egreso_no_aplica_motivo TEXT`, `egreso_no_aplica_en TIMESTAMPTZ`, `egreso_no_aplica_por INTEGER REFERENCES "Usuarios"`; `giroDeDocumentosGasto`: `gastos_documentos.rotacion INTEGER NOT NULL DEFAULT 0`; `bancoDeLasCuentasBancarias`: `gastos_cuentas_bancarias.banco_id INTEGER REFERENCES gastos_bancos (id) ON DELETE SET NULL` (si la tabla ya existía), carga 14 bancos si `gastos_bancos` está vacía y enlaza por nombre las cuentas sin `banco_id`.
- **Revisar después de arrancar:** `SELECT COUNT(*) FROM gastos_bancos;` (14), `SELECT COUNT(*) FROM gastos_cuentas_bancarias;` (0, sin error), `SELECT COUNT(*) FROM gastos_saldos_cuentas_bancarias;` (0), `SELECT COUNT(cuenta_bancaria_id) FROM gastos_bolsas;` (0), `SELECT COUNT(egreso_no_aplica_en) FROM gastos_lotes_pago;` (0) y `SELECT COUNT(*) FILTER (WHERE rotacion <> 0) FROM gastos_documentos;` (0).
- **Después:** Tesorería crea las cuentas bancarias y les asigna las bolsas (Tesorería → Cuentas bancarias).

**Gastos y Trámites: cinco mejoras del 2026-12-02** (caja menor en el cargue en pantalla, varias facturas al legalizar en caja menor, Estado de las bolsas, solicitar reintegro desde el trámite y girar imágenes) — cambian el backend, Nodex Trámites y Nodex Gastos: compilar los tres y reiniciar `nodex-api`, `nodex-tramites` y `nodex-gastos`.
- **Sin variables.** **Cambios de base (los hace el arranque, idempotentes, solo agregan):**
  - Antes de `sync()`, `ajustarEsquemaTramites` → `giroDeDocumentos`: `"DocumentosSolicitud"."rotacion" INTEGER NOT NULL DEFAULT 0`.
  - `sync()` crea la tabla `gastos_legalizaciones_caja_facturas`.
  - Después de `sync()`, `ajustarEsquemaGastos` → `variasFacturasEnCajaMenor`: `gastos_legalizaciones_caja.numero_factura` de `VARCHAR(50)` a `VARCHAR(250)`; y `reintegroDesdeElTramite`: `gastos_reintegros.solicitado_en_tramite BOOLEAN NOT NULL DEFAULT false`.
- **Revisar después de arrancar:** `SELECT character_maximum_length FROM information_schema.columns WHERE table_name = 'gastos_legalizaciones_caja' AND column_name = 'numero_factura';` (250), `SELECT COUNT(*) FROM gastos_legalizaciones_caja_facturas;` (0, sin error) y `SELECT COUNT(*) FILTER (WHERE solicitado_en_tramite) FROM gastos_reintegros;` (0).

**Gastos: legalizar en caja menor gastos con varias placas (2026-11-23)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables.** **Cambio de base (lo hace el arranque, idempotente, solo amplía):** `ajustarEsquemaGastos` → `placaConVariasPlacas` amplía `gastos_legalizaciones_caja.placa` de `VARCHAR(20)` a `VARCHAR(100)` (ampliar no reescribe la tabla).
- **Revisar después de arrancar:** `SELECT character_maximum_length FROM information_schema.columns WHERE table_name = 'gastos_legalizaciones_caja' AND column_name = 'placa';` (100) y legalizar en Caja menor un gasto con varias placas.

**Nodex Monitor (2026-11-22)**: servicio aparte (systemd, usuario `nodexmon`, `/opt/nodex-monitor`). No se compila ni se reinicia nada de Nodex. Instalación y actualización en `deploy/monitor/INSTALACION.md`.
- **Variables solo en `/opt/nodex-monitor/.env`** (plantilla en `Monitor/.env.example`); el `.env` del backend no cambia. **Sin cambios de base.**
- **Revisar después:** `systemctl status nodex-monitor`, entrar a `https://monitor.nodexgpa.com` y usar **Probar avisos** (debe llegar el correo y el WhatsApp).

**Gestión de Activos: 21 líneas por flujo, documentos en su propio recurso de Azure y documentos del trámite sin copia (2026-11-23, rama `activos/base`)** — cambian el backend y Nodex Gestión de Activos (solo con `MODULO_ACTIVOS=si`): compilar los dos y reiniciar `nodex-api` y la app de Activos.
- **Variable nueva:** `ACTIVOS_AZURE_SHARE=gestionactivos` en `Backend/.env` (en desarrollo, `gestionactivos-dev`). Recurso compartido propio para los documentos de los casos, en la misma cuenta de Azure (`AZURE_STORAGE_CONNECTION_STRING`); el backend lo crea en la primera subida. Sin la variable los documentos siguen en `AZURE_FILE_SHARE_NAME`, dentro de `activos/`, como antes. Carpetas: `<flujo>/<código de la línea>/<contrato>/` (ej. `inmuebles/finalizaciones-leasing-inmuebles/123456/`). Los documentos cargados antes siguen donde están y se abren igual.
- **Cambio de base (lo hace el arranque, idempotente, solo agrega):** antes de `sync()`, `activos_lineas.flujo VARCHAR(20)`; después, `sembrarLineas` crea las 13 líneas que faltan (21 en total) y, una sola vez, renombra y reordena las 8 anteriores si conservan nombre y orden de entonces (FINALIZACIONES_LEASING_INMUEBLES → «Finalizaciones Leasing Día a Día»; los códigos no cambian).
- **Revisar después de arrancar:** `SELECT codigo, nombre, flujo, orden FROM activos_lineas ORDER BY orden;` (21 filas, ninguna sin flujo) y subir un documento a un caso: debe quedar en el recurso `gestionactivos`.

**Trámites: desactivar tipos de trámite en Catálogos (2026-11-18)** — cambian el backend y Nodex Trámites: compilar los dos y reiniciar `nodex-api` y `nodex-tramites`.
- **Sin variables.** **Cambio de base (lo hace el arranque, idempotente, solo agrega):** antes de `sync()`, `ajustarEsquemaTramites` → `tiposDeTramiteActivos` agrega `"Tramites"."activo" BOOLEAN NOT NULL DEFAULT true` (todos los tipos quedan activos).
- **Revisar después de arrancar:** `SELECT COUNT(*) FILTER (WHERE activo) AS activos, COUNT(*) AS total FROM "Tramites";` (los dos iguales).

**Gastos, Trámites y Tramitadores: varias facturas, Egresos con filtros, caja menor desde el trámite y comentario de la factura (2026-11-18)** — cambian el backend y las tres apps: compilar los cuatro y reiniciar `nodex-api`, `nodex-tramites`, `nodex-gastos` y `nodex-tramitadores` (también va el aviso de soportes por revisar y el correo a Legalización del mismo día).
- **Sin variables.** **Cambios de base (los hace el arranque, idempotentes, solo agregan):** antes de `sync()`, `ajustarEsquemaTramites` agrega `"DocumentosSolicitud"."comentario" TEXT`; `sync()` crea la tabla `gastos_facturas_detalle` (cada factura de un gasto: `factura_id` → `gastos_facturas` con borrado en cascada, `orden`, número, tercero y valor; índice `gastos_facturas_detalle_factura`); `ajustarEsquemaGastos` amplía `numero_factura` de `gastos_facturas` y `gastos_solicitudes` de `VARCHAR(50)` a `VARCHAR(250)` (ampliar no reescribe la tabla). Las facturas ya registradas no tienen filas de detalle y se siguen viendo igual.
- **Revisar después de arrancar:** `SELECT to_regclass('gastos_facturas_detalle');` (no nulo) y `SELECT character_maximum_length FROM information_schema.columns WHERE table_name = 'gastos_facturas' AND column_name = 'numero_factura';` (250).

**Seguridad: Next 16.4.6 y dependencias del backend (2026-11-16)** — cambian solo los `package.json` / `package-lock.json` del Backend y de las tres apps: en cada uno **`npm ci`** (las dependencias cambiaron) y compilar; reiniciar `nodex-api`, `nodex-worker`, `nodex-tramites`, `nodex-gastos` y `nodex-tramitadores`.
- **Sin variables ni cambios de base.** **Revisar después:** `node -p "require('next/package.json').version"` en cada app debe decir 16.4.6, y entrar a las tres apps y subir un documento.

**Gestión de Activos, etapa 0 (2026-11-16, rama `activos/base`)** — cambia solo el backend. Mientras el módulo esté apagado, compilar y reiniciar `nodex-api`; **no** registrar `nodex-worker-activos` en PM2.
- **Variables:** `MODULO_ACTIVOS` (`si` lo enciende; en producción **no definirla** o `no` hasta el ensayo del módulo). Solo con el módulo encendido: `ACTIVOS_ADMIN_CORREOS` (correos del primer Administrador Gestión Activos, separados por coma; no es `GASTOS_ADMIN_CORREOS`), `ACTIVOS_EMAIL_FROM` (remitente verificado en SendGrid, ej. `Finalizaciones Leasing Inmuebles <finalizacionesinmuebles@…>`; sin ella los correos quedan en `ERROR`), y opcionales `ACTIVOS_CORREOS_POR_SEGUNDO` (5) y `ACTIVOS_CRON_RECORDATORIOS` (`0 7 * * 1-5`, hora de Colombia). Si el worker del módulo comparte Redis con otro entorno, `REDIS_DB` distinto.
- **Cambios de base (los hace el arranque, idempotentes):** **siempre**, antes de `sync()`: `Clientes.correo VARCHAR(255)`, `Clientes.tipoIdentificacion VARCHAR(10)`, `Municipios.codigoDane VARCHAR(5)`, `Municipios.abreviatura VARCHAR(10)` (nulas). **Solo con `MODULO_ACTIVOS=si`:** `sync()` crea `nucleo_notarias`, `nucleo_festivos` y las 17 tablas `activos_*`; se agregan los perfiles `ADMIN_GESTION_ACTIVOS` y `COORDINADOR_GESTION_ACTIVOS` en `gastos_roles` y las 8 líneas en `activos_lineas`. Si ese paso falla, el log dice «❌ Gestión de Activos · <paso>: …» y solo el módulo queda apagado.
- **App Nodex Gestión de Activos (etapa 1, solo con el módulo encendido):** `Frontend/gestionactivos` con `.env` (`API_URL=http://127.0.0.1:<puerto del backend>/api`, `URL_NODEX_TRAMITES`, `URL_NODEX_GASTOS`), `npm ci && npm run build`, PM2 `nodex-gestionactivos` en el **9005** (`next start -p 9005`) y Nginx para `gestionactivos.nodexgpa.com` (con `X-Real-IP`, como Gastos). Pruebas sobre `nodex_do` y paso a producción: `deploy/GUIA_PRUEBAS_ACTIVOS.md`.
- **Etapa 2a (solo con el módulo encendido):** el arranque agrega `activos_perfiles_linea.cargo` y `horario`, pasa `activos_actividades.orden` a decimal y llena las 36 actividades de Inmuebles. `esbuild` es solo de desarrollo (`npm run test:activos`).
- **Etapa 2b (solo con el módulo encendido, antes de `sync()`):** columnas nuevas en `activos_casos` (`locatario`, `documento`, `version`), `activos_gestiones` y `activos_documentos` (`clave`, `datos`; los campos del archivo en Azure pasan a aceptar vacío); `sync()` crea `activos_inm_contratos`, `activos_inm_prg`, `activos_inm_asignacion_contrato`, `activos_inm_asignacion_historial` y `activos_cambios_config`.
- **Etapa 2c (solo con el módulo encendido):** `activos_casos.derivados` y `derivados_fecha` (antes de `sync()`). API nueva en `/api/activos/inmuebles`.
- **Etapa 2d (solo con el módulo encendido):** `activos_casos.cargue_id INTEGER` (antes de `sync()`); `sync()` crea `activos_cargues`. El Excel del cargue inicial sube hasta 25 MB (igual que `client_max_body_size` de Nginx); 3.000 casos tardan ~15 s, dentro de `proxy_read_timeout 120s`.
- **Etapa 2e (solo con el módulo encendido):** sin cambios de base. La app `Frontend/gestionactivos` tiene dependencias nuevas (`jszip`, `d3`): `npm ci` antes de `npm run build`.
- **Etapa 3 (solo con el módulo encendido):** `activos_notificaciones.gestion_clave VARCHAR(80)` (antes de `sync()`; `sync()` crea su índice). **Desde aquí los correos de Inmuebles salen de verdad** (en cola, por el worker): sin `nodex-worker-activos` quedan EN_COLA y la tarea programada los vuelve a encolar. Variables: `ACTIVOS_EMAIL_FROM` (remitente, ya de la etapa 0, obligatorio para enviar), `ACTIVOS_AZURE_CARPETA` (opcional, carpeta raíz en Azure, por defecto `activos`) y `SENDGRID_WEBHOOK_LLAVE_PUBLICA` (llave de verificación del «Signed Event Webhook» de SendGrid; sin ella el webhook responde 503 y los rebotes no se registran). En SendGrid → Mail Settings → Event Webhook: URL `https://<dominio del backend>/api/activos-eventos/sendgrid`, eventos Bounced, Dropped (y Blocked), y activar la firma. Nginx debe dejar pasar esa ruta al backend (va por `/api/`). En el ensayo con `MODO_ENSAYO=si` todo correo va solo a `CORREO_ENSAYO` (ver `correos.ts`). Los documentos suben hasta 10 MB (debajo de los 25 MB de Nginx).
- **Campana de notificaciones de Inmuebles (solo con el módulo encendido):** tabla nueva `activos_notificaciones_vistas` (usuario, línea y `visto_hasta`, índice único por usuario y línea). La crea `sync()` desde su modelo; no hay `ALTER`. Sin variables nuevas.
- **Etapa 4 (solo con el módulo encendido):** sin cambios de base (usa `activos_vinculos` y `activos_casos.cliente_id`). Toca Trámites (cambio de estado, documentos del tramitador y detalle) solo con `MODULO_ACTIVOS=si`: compilar también la app de Trámites. Antes de usarla, el Administrador elige en Administración la operación y el cliente empresarial de la línea Inmuebles.
- **Etapa 5, portal del locatario (solo con el módulo encendido):** tabla nueva `activos_inm_consultas_portal` (la crea `sync()`). **Proceso nuevo** `nodex-portal-locatario` (`node dist/portalLocatario.js`, escucha solo en `127.0.0.1`, puerto `PORTAL_LOCATARIO_PORT`, 4101 por defecto) y **app nueva** `Frontend/portal-locatario` (`npm ci && npm run build`, `next start -p <puerto>`, PM2 `nodex-portal-app`) con su `.env`: `PORTAL_API_URL=http://127.0.0.1:<PORTAL_LOCATARIO_PORT>/api/portal-locatario`. Backend: `PORTAL_LOCATARIO_SECRET` (secreto largo propio; firma la sesión del locatario y la huella del documento; sin ella usa `JWT_SECRET` con un sufijo) y `PORTAL_LOCATARIO_PORT`. Nginx: `finalizaciones.nodexgpa.com` → la app del portal, con `X-Real-IP`, `X-Forwarded-Proto` y `client_max_body_size 25m`; la API del portal **no** se publica. Redis: el límite de intentos usa el mismo `REDIS_DB` del módulo.
- **Después de encenderlo:** catálogos con `node dist/scripts/cargarCatalogosActivos.js "<ruta del Excel de tablas>"` (revisión) y luego con `--aplicar`; worker con PM2 `nodex-worker-activos` (`dist/workers/activosWorker.js`).

**Gastos: perfil Torre de control - Gastos y tipos de cuenta de cobro (2026-11-13)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables.** **Cambios de base (los hace el arranque, idempotentes):** `seedGastos` agrega el perfil `TORRE_CONTROL_GASTOS` en `gastos_roles`; `ajustarEsquemaGastos` agrega `gastos_cuentas_cobro.tipo VARCHAR(30) NOT NULL DEFAULT 'POR_PAGO'` (las cuentas que ya existen quedan "por pago"). Después, asignar el perfil a mano en Nodex Gastos → Usuarios.

**Varias placas por trámite (2026-11-12)** — cambia el backend, Nodex Trámites y Nodex Gastos: compilar los tres y reiniciar `nodex-api`, `nodex-tramites` y `nodex-gastos`.
- **Sin variables.** **Cambios de base (los hace el arranque, idempotentes):** `sync()` crea la tabla `solicitud_tramite_placas` (una fila por placa del trámite, con índice `varchar_pattern_ops`); después `placasDeLosTramites()` la llena con los trámites que aún no tienen filas, separando lo que se escribió en la placa ("JUY118-JUY116", "ABC123 y DEF456"); y `gastos_solicitudes.placa` pasa de `VARCHAR(20)` a `VARCHAR(100)` (ampliar no reescribe la tabla). En desarrollo: 2.111 trámites → 2.739 placas.
- **Revisar después de arrancar:** `SELECT count(*), count(DISTINCT solicitud_tramite_id) FROM solicitud_tramite_placas;` (los trámites deben ser casi todos los que tienen placa).

**Facturas del tramitador subidas antes del pago (2026-11-11)** — cambia solo el backend: compilarlo y reiniciar `nodex-api` (va en el mismo despliegue que los cambios de Gastos del mismo día).
- **Sin variables ni cambios de base.** Después de reiniciar, recuperar las que ya quedaron solo en el trámite: en `Backend`, `node dist/scripts/pasarFacturasDelTramiteAGastos.js` (revisión: en producción el 2026-11-11 listaba GAS-2026-000214, 000375, 000376 y 000470) y luego con `--aplicar`. Quedan en Legalización → Soportes de tramitadores.

**Gastos: reversar cuentas de cobro, bolsa en las cuentas, Cajas menores en Contabilidad y adjuntar la cuenta al legalizar (2026-11-11)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Base:** el arranque agrega a `gastos_reembolsos_caja` las columnas `contabilizado_en`, `documento_contable` y `contabilizado_por` (`contabilizacionReembolsosCaja` en `ajustesEsquemaGastos.ts`; solo agrega). Sin variables. Comprobar: `sudo -u postgres psql -d nodex -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'gastos_reembolsos_caja' AND column_name LIKE 'contabiliza%' OR column_name = 'documento_contable'"`.
- Pruebas: Legalización → Cuentas de cobro muestra la columna Bolsa (también en Tesorería y Contabilidad); en la CDC 109_2026 SUFI, **Reversar legalización** con el motivo → la bolsa 1305 baja $2.406.588 (movimiento REVERSO), la cuenta queda en Borrador y sus gastos En cuenta de cobro; después anularla (gastos a Facturado) si es lo que corresponde. Contabilidad → **Cajas menores** → abrir RCM-2026-000001 → **Contabilizar** con el documento de SIESA → en Tesorería → Caja menor → reembolsos sale "Contabilizado". Legalizar una cuenta adjuntando el archivo de la cuenta de cobro y verlo en Documentos.

**Novedad de pago en lugar de Sin fondos (2026-11-03)** — cambian el backend y Nodex Gastos: compilar **los dos a la vez** y reiniciar `nodex-api` y `nodex-gastos` (la ruta `POST /api/gastos/solicitudes/sin-fondos`, ya en producción, pasa a `/novedad-pago`: con solo uno de los dos el botón falla).
- **Sin variables ni cambios de base.** Las notas "sin fondos" que ya hay en el historial no cambian. Pruebas: en Tesorería → Por pagar, Novedad de pago con cada motivo (Otro sin observación debe pedirla) y ver la nota en el historial del gasto.

**Agenda solo de consulta para Gestión de activos, fecha del analista y arrastrar paradas (2026-11-03)** — cambian el backend y Nodex Trámites: compilar los dos y reiniciar `nodex-api` y `nodex-tramites`.
- **Sin variables ni cambios de base.** Pruebas: con Gestión de activos la agenda no deja reservar ni cancelar; Agregar a la ruta un trámite programado para otro día se rechaza con la fecha; Asignar desde "Sin mensajero" un trámite con fecha en otro día se rechaza; en Rutas, arrastrar una tarjeta cambia el orden (y queda guardado al recargar).

**Pagado por tramitador en lugar de Reintegros por tramitador (2026-11-03)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos` (va con el pagado por estado del trámite de Indicadores).
- **Sin variables ni cambios de base.** La ruta `GET /api/gastos/reintegros-tramitador` desaparece (la reemplaza `/pagado-tramitador`); las direcciones de las pantallas no cambian. Pruebas: con Tesorería y con un Analista de Tesorería, Tesorería → Pagado por tramitador; abrir un tramitador; filtrar por estado del trámite y "Con saldo por justificar"; Descargar Excel (hojas Por tramitador y Detalle); igual en Legalización y Contabilidad.

**Indicadores: pagado por estado del trámite (2026-11-03)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables ni cambios de base.** Pruebas: Indicadores muestra la sección con barras y tabla; con los filtros de bolsa y fecha cambian los valores; lo pagado con trámite más lo pagado sin trámite da el "Pagado" de arriba; Descargar Excel baja las hojas Resumen y Gastos con los mismos filtros.

**Diligencias de la ruta en Reportados como realizados (2026-11-03)** — cambia solo el backend: compilarlo y reiniciar `nodex-api`.
- **Sin variables ni cambios de base.** Pruebas: un mensajero finaliza una diligencia como Realizado (aparece en Reportados como realizados → Pendientes, con el correo de realizado) y otra como No realizado (comentario con el motivo en la pestaña Tramitador del trámite).

**Tramitador del gasto desde el trámite, "Sin fondos" en Tesorería y liquidaciones en el cargue masivo (2026-11-03)** — cambian el backend, Nodex Gastos y Nodex Trámites: compilar los tres y reiniciar `nodex-api`, `nodex-gastos` y `nodex-tramites`.
- **Sin variables nuevas ni columnas.** `ajustarEsquemaGastos()` (después de sync, idempotente) llena `gastos_solicitudes.tramitador_id` de los gastos que no lo tienen con el tramitador actual de su trámite (sin los anulados). Antes de desplegar, ver cuántos va a llenar:
  `sudo -u postgres psql -d nodex -c "SELECT COUNT(*) FROM gastos_solicitudes g JOIN \"SolicitudTramites\" t ON t.id = g.solicitud_tramite_id WHERE g.tramitador_id IS NULL AND t.\"tramitadorId\" IS NOT NULL"` (después del arranque debe dar 0, salvo anulados).
- Pruebas: asignar el tramitador a un trámite con un gasto Solicitado sin tramitador (el gasto lo toma y su historial dice "Tramitador … asignado desde el trámite"); cambiarlo (el gasto sin pagar cambia; uno pagado con tramitador no); en Tesorería → Por pagar, marcar gastos con **Sin fondos** (nota en el historial, siguen en Solicitado); cargue masivo de gastos y subir las liquidaciones por nombre de archivo.
- Para volver: el commit anterior no usa nada nuevo (los tramitadores llenados se quedan, son los del trámite).

**IVA en las solicitudes de factura (2026-10-31)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables nuevas.** `ajustarEsquemaGastos()` (después de sync, idempotente) agrega `gastos_anticipos.iva_porcentaje DECIMAL(10, 6)` e `iva_valor DECIMAL(15, 2)` (nulas) y `seedGastos()` crea el parámetro `IVA` = 0.19 si no existe. Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT clave, valor FROM gastos_parametros WHERE clave = 'IVA'" -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'gastos_anticipos' AND column_name LIKE 'iva%'"`
- Las solicitudes de factura que ya existían quedan sin IVA (no se calcula hacia atrás); si se corrigen, se les calcula.
- Pruebas: nueva solicitud de factura con 1.000.000 → IVA 190.000, total 1.190.000; Contabilidad la factura con otro valor recibido y el IVA se recalcula sobre él; Catálogos → IVA facturas cambia la tarifa (las ya registradas conservan la suya).
- Para volver: el commit anterior ignora las columnas y el parámetro.

**Referencia de pago en anticipos y solicitudes de factura (2026-10-31)** — cambian el backend y Nodex Gastos: compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables nuevas.** `ajustarEsquemaGastos()` (después de sync, idempotente) agrega `gastos_anticipos.referencia_pago VARCHAR(100)` (nula). Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'gastos_anticipos' AND column_name = 'referencia_pago'"`
- Pruebas: registrar un anticipo sin soporte y sin referencia (debe rechazarlo), sin soporte y con referencia (lo crea) y con soporte sin referencia (lo crea); Contabilidad ve la referencia en la lista y al confirmar o facturar.
- Para volver: el commit anterior ignora la columna, pero vuelve a exigir el soporte (los anticipos que se crearon solo con referencia no se podrían corregir sin adjuntar uno).

**Ciudad del cliente en anticipos y solicitudes de factura (2026-10-31)** — cambian el backend y Nodex Gastos (y el buscador de municipios de Trámites usa el mismo servicio, sin cambio visible): compilar los dos y reiniciar `nodex-api` y `nodex-gastos`.
- **Sin variables nuevas.** `ajustarEsquemaGastos()` (después de sync, idempotente) agrega `gastos_terceros.ciudad VARCHAR(150)` (nula). Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'gastos_terceros' AND column_name = 'ciudad'"`
- Pruebas: Anticipos → Solicitud de factura: escribir "medel" en Ciudad y elegir MEDELLÍN - ANTIOQUIA; sin ciudad no deja guardar. En un anticipo la ciudad es opcional. El detalle muestra la ciudad.
- Para volver: el commit anterior ignora la columna.

**Valor de liquidación en los gastos de inmueble (2026-10-31)** — cambian el backend, Nodex Gastos y Nodex Trámites (compilar los tres y reiniciar `nodex-api`, `nodex-gastos` y `nodex-tramites`).
- **Sin variables nuevas.** `ajustarEsquemaGastos()` (después de sync, idempotente) agrega `gastos_solicitudes.valor_liquidacion DECIMAL(15, 2)` (nula; los gastos que ya existen quedan sin liquidación). Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'gastos_solicitudes' AND column_name = 'valor_liquidacion'"`
- Pruebas: gasto de Inmueble con liquidación 1.000.000, base 800.000 y 11 % → valor solicitado 912.000; cambiarlo a mano y guardar; el detalle muestra "Valor liquidación". Lo mismo desde un trámite en Nodex Trámites.
- Para volver: el commit anterior ignora la columna (no hay que borrarla).

**Agenda de mensajeros y Excel de cuentas de cobro (2026-10-25)** — cambian el backend, Nodex Trámites y Nodex Tramitadores (compilar los tres y reiniciar `nodex-api`, `nodex-tramites` y `nodex-tramitadores`).
- **Sin variables nuevas.** El arranque agrega `"Programacion"."horaFinCita"` (antes de sync, idempotente) y `sync()` crea `mensajeria_reservas`. Comprobar:
  `sudo -u postgres psql -d nodex -c "\dt mensajeria_reservas" -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'Programacion' AND column_name = 'horaFinCita'"`
- Pruebas: en un trámite de un mensajero, Programación con cita, hora y hora final; Seguimiento → **Agenda de mensajeros** muestra la cita; con un usuario de Gestión de activos, abrir la agenda, reservar un espacio libre (y otro que se cruce: debe rechazarlo) y cancelarlo; programar en Torre de control una cita sobre una reserva ajena (debe rechazarla) y sobre la reserva de su propio trámite (la reserva se cierra). Cuentas de cobro → Descargar Excel.
- Para volver: el commit anterior ignora la tabla y la columna nuevas (no hay que borrarlas). Ojo: con el commit anterior nada impide los cruces de horario.

**Agenda: No disponible, carga, copiar ruta y trámites sin mensajero (2026-10-26)** — cambian el backend y Nodex Trámites (compilar los dos y reiniciar `nodex-api` y `nodex-tramites`). Se lleva junto con la Agenda del 2026-10-25 o después de ella.
- **Sin variables nuevas.** Si `mensajeria_reservas` no existe todavía, `sync()` la crea ya con `tipo` y `dia_completo`; si ya existía, `ajustarEsquemaMensajeria()` (después de sync, idempotente) agrega `tipo VARCHAR(20) NOT NULL DEFAULT 'RESERVA'` y `dia_completo BOOLEAN NOT NULL DEFAULT false`. Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'mensajeria_reservas' AND column_name IN ('tipo', 'dia_completo')"`
- Pruebas (Torre de control): marcar a un mensajero No disponible por horas y todo el día (con citas ese día debe rechazarlo); reservar o programar una cita sobre lo no disponible (debe rechazarlo); Sin mensajero → Asignar un trámite en un horario libre (queda con el mensajero y la cita); Copiar ruta y pegarla; buscar. Con Gestión de activos: no ve "No disponible", "Sin mensajero" ni "Copiar ruta".
- Para volver: el commit anterior ignora las dos columnas; los "No disponible" que se hayan creado quedarían como reservas comunes.

**Cuentas de cobro de tramitadores, fase 1 (2026-10-25)** — cambian el backend y las **tres** apps (compilar las cuatro y reiniciar `nodex-api`, `nodex-worker`, `nodex-tramites`, `nodex-gastos` y `nodex-tramitadores`).
- **Variable nueva (opcional) en el backend:** `URL_NODEX_TRAMITADORES=https://tramitadores.nodexgpa.com` (botón "Abrir la app" en los correos al tramitador). Usa además `URL_NODEX_TRAMITES`, `URL_NODEX_GASTOS`, `CORREO_TESORERIA` y `CORREO_TORRE_CONTROL`, que ya existen.
- El arranque agrega a `"Tramitador"` las columnas `direccion`, `ciudad`, `banco`, `tipoCuenta`, `numeroCuenta`, `declaracionArt383`, `firmaRuta` y `firmaNombre` (antes de sync) y `sync()` crea `tramitadores_cuentas_cobro`, `tramitadores_cuentas_cobro_lineas` y `tramitadores_cuentas_cobro_historial`. Comprobar:
  `sudo -u postgres psql -d nodex -c "\dt tramitadores_cuentas_cobro*" -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'Tramitador' AND column_name IN ('direccion','ciudad','banco','tipoCuenta','numeroCuenta','declaracionArt383','firmaRuta')"`
- Después: completar en Catálogos → Tramitadores la dirección, ciudad, banco y número de cuenta de cada tramitador (sin esos datos la cuenta no se envía) y que tengan acceso a la app.
- Pruebas: Cuentas de cobro → Por generar → Generar precuenta → corregir un valor y agregar una visita fallida → Enviar; en la app, Cuentas → Aprobar (firmar) y otra con Pedir corrección; Por visto bueno → Dar visto bueno a la semana; en Gastos, Tesorería → Cuentas de tramitadores → PDF y Marcar pagada. Ver que el trámite quede con su número CCT en la pestaña de cuenta de cobro.
- Para volver: el commit anterior ignora las tablas y columnas nuevas (no hay que borrarlas).

**Cuentas de cobro de tramitadores, fases 2 y 3: retención y pago con bolsa (2026-10-27)** — cambian el backend y Nodex Gastos (compilar los dos y reiniciar `nodex-api` y `nodex-gastos`). Se lleva junto con la fase 1 o después de ella.
- **Sin variables nuevas.** El arranque agrega a `tramitadores_cuentas_cobro` las columnas `retencion`, `calculo_retencion`, `retencion_ajustada` y `bolsa_id` (antes de sync, idempotente; si la tabla no existe la crea `sync()`), **amplía `gastos_parametros.valor` de `DECIMAL(10,6)` a `DECIMAL(16,6)`** (para que quepa la UVT; no cambia los valores guardados) y `seedGastos` crea los parámetros `UVT` (52374) y `RETENCION_TRAMITADORES` (0.10). Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'tramitadores_cuentas_cobro' AND column_name IN ('retencion','calculo_retencion','retencion_ajustada','bolsa_id')" -c "SELECT clave, valor FROM gastos_parametros WHERE clave IN ('UVT','RETENCION_TRAMITADORES')"`
- **Antes de pagar la primera:** crear en Tesorería → Bolsas una bolsa de **No reembolsables** (si no existe) y confirmar la UVT en Gastos → Catálogos → **Retención tramitadores**.
- Pruebas: dar el visto bueno a una cuenta; en Gastos → Tesorería → Cuentas de tramitadores ver total, retención y neto; ajustar la retención con un motivo; Marcar pagada eligiendo la bolsa y ver el movimiento por el neto en la bolsa.
- Para volver: el commit anterior ignora las columnas y los parámetros nuevos (no hay que borrarlos); la columna ampliada no afecta a la versión anterior.

**Desplazamiento de la diligencia: moto o transporte intermunicipal (2026-10-25)** — cambian el backend, Nodex Trámites y Nodex Tramitadores (compilar los tres y reiniciar `nodex-api`, `nodex-tramites` y `nodex-tramitadores`).
- **Sin variables nuevas.** El arranque agrega `mensajeria_paradas.transporte` (después de `sync()`, idempotente). Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'mensajeria_paradas' AND column_name = 'transporte'"`
- Pruebas: en la app, Finalizar diligencia → Realizado muestra **En moto** marcado y **Transporte intermunicipal**; en Rutas de mensajeros la tarjeta lo dice y el Excel de tiempos y km trae la columna "Desplazamiento".
- Un celular con la app anterior abierta sigue funcionando: si no lo envía, la realizada queda en moto.
- Para volver: el commit anterior ignora la columna (no hay que borrarla).

**Next 16 y mejoras de Trámites y Rutas (2026-10-24, commit `841a87b5`)** — cambian el backend y las **tres** apps (compilar las cuatro y reiniciar los cinco procesos).
- **Sin variables nuevas y sin cambios de base.** Next 16 pide Node 20.9 o más (el servidor tiene 20.20.0). `npm ci` instala Next 16 y React 19; el build usa Turbopack.
- Compilar **una por una** (memoria). Si un build falla, no seguir y volver al commit anterior.
- Comprobar: login y cierre de sesión en las tres apps; en Trámites, abrir y guardar un modal del detalle (logística, estado), crear un trámite con documentos, el lápiz y el ojo del Dashboard, la barra de accesos y en Rutas "Agregar trámite" y corregir la ubicación con dirección; en la app de tramitadores, finalizar una diligencia (Realizado / No realizado).
- Para volver: `git checkout <commit anterior>`, `npm ci` y `npm run build` en las cuatro (vuelve a Next 14) y reiniciar.

**Perfiles por app y Analista de Tesorería (2026-10-23)** — cambian el backend, Nodex Gastos y Nodex Trámites (compilar los tres y reiniciar `nodex-api`, `nodex-gastos` y `nodex-tramites`).
- **Sin variables nuevas.** El arranque crea los perfiles Administrador de Gastos, Administrador de Trámites y Analista de Tesorería, da los dos administradores a quien tenga Administrador y deja Administrador inactivo (sale "Perfiles: Administrador separado…" en el log). Comprobar:
  `sudo -u postgres psql -d nodex -c "SELECT r.codigo, r.activo, COUNT(ur.usuario_id) FROM gastos_roles r LEFT JOIN gastos_usuario_roles ur ON ur.rol_id = r.id WHERE r.codigo LIKE 'ADMIN%' OR r.codigo = 'ANALISTA_TESORERIA' GROUP BY 1, 2;"`
- Compilar y reiniciar **las tres apps a la vez**: un frontend viejo con el backend nuevo no puede guardar perfiles (falta el campo `modulo`).
- Para volver a la versión anterior: `UPDATE gastos_roles SET activo = true WHERE codigo = 'ADMIN';` (las asignaciones de Administrador no se borraron).

**Bolsas de no reembolsables, sin saldo (2026-10-23)** — cambian el backend, Nodex Gastos y Nodex Trámites (compilar los tres y reiniciar `nodex-ensayo-api`, `nodex-ensayo-gastos` y `nodex-ensayo-tramites`).
- **Sin variables nuevas.** El arranque agrega `gastos_bolsas.sin_saldo`. Comprobar:
  `sudo -u postgres psql -d nodex_pruebas -c "SELECT nombre, sin_saldo FROM gastos_bolsas;"`
- Después: Tesorería → Bolsas → Nueva bolsa de tipo "No reembolsable" (o lápiz de una general → marcar "No reembolsable"; no deja si tiene gastos reembolsables por pagar).

**Ubicación en vivo de los mensajeros (2026-10-21)** — cambian el backend, Nodex Trámites y Nodex Tramitadores (compilar los tres y reiniciar sus procesos).
- **Sin variables nuevas.** El arranque crea la tabla `mensajeria_ubicaciones` (la crea `sync()`). La app necesita **HTTPS** para leer el GPS (el ensayo ya lo tiene).
- Comprobar la base: `sudo -u postgres psql -d nodex_pruebas -c "\d mensajeria_ubicaciones"`.
- **Rutas, almuerzo y diligencias (PESV):** el arranque crea `mensajeria_jornadas` y `mensajeria_pausas` (sync) y agrega a `mensajeria_paradas` las columnas `inicio_diligencia`, `latitud_inicio`, `longitud_inicio` y `jornada_id`. Comprobar:
  ```bash
  sudo -u postgres psql -d nodex_pruebas -c "\dt mensajeria_*" -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'mensajeria_paradas' AND column_name IN ('inicio_diligencia','jornada_id')"
  ```
- Pruebas: Mi ruta → Iniciar ruta → Iniciar diligencia → Finalizar diligencia → Salir a almorzar / Volver → Finalizar ruta; en Rutas de mensajeros ver la ruta en la tarjeta y descargar **Tiempos y km (Excel)**. Avisar a los mensajeros: desde esta versión, las diligencias de hoy se inician antes de confirmarlas.
- Pruebas: con un mensajero, Mi ruta → **Iniciar ruta** → Autorizo (y permitir la ubicación en el celular); en Nodex Trámites → Rutas de mensajeros debe aparecer "En vivo" y su marcador en el mapa en menos de 2 minutos. Detener desde la franja de arriba de la app.

**Commit de la regional de los municipios (2026-10-21)** — cambia solo el backend (compilar Backend y reiniciar `nodex-ensayo-api`).
- **Sin variables nuevas.** Al arrancar llena `Municipios.regional` donde esté vacía, según el departamento (ANTIOQUIA, BOGOTÁ Y SABANA, CARIBE, CENTRO, SUR). Nunca cambia una regional que ya tenga valor; si queda algún municipio sin regional, el log dice cuántos.
- Comprobar la base (debe decir 0 sin regional):
  ```bash
  sudo -u postgres psql -d nodex_pruebas -c "SELECT regional, COUNT(*) FROM \"Municipios\" GROUP BY 1 ORDER BY 1"
  ```

**Commits del 2026-10-11 y 2026-10-12 (avisos del tramitador, login protegido, sesiones de 7 días, dependencias y encabezados)** — cambian el backend y las tres apps.
- `npm ci` en Backend y en Nodex Trámites baja `xlsx` desde `https://cdn.sheetjs.com` (el servidor necesita salida a ese dominio).
- Al arrancar se crea `Usuarios.versionSesion`: **todos vuelven a iniciar sesión** (los tokens anteriores dejan de servir).
- Encabezados de seguridad en Nginx (solo los bloques de nodexgpa.com; la 4.5 no se toca):
  ```bash
  cp /home/desarrolloti/nodex5.0/deploy/nginx-seguridad-nodexgpa.conf /etc/nginx/snippets/seguridad-nodexgpa.conf
  SITIO=$(readlink -f /etc/nginx/sites-enabled/nodexgpa) && cp "$SITIO" /root/nodexgpa.nginx.antes
  grep -q "seguridad-nodexgpa" "$SITIO" || sed -i '/server_name [a-z]*\.nodexgpa\.com;/a\    include snippets/seguridad-nodexgpa.conf;' "$SITIO"
  nginx -t && systemctl reload nginx     # si nginx -t falla: cp /root/nodexgpa.nginx.antes "$SITIO"
  curl -sI https://tramites.nodexgpa.com/auth/login | grep -iE "strict-transport|x-frame|x-content|referrer|server:|x-powered"
  ```
- Pruebas: 6 contraseñas malas seguidas → "Demasiados intentos fallidos"; desbloquear desde Administración; cerrar sesión en Gastos → Trámites también pide entrar; `/auth/register` ya no existe.

**Commit `0659fe27` (2026-10-07: anticipos, arqueo, push, cargue masivo en pantalla)** — cambian el backend y las tres apps.
- Generar **una sola vez** las claves de las notificaciones push y agregarlas a `Backend/.env`. **Guardarlas en el gestor de contraseñas: son las mismas que van a producción** (si cambian, cada celular debe volver a activar las notificaciones):
  ```bash
  cd /home/desarrolloti/nodex5.0/Backend && npm ci && npx web-push generate-vapid-keys
  ```
  ```ini
  VAPID_PUBLIC_KEY=<Public Key>
  VAPID_PRIVATE_KEY=<Private Key>
  VAPID_CONTACTO=https://tramitadores.nodexgpa.com
  ```
- En el log debe salir además `⏰ Reintegros por enviar: 09:00 …` (el recordatorio push sí corre en el ensayo: solo llega a celulares que lo activaron en la app del ensayo).
- Comprobar la base: `sudo -u postgres psql -d nodex_pruebas -c "\dt gastos_anticipos*" -c "\dt gastos_clientes_empresariales" -c "\dt tramitadores_suscripciones_push"`.
- En pantalla, una vez: Tesorería → Bolsas → **Nueva bolsa** de tipo **Anticipos de clientes**; **Configuración → Catálogos → Clientes empresariales** (ej. Davivienda; desde el commit `49bf242d` los crea el Administrador, ya no Contabilidad).
- Pruebas: cargue masivo de trámites "En pantalla" (con una fila con gasto) y "Subir documentos de estos trámites"; anticipo → confirmar en Contabilidad → Crear gasto → pagar en Tesorería → **Gastos de anticipos** → arqueo y estado de cuenta en la bolsa; dos lotes generales aprobados confirmados juntos en **Programados**; en el celular, **Activar notificaciones** en la app de tramitadores y asignarle un trámite. Recargar con Ctrl+F5 para ver los íconos nuevos.

**Commits `49bf242d`, `15185c64` y `a9e59dc4` (2026-10-10: solicitudes de factura, catálogos de Gastos, avisos nuevos, caja menor, vista en el celular)** — cambian el backend, Gastos, Trámites y Tramitadores (solo los avisos).
- **Sin variables nuevas obligatorias ni dependencias nuevas.** Opcional pero recomendado: `URL_NODEX_GASTOS=https://gastos.nodexgpa.com` en `Backend/.env` (pone el botón "Abrir Nodex Gastos" en los correos; reiniciar también el worker).
- El arranque crea solo lo nuevo: columnas `clase`, `numero_factura` y `fecha_facturacion` en `gastos_anticipos`; tablas `gastos_usuarios_caja`, `gastos_legalizaciones_caja`, `gastos_reembolsos_caja` y `gastos_trazabilidad_reembolsos_caja`; columnas de caja en `gastos_bolsas` y `reembolso_caja_id` en `gastos_documentos`; forma de pago **Caja menor**, 4 estados de gasto, el rol **Auxiliar de Tesorería - Caja menor** y 4 tipos de documento.
- Comprobar la base:
  ```bash
  sudo -u postgres psql -d nodex_pruebas -c "\dt gastos_*caja*" -c "SELECT codigo FROM gastos_formas_pago WHERE codigo = 'CAJA_MENOR'" -c "SELECT codigo FROM gastos_roles WHERE codigo = 'AUXILIAR_TESORERIA_CAJA'" -c "SELECT column_name FROM information_schema.columns WHERE table_name = 'gastos_anticipos' AND column_name = 'clase'"
  ```
- En pantalla, una vez: Tesorería → Bolsas → **Nueva bolsa** de tipo **Anticipos facturados**; Tesorería → **Caja menor → Configurar cajas**: crear "Caja menor Medellín" y "Caja menor Bogotá" (fondo 15.000.000, tope 400.000); dar el rol **Auxiliar de Tesorería - Caja menor** a la asistente de Bogotá y asignarle esa caja en "Auxiliares de cada caja".
- Pruebas: solicitud de factura → Contabilidad → **Confirmar y facturar** (PDF y XML) → correo con adjuntos en `CORREO_ENSAYO`; gasto con forma de pago **Caja menor** → entregar efectivo → legalizar con soporte → armar reembolso → aprobar con Dirección de Negocio → legalizar el reembolso → revisar el **Historial** y el Excel; Catálogos con el Administrador; abrir Gastos y Trámites desde un celular (menú ☰ en Gastos; Dashboard y Tablero de gestión sin zoom). Recargar con Ctrl+F5.

## Si algo sale mal

```bash
pm2 stop /^nodex-ensayo-/       # detiene solo los procesos del ensayo
pm2 delete /^nodex-ensayo-/     # los quita de PM2 (luego: pm2 save)
```
La producción (puertos 4000/3000, Redis base 0, su base de datos) no se toca en ningún paso.
