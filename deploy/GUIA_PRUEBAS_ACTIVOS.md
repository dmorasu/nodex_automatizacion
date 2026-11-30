# Pruebas de Nodex Gestión de Activos en el servidor (base `nodex_do`)

Instalación **aparte** de la producción, en el mismo servidor (`SRVWEBNOX02`). No toca `nodex5.0` ni sus procesos `nodex-*`.

| Qué | Valor |
|---|---|
| Carpeta | `/home/desarrolloti/nodex_activos_pruebas` (rama `activos/base`) |
| Base | `nodex_do` (la de desarrollo, en 10.0.4.4) |
| Redis | base **7** (producción usa la 0, el ensayo viejo la 1 y Tutelas la 5; debe estar vacía antes de arrancar: `redis-cli -n 7 dbsize` da 0) |
| Modo | `MODO_ENSAYO=si`: todo correo va solo a `CORREO_ENSAYO` y no sale ningún WhatsApp |
| API | 9200 (solo 127.0.0.1; los 9100-9101 son de Tutelas) |
| API del portal | 9201 (solo 127.0.0.1, no se publica) |
| Nodex Gestión de Activos | 9204 → https://gestionactivos.nodexgpa.com |
| Portal de Inmuebles (clientes de todas las líneas de Inmuebles) | 9205 → https://portalinmuebles.nodexgpa.com (finalizaciones.nodexgpa.com redirige aquí) |
| Documentos (Azure) | recurso `gestionactivos-pruebas` (lo crea el backend en la primera subida) |

Los dominios son los **definitivos**: al pasar a producción solo cambia a dónde apunta Nginx (ver el final).
Los accesos a Nodex Trámites y Gastos del menú quedan **apagados** (sin `URL_NODEX_TRAMITES` ni `URL_NODEX_GASTOS` en la app).

Todo como `root` (`sudo -i`).

## 1. DNS (primero: tarda en propagar)

En el proveedor de nodexgpa.com, dos registros **A** a `20.186.19.92`: `gestionactivos` y `finalizaciones`.
```bash
dig +short gestionactivos.nodexgpa.com
dig +short finalizaciones.nodexgpa.com
dig +short portalinmuebles.nodexgpa.com
```

## 2. Revisar el servidor y respaldar la base

```bash
sudo ss -tlnp | grep -E ':(920[0-5])\b'      # no debe salir nada: los puertos deben estar libres
free -h                                       # memoria para compilar
cd /tmp && sudo -u postgres pg_dump -Fc nodex_do > /tmp/nodex_do_antes_$(date +%Y%m%d_%H%M).dump
```

## 3. Código

```bash
git clone -b activos/base https://github.com/dmorasu/nodex_automatizacion.git /home/desarrolloti/nodex_activos_pruebas
cd /home/desarrolloti/nodex_activos_pruebas && git log --oneline -1
```

## 4. Variables de entorno

### 4.1 `Backend/.env`
Copiar el de producción como base y cambiar lo marcado:
```bash
cp /home/desarrolloti/nodex5.0/Backend/.env /home/desarrolloti/nodex_activos_pruebas/Backend/.env
nano /home/desarrolloti/nodex_activos_pruebas/Backend/.env
```
```ini
PORT=9200
HOST=127.0.0.1
NODE_ENV=production
JWT_SECRET=<uno NUEVO>                     # openssl rand -hex 48

DB_HOST=10.0.4.4
DB_PORT=5432
DB_NAME=nodex_do                           # ← NO nodex
DB_USER=<usuario de nodex_do>
DB_PASSWORD=<su clave>

REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_DB=7                                 # ← obligatorio: la 0 es de producción

MODO_ENSAYO=si
CORREO_ENSAYO=dmora@gomezpinedaabogados.com

AZURE_FILE_SHARE_NAME=nodex-ensayo         # documentos de Trámites y Gastos de prueba
ACTIVOS_AZURE_SHARE=gestionactivos-pruebas

# Gestión de Activos
MODULO_ACTIVOS=si
ACTIVOS_ADMIN_CORREOS=dmora@gomezpinedaabogados.com
ACTIVOS_EMAIL_FROM=<remitente verificado en SendGrid>   # si finalizacionesinmuebles@ aún no está verificado, el mismo EMAIL_FROM
PORTAL_LOCATARIO_SECRET=<uno NUEVO>        # openssl rand -hex 48
PORTAL_LOCATARIO_PORT=9201
# SENDGRID_WEBHOOK_LLAVE_PUBLICA=          # opcional: solo para registrar rebotes

# Accesos: en los correos y enlaces internos
URL_NODEX_TRAMITES=https://tramites.nodexgpa.com
URL_NODEX_GASTOS=https://gastos.nodexgpa.com
```
**Comprobar antes de seguir** (si `DB_NAME` dice `nodex`, las pruebas escribirían en producción):
```bash
grep -E "^(PORT|HOST|DB_NAME|REDIS_DB|MODO_ENSAYO|MODULO_ACTIVOS|ACTIVOS_AZURE_SHARE)=" /home/desarrolloti/nodex_activos_pruebas/Backend/.env
# PORT=9200 · HOST=127.0.0.1 · DB_NAME=nodex_do · REDIS_DB=7 · MODO_ENSAYO=si · MODULO_ACTIVOS=si · ACTIVOS_AZURE_SHARE=gestionactivos-pruebas
```
Cada variable debe salir **una sola vez** (si se repite, vale la última). Quitar del archivo copiado `API_KEY_EXTERNA` (las pruebas no reciben la API externa). Dejar SendGrid, Twilio, Azure y Google como están: el modo ensayo impide los envíos reales.

