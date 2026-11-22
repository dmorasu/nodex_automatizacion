# Gestión de Activos: pruebas pendientes del usuario

_Lista armada el 2026-11-22. Cuando el usuario la pida («muéstrame las pruebas», «qué falta probar»), mostrarla tal cual y ofrecer encender el ambiente de prueba (abajo). Marcar `[x]` lo que vaya probando y anotar lo que pida cambiar._

## Cómo encender el ambiente de prueba (lo hace Claude)

1. Red de la oficina o VPN: la base `nodex_do` está en `10.0.4.4`.
2. Redis: `~/redis/bin/redis-server --daemonize yes --dir ~/redis`.
3. Servidor aislado en el 4100 (login y Gestión de Activos, sin correos, WhatsApp, Google ni Azure), desde `Backend/`:
   `ESTADO_PRUEBA=$HOME/Documents/desarrollos/nodex_activos/.prueba_vista/estado.json USUARIO_PRUEBA=3 NODE_PATH=$PWD/node_modules TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.json npx ts-node ../prueba_vista.ts`
4. App: `cd Frontend/gestionactivos && npm run dev` (puerto 3004; borrar el `AGENTS.md` que crea).
5. El usuario entra en http://localhost:3004 con su usuario de siempre (coordinador de Inmuebles en la prueba).
6. **Al terminar todo:** `limpiar_vista.ts` (con el mismo `ESTADO_PRUEBA`) borra los 60 casos, los perfiles temporales 77–83 y todo lo creado desde ellos (trámites, gastos, anticipos, cliente y tercero de prueba). Luego borrar `prueba_vista.ts`, `limpiar_vista.ts`, `prueba_vinculos.ts`, `prueba_portal.ts` y `.prueba_vista/`.

Los 60 casos de prueba siguen cargados en `nodex_do` (contratos 97880001 en adelante).

## 1. Antes de probar la etapa 4

- [ ] En **Administración**, línea Finalizaciones Leasing Inmuebles: elegir la operación «Finalizaciones Leasing Inmuebles» y un cliente empresarial, y guardar.

## 2. Etapa 4: trámites, gastos y anticipos desde el caso

En la ficha de un contrato 9788…, pestaña **«Trámites y gastos»**:

- [ ] **Crear trámite** sin gasto: el panel trae el municipio y la Notaría; falta dirección, detalle y fecha → avisa qué falta; completo → aviso «Trámite #N creado», aparece en la lista y en Historial queda «… creó el trámite #N».
- [ ] **Crear trámite con gasto** («Lleva gasto»): crea los dos; en la lista salen el trámite y el gasto.
- [ ] El número del trámite abre **Nodex Trámites** en el detalle; ahí se ve **«Viene del caso contrato … · Finalizaciones Leasing Inmuebles»**.
- [ ] **Crear gastos**: dos o tres a la vez; «Agregar otro gasto» repite bolsa, forma de pago y beneficiario; el total suma bien; asociarlos a un trámite del caso.
- [ ] Beneficiario: buscar uno existente y escribir uno nuevo.
- [ ] Un gasto con error (valor en cero) → no se crea ninguno.
- [ ] El número del gasto abre **Nodex Gastos** en su detalle.
- [ ] **Solicitar anticipo**: sin referencia avisa; completo → «Anticipo ANT-… solicitado», estado «Por confirmar».
- [ ] Ver la pestaña con un perfil de **Analista** de otro caso (no la deja crear) y con el perfil **Banco** (no ve la pestaña).
- [ ] En celular: los tres paneles se ven bien.
- [ ] **De vuelta al caso** (con el backend completo o en ensayo): finalizar en Trámites un trámite creado desde el caso → en el Historial del caso «El trámite #N … quedó Finalizado»; un documento que suba el tramitador a ese trámite → aparece en Documentos del caso como «Trámite #N · …».

## 2b. Etapa 5: portal del locatario

Encender además el portal **sin efectos reales** (correos y Azure bloqueados): `cd Backend && NODE_PATH=$PWD/node_modules TS_NODE_TRANSPILE_ONLY=1 TS_NODE_PROJECT=tsconfig.json npx ts-node ../portal_prueba_vivo.ts` y `cd Frontend/portal-locatario && npm run dev` → http://localhost:3005. Se entra con un contrato de prueba y su documento: 97880001 / 800880001 (en contacto), 97880010 / 800880010 (en firma).

- [ ] Ingreso con datos equivocados (mensaje) y bloqueo al quinto intento (15 minutos).
- [ ] Vista del trámite: avance, etapa, acción requerida, línea de tiempo, historial; nada interno.
- [ ] «Quiero que me llamen»: elegir día y franja; en Nodex Gestión de Activos la llamada aparece en el caso y en la agenda.
- [ ] Autorizar avisos con el correo y cambiarlo.
- [ ] Cargar documentos (y «¿a nombre de un tercero?»): en Gestión de Activos quedan en Documentos por revisar.
- [ ] Caso en firma: agendar la fecha (domingo o festivo no deja) y cambiarla.
- [ ] Preguntarle a Nodi.
- [ ] En el celular.
- [ ] ¿Los textos del portal (los del prototipo) están bien así?

## 3. Decisiones que quedaron abiertas

- [ ] ¿Las **facturas** que sube el tramitador también se copian al caso? (hoy sí, todo lo PDF/JPG/PNG).
- [ ] ¿Algún tipo del tramitador debe ir a un tipo propio de Inmuebles (p. ej. «Boleta de registro») en vez de «Otro documento»?
- [ ] ¿El anticipo desde el caso necesita adjuntar el soporte de la consignación? (hoy solo la referencia).
- [ ] ¿Avisar en el caso otros estados del trámite (p. ej. «En espera por novedad»)? Hoy solo Finalizado y Desistido.
- [ ] Recordatorio P8.1: ¿sigue cada 5 días después de los 20 días hábiles?

## 4. Pendientes de etapas anteriores

- [ ] **Administración** (etapa 1): crear y editar perfiles por línea guardando desde los formularios; operación y banco de cada línea.
- [ ] **Cargue inicial** (etapa 2d): subir un Excel de prueba, revisión de fechas, cargar y deshacer.
- [ ] **Enviar correo** desde la ficha (sigue siendo el modal grande de vista previa): ¿se deja así?
- [ ] `next build` de la app (con el dev server apagado).

## 5. En el ensayo (con correos y Azure de verdad)

- [ ] `ACTIVOS_EMAIL_FROM` real (`finalizacionesinmuebles@…`) verificado en SendGrid y los correos reales del equipo y del banco.
- [ ] Correos con imágenes en línea en Outlook y Gmail.
- [ ] Event Webhook firmado de SendGrid: un rebote aparece en la campana.
- [ ] Recordatorios automáticos del worker `nodex-worker-activos`.
- [ ] Subir y descargar documentos del caso en Azure.