### 4.2 Apps
`Frontend/gestionactivos/.env` (sin las URL de Trámites y Gastos: así no salen los accesos):
```ini
API_URL=http://127.0.0.1:9200/api
```
`Frontend/portal-locatario/.env`:
```ini
PORTAL_API_URL=http://127.0.0.1:9201/api/portal-locatario
```

## 5. Instalar y compilar (una por una; si una falla, no seguir)

```bash
cd /home/desarrolloti/nodex_activos_pruebas/Backend && npm ci && npm run build
cd /home/desarrolloti/nodex_activos_pruebas/Frontend/gestionactivos && npm ci && npm run build
cd /home/desarrolloti/nodex_activos_pruebas/Frontend/portal-locatario && npm ci && npm run build
```

## 6. Arrancar con PM2

```bash
cd /home/desarrolloti/nodex_activos_pruebas
pm2 start deploy/ecosystem.activos-pruebas.config.js
pm2 logs pruebas-api --lines 60 --nostream | grep -v "dotenv@"
```
En el log debe salir `REST API en el puerto 9200`, `Conexion Exitosa` y `🧪 MODO ENSAYO…`, y ningún `❌ Gestión de Activos · …`.
Si sale **"Fallo la Conexion a la base de Datos"**: `pm2 stop pruebas-api` y revisar el error de arriba.

```bash
pm2 list                                                          # 6 procesos pruebas-* en online; los nodex-* igual que antes
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:9204    # 200 o 307
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:9205    # 200
redis-cli -n 7 keys 'bull:*' | head                               # las colas de las pruebas van en la base 7
pm2 save
```

## 7. Nginx y HTTPS

```bash
cp /home/desarrolloti/nodex_activos_pruebas/deploy/nginx-activos-pruebas.conf /etc/nginx/sites-available/nodex-activos
ln -s /etc/nginx/sites-available/nodex-activos /etc/nginx/sites-enabled/nodex-activos
nginx -t && systemctl reload nginx
certbot --nginx -d gestionactivos.nodexgpa.com -d portalinmuebles.nodexgpa.com -d finalizaciones.nodexgpa.com
```

## 8. Pruebas

La base `nodex_do` ya tiene los catálogos, las líneas y los perfiles creados en desarrollo.
1. https://gestionactivos.nodexgpa.com: entrar con cada perfil (Administrador, Coordinador, Analista, Abogado, Banco).
2. Administración → Líneas → Finalizaciones Leasing Inmuebles: elegir la operación y el cliente empresarial.
3. Cargue inicial, gestiones, documentos (deben quedar en el recurso `gestionactivos-pruebas`), correos (solo a `CORREO_ENSAYO`, con `[ENSAYO · para …]`; `pm2 logs pruebas-worker-activos`).
4. Crear trámite, gasto y anticipo desde un caso.
5. https://portalinmuebles.nodexgpa.com desde un celular, con un contrato y su documento.

Ojo: el backend del Mac (puerto 4100) también usa `nodex_do` con el módulo encendido. Si los dos están prendidos, cada uno corre los recordatorios: apagar el del Mac o ponerle `MODO_ENSAYO=si` mientras duren las pruebas.

## Actualizar las pruebas con cambios nuevos

```bash
cd /tmp && sudo -u postgres pg_dump -Fc nodex_do > /tmp/nodex_do_antes_$(date +%Y%m%d_%H%M).dump
cd /home/desarrolloti/nodex_activos_pruebas && git log --oneline -1 && git pull origin activos/base && git log --oneline -1
# Compilar lo que cambió (paso 5), luego:
pm2 restart pruebas-api pruebas-worker pruebas-worker-activos pruebas-portal-api pruebas-gestionactivos pruebas-portal-app --update-env
```
Para volver atrás: `git checkout <commit anterior>`, compilar y reiniciar.

## Paso a producción (cuando se apruebe)

1. En el Mac: `activos/base` → `desarrollo` → `produccion` (merge, como siempre).
2. En `nodex5.0`: `git pull`, agregar al `Backend/.env` las variables del módulo de «Variables por versión» de la guía de ensayo (`MODULO_ACTIVOS=si`, `ACTIVOS_*`, `PORTAL_LOCATARIO_*`, con `ACTIVOS_AZURE_SHARE=gestionactivos`), compilar Backend, Trámites, Gestión de Activos y portal, y agregar a PM2 `nodex-worker-activos`, `nodex-portal-api`, `nodex-gestionactivos` (9005) y `nodex-portal-app` (9006).
3. En `/etc/nginx/sites-available/nodex-activos`: cambiar `9204` → `9005`, `9205` → `9006` y `9200` → `9000`; `nginx -t && systemctl reload nginx`. Los dominios y certificados no cambian.
4. Apagar las pruebas: `pm2 delete pruebas-api pruebas-worker pruebas-worker-activos pruebas-portal-api pruebas-gestionactivos pruebas-portal-app && pm2 save`.
5. En producción se repite la configuración de Administración (perfiles por línea, operación y cliente de la línea), se cargan los catálogos (`cargarCatalogosActivos.js`) y la base real. Los datos de prueba se quedan en `nodex_do`.
