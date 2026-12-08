# Futsi Face Station

La interfaz de la estación está implementada en React 19 + TypeScript + Vite y comparte el stack del frontend principal. El código fuente vive en `front/src/features/face-station` y FastAPI sirve el build generado desde `face_station/app/static-react`.

Para validar y generar la interfaz desde `front/`:

```powershell
npm run typecheck
npm run build:face-station
```

### Limpieza de videos

El mantenimiento de almacenamiento corre cada minuto en un worker independiente
del detector y de su cola. Sigue activo si el motor está detenido o en error.
Los clips confirmados vencen después de siete días; los días con segmentos
pendientes, en proceso o en error no se finalizan prematuramente. Los originales
pendientes nunca se eliminan por antigüedad. Solo se retiran originales huérfanos
de más de siete días, sin enlaces ni referencias en la cola o en el índice de
evidencia; cada retirada deja un inventario pequeño en `maintenance/`, sin copiar
la base completa. Los originales ya procesados de versiones antiguas también
tienen un plazo de gracia de siete días si les faltaba fecha de eliminación.
El endpoint de salud devuelve HTTP 503 cuando falla el motor, para que el
supervisor no confunda ese fallo con un servicio saludable.

### Dashboard

La pantalla inicial resume el mes seleccionado: alumnos registrados con
asistencia (sin colaboradores), personas sin registrar y posibles partidos
fuera del horario autorizado. Los accesos **Ver detalles** abren Resumen mensual,
Base asistencia y Partidos conservando el mes. El resumen consulta metadatos
locales al abrirse o actualizarse; no carga recortes ni videos ni hace sondeos
periódicos. En **Partidos → Horario esperado** se puede editar la franja de
la sede (por defecto 07:00–19:00, hora de Ciudad de México). Un juego sin
reserva que empiece en la franja se muestra como esperado; los demás quedan
fuera de horario y sirven para revisión, no para el ingreso esperado. Las
reservas y las tarifas no cambian. Se aplica al historial existente, sin volver
a analizar recortes, y las alertas comienzan después del cierre.

### Base asistencia

La pestaña **Base asistencia**, junto a Partidos, lista únicamente personas no
registradas con asistencia. Se puede elegir un mes o seis meses calendario que
terminan en el mes seleccionado. Una persona cuenta una vez por día, aunque
aparezca en varias sesiones o cámaras. No incluye identidades vinculadas,
excluidas, en cuarentena ni fusionadas.

`GET /api/attendance/base?month=2026-11&months=6&limit=50` consulta únicamente
metadatos de `daily_presence` y `unknown_subjects`, con una sola sentencia SQLite
en una conexión de solo lectura. No carga imágenes, vectores ni la tabla de
recortes. La interfaz pagina de 50 en 50, conserva una caché limitada de páginas
durante un minuto y no hace sondeos automáticos de este reporte.

La lista muestra una miniatura por persona y la solicita cuando la fila se
acerca al área visible. Al abrir a un conocido o desconocido, el detalle consulta
`GET /api/detections/{kind}/{id}?month=2026-11&months=6&attendance_only=1`.
Devuelve una fila por día asistido y, como máximo, la mejor foto disponible del
mismo día. Los días sin archivo conservan su fila. La vista no modifica la
asistencia ni la captura.

Estacion local para detectar y reconocer rostros en una cancha, consolidar una
asistencia por persona y sesion, y sincronizarla con Futsi cuando haya internet.
La Raspberry Pi solo transmite video; InsightFace y los datos temporales viven en
la PC de la sede.

## Flujo

```mermaid
flowchart LR
  CAM["Camara USB"] --> PI["Raspberry Pi 4 / ustreamer"]
  PI -->|"MJPEG por Ethernet"| PC["PC local / InsightFace"]
  PC --> DB["SQLite local + recortes"]
  PC --> UI["Panel http://127.0.0.1:8765"]
  DB -->|"Reintento automatico"| API["Django Futsi API"]
  API --> SB["PostgreSQL y Storage de Supabase"]
```

Un rostro registrado genera como maximo una asistencia por persona, fecha y
sesion. Las detecciones posteriores solo incrementan el contador local. Un rostro
desconocido recibe un nombre temporal, por ejemplo `Desconocido 4359`, solamente
cuando un recorte frontal supera el filtro de calidad. Los recortes borrosos,
incompletos o con una coincidencia ambigua no pueden crear ni mejorar referencias.
Si uno de esos recortes coincide de forma valida con una identidad ya consolidada,
si registra su asistencia y queda guardado solo como evidencia rechazada; si no hay
una identidad confiable, permanece como `Sin asignar`.

## Preparacion anticipada de vectores

En el modo de videos por segmentos, `embedding_precompute_enabled` permite
preparar ArcFace cuando no hay videos pendientes de deteccion. Las camaras siguen
grabando: el mismo planificador revisa primero los videos y solo prepara un lote
de hasta `night_embedding_batch_size` recortes en cada intervalo libre. No se
comparan identidades ni se genera asistencia durante esta preparacion.

`embedding_cache_dir` indica donde guardar `crop-embeddings.sqlite3`; en Franco
se utiliza `F:\FaceGuardData\embedding-cache`. Es una cache separada de la base
de asistencias, con escrituras por lote. Cada vector se valida contra los pesos
del modelo, los puntos faciales y el archivo de origen. La nocturna reutiliza los
vectores validos; calcula los faltantes y conserva las reglas de comparacion,
calidad y fechas originales. Un error de cache no detiene las camaras ni impide
utilizar el camino nocturno anterior. Los vectores temporales se retiran por lote
solo despues de confirmar el procesamiento del recorte.

`POST /api/batch/defer` aplaza explicitamente la nocturna del dia y reanuda las
grabaciones, sin borrar pendientes ni declarar que el lote se completo. El
aplazamiento persiste al reiniciar y expira al cambiar la fecha; la siguiente
nocturna vuelve a comenzar a la hora configurada (00:30 en Franco). No introduce
una reanudacion automatica a una hora matutina fija.

### Medir el ahorro de la cache sin reiniciar la estacion

`face_station/experiments/measure_night_cache.py` es un medidor de una sola
nocturna. Observa cada tres minutos los contadores existentes y utiliza las
horas reales de inicio/fin del servicio, no la hora del sondeo. Guarda un
informe JSON separado; no modifica asistencia, identidades, videos ni vectores.

Antes de la nocturna puede calibrar un lote pequeno de hasta 64 recortes, tres
veces: la misma ruta ArcFace de produccion contra la misma consulta de cache,
con conexiones SQLite de solo lectura y comprobacion de equivalencia numerica.
No ejecuta el detector ni vuelve a procesar toda la cola. Cede ante videos,
preparacion de vectores o nocturna activa; la calibracion tiene un limite de
150 segundos y no puede iniciarse en los cinco minutos anteriores al horario.

El informe distingue la duracion nocturna observada del ahorro **estimado**
segun la muestra y los aciertos reales de cache. No representa dos nocturnas
A/B completas, ni atribuye a la cache la lectura JPEG, calidad o comparaciones.
Si la calibracion falla o cambia el inicio de la nocturna por un reinicio, no
inventa un ahorro. El observador termina al completar esa nocturna o tras 30
horas sin declarar una finalizacion que no haya ocurrido.

## Requisitos

- Windows 10/11 de 64 bits en la PC de procesamiento.
- Python 3.10, 3.11 o 3.12; el instalador puede obtener Python 3.11 con `winget`.
- Ethernet entre Raspberry y PC recomendado.
- NVIDIA compatible con CUDA para modo GPU; CPU tambien funciona con menos FPS.
- Una estacion aprovisionada en Django.

## Preparar el backend

Despliega primero las migraciones y despues genera el token limitado a una sede:

```powershell
cd back
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py provision_face_station `
  --site roma `
  --name "Cancha Roma 1" `
  --camera-id cancha_1 `
  --json
```

El token solo se muestra al crearlo o rotarlo. No es una llave de Supabase: la
estacion se comunica con Django mediante `X-Futsi-Station-Key`, y Django aplica el
alcance de sede y las reglas de asistencia.

Endpoints del backend:

El padrón (alumnos, jugadores de torneos y colaboradores de la sede), sesiones,
pagos y plantilla de horarios se descargan una vez antes de la consolidación
nocturna. SQLite guarda el intento **antes** de hacer HTTP: reinicios, aperturas
del panel y nuevas ejecuciones manuales no repiten la descarga esa noche. Si
FUTSI no responde, se utiliza la copia local y se vuelve a intentar la siguiente
noche. Las referencias pendientes se preparan al iniciar ese lote, no cada
cinco minutos. El panel consulta exclusivamente los datos locales.

La asistencia se sube por separado. `report_sync_interval_seconds` regula la
revisión de reportes pendientes; un reporte sin cambios no vuelve a enviarse.
Los errores de validación esperan 24 horas (o un cambio del reporte), los errores
transitorios usan espera creciente de 5 minutos a 6 horas, y los conflictos
guardan la revisión del servidor para el siguiente intento. Todos los plazos
persisten tras reiniciar. El antiguo `bootstrap_interval_seconds` se acepta al
leer configuraciones anteriores y se migra al intervalo de reportes.

- `GET /api/face-station/bootstrap/`: padron, referencias y sesiones de la sede.
- `POST /api/face-station/heartbeat/`: salud de la estacion.
- `POST /api/face-station/events/batch/`: asistencias identificadas e idempotentes.
- `POST /api/face-station/unknowns/register/`: alta tras confirmar identidad.

Si el backend no tiene acceso directo a Storage privado, configura
`reference_proxy_url` con la funcion Supabase `face-station-photo`. La funcion
valida el token de estacion, limita cada consulta a la sede asignada y nunca
expone una llave privilegiada en la PC.

## Instalar en Windows

1. Descarga o clona el repositorio en la PC de la cancha.
2. Ejecuta `face_station\windows\install.bat`.
3. Acepta el aviso de licencia del modelo.
4. Elige URL de Django, URL MJPEG de la Raspberry y pega el token de estacion.

El instalador:

- copia la aplicacion a `C:\Program Files\FutsiFaceStation`;
- crea un entorno Python aislado;
- instala ONNX Runtime para GPU o CPU;
- guarda configuracion y SQLite en `C:\ProgramData\FutsiFaceStation`;
- registra una tarea de Windows que inicia al arrancar y se reinicia si falla;
- abre el panel local al iniciar sesion.

Panel: `http://127.0.0.1:8765`

Diagnostico:

```powershell
powershell -ExecutionPolicy Bypass -File face_station\windows\diagnose.ps1
```

Desinstalacion, conservando evidencia local:

```powershell
powershell -ExecutionPolicy Bypass -File face_station\windows\uninstall.ps1
```

Agrega `-DeleteLocalData` solo si tambien se debe borrar SQLite, configuracion y
recortes.

## Raspberry Pi

Con la camara visible como `/dev/video0`:

```bash
cd face_station/raspberry
sudo bash install-camera-stream.sh /dev/video0 8080
```

Configura en la PC la URL que imprime el script, normalmente:

```text
http://IP_LOCAL_DE_LA_RASPBERRY:8080/stream
```

La Pi registra `futsi-camera.service` para iniciar y recuperarse automaticamente.

## Desarrollo local

```powershell
python -m venv face_station\.venv
.\face_station\.venv\Scripts\python.exe -m pip install -r face_station\requirements-cpu.txt
.\face_station\.venv\Scripts\python.exe -m face_station.app.main --synthetic
```

Para una camara USB conectada directamente a la PC, usa `0` como `camera_url`.
Para la Raspberry usa su URL MJPEG. La fuente `synthetic://diagnostic` permite
probar instalacion y panel sin una camara.

El panel tambien admite una segunda camara RTSP en paralelo. Para Dahua usa una
URL sin credenciales como
`rtsp://IP:554/cam/realmonitor?channel=1&subtype=1` y captura usuario y contrasena
en sus campos separados. La API local nunca devuelve la contrasena y los errores
de video eliminan las credenciales antes de registrarse.

Pruebas:

```powershell
.\face_station\.venv\Scripts\python.exe -m pip install -r face_station\requirements-test.txt
.\face_station\.venv\Scripts\python.exe -m pytest face_station\tests -q
```

## Rendimiento

Con `FPS objetivo = 0`, la primera ejecucion mide el equipo y elige una frecuencia
con margen para no acumular cuadros. El bucle conserva solo el frame mas reciente,
por lo que una PC lenta reduce FPS en lugar de generar retraso creciente. El panel
permite repetir el benchmark y elegir `Automatico`, `GPU NVIDIA` o `CPU`.

La resolucion del detector y el ancho de procesamiento afectan precision y costo.
Calibra los umbrales con fotos reales de la cancha antes de automatizar decisiones.

## Offline, seguridad y privacidad

- SQLite usa WAL y una cola durable; al volver internet se reintenta el envio.
- El servidor local escucha solo en `127.0.0.1`.
- El token queda protegido por permisos NTFS y nunca contiene credenciales de
  Supabase.
- Una deteccion sin sesion valida se conserva, pero no fabrica una asistencia.
- La API valida que la persona y la sesion pertenezcan a la sede del dispositivo.
- Los recortes y logs se guardan en `C:\ProgramData\FutsiFaceStation`.
- Los recortes usan una carpeta plana por fecha y tipo:
  `faces\AAAA-MM-DD\{known|unknown}\<identidad>_<timestamp>.jpg`. La identidad
  y la mejor evidencia siguen indexadas en SQLite; no se crea una carpeta por
  cada rostro.
- Para una asistencia registrada se conserva una foto por persona y día: la
  mejor disponible de esa fecha, sin reutilizar descartes manuales. No se añaden
  fotos de asistencia a la galería de reconocimiento. Los recortes redundantes
  pasan por la ventana normal de auditoría; las selecciones antiguas se reducen
  por tandas, sin quitar referencias ni archivos usados por otros registros.
- Tanto personas registradas como desconocidos consolidados usan hasta 12
  referencias frontales curadas. El matcher compara contra la galeria completa
  y calcula el margen contra otra identidad, no contra otra foto de la misma
  persona. Un recorte nuevo solo entra si pasa calidad y una coincidencia
  estricta; una referencia mejor puede reemplazar otra redundante o debil.
  ArcFace sigue produciendo los mismos embeddings; el comparador de desconocidos
  (`vectorized-gallery-v1`) agrega los puntajes con NumPy, sin cambiar umbrales,
  pares coherentes, desempates ni margenes. Sus indices se preparan una sola vez
  por galeria y permanecen inmutables entre recortes. La API de estado expone
  `reference_admission.unknown_matcher` para verificar la version cargada.
- La admision de referencias y el pase de lista son decisiones independientes:
  la calidad visual nunca anula una coincidencia que el matcher facial ya acepto,
  pero un recorte rechazado no contamina centroides ni galerias. El filtro
  semantico opcional (`semantic_reference_filter_enabled`) agrega visibilidad de
  ambos ojos, apertura ocular, region oral y oclusion por gorra; el peso ONNX se
  configura por separado mediante `semantic_reference_model_path`.
- Al terminar el lote nocturno, un reconciliador global compara galerias completas
  y une solamente grupos con evidencia reciproca y enlace completo. Antes de cada
  fusion SQLite crea un respaldo y valida integridad y llaves foraneas.
- `GET /api/unknowns/reconcile` expone el plan explicable en modo lectura. La
  aplicacion del plan requiere que la deteccion este pausada.
- Todos los JPEG nuevos permanecen completos al menos 7 dias para auditoria.
  Despues, solo los redundantes no protegidos pasan a cuarentena reversible:
  primero se guarda el plan en SQLite y un manifiesto comprimido con las filas
  afectadas (no una copia de toda la base), se mueven archivos en el mismo volumen
  y se revalidan referencias; la purga fisica ocurre 24 horas despues.
  Referencias permanentes, mejores recortes, asistencias, conteos historicos,
  cola de sincronizacion y recortes sin asignar nunca entran en este proceso.

### Mantenimiento de evidencia por lotes

Los movimientos y la purga registran checkpoints de hasta 512 archivos por
transaccion, en lugar de abrir y confirmar SQLite por cada JPEG. El trabajo de
disco ocurre fuera de esas transacciones. La purga carga solo los lotes de
cuarentenas vencidas, no todas sus filas futuras.

El plan completo se persiste antes de mover archivos. Tras una interrupcion,
la recuperacion revisa tanto entradas `planned` como `moved`: tambien restaura
un archivo movido antes de confirmar su checkpoint. Nunca sobrescribe otra
copia ni declara recuperado un recorte faltante; los conflictos quedan como
`recovery_failed` para reintentar cuando se resuelvan. La purga tolera un archivo
ya borrado antes de confirmar su lote. Se mantienen la revalidacion de referencias,
la transaccion final y los chequeos de integridad y llaves foraneas.

Los reportes incluyen el tamano y numero de checkpoints, tiempo de movimiento,
validacion y purga. `experiments/benchmark_retention_checkpoints.py` compara esta
ruta con una copia del codigo anterior usando exclusivamente SQLite y archivos
sinteticos temporales. Sus tiempos no estiman por si solos la duracion nocturna
de una base de produccion.

Antes de operar con menores se deben definir aviso de privacidad, consentimiento,
retencion, acceso a evidencia, procedimiento de borrado y revision humana de
coincidencias dudosas.

## Licencia del modelo

El codigo de InsightFace es MIT, pero los pesos preentrenados como `buffalo_l` no
incluyen autorizacion comercial automatica. Revisa [MODEL_LICENSE.md](MODEL_LICENSE.md)
y consigue una licencia apropiada o usa pesos propios/licenciados antes de operar
comercialmente. El instalador no redistribuye los pesos; InsightFace los obtiene en
la primera ejecucion.

El filtro semantico tampoco redistribuye pesos. El modelo usado durante la
calibracion experimental se entreno con CelebAMask-HQ y no debe activarse para uso
comercial sin confirmar una licencia compatible; en produccion configura un peso
propio o debidamente licenciado.

## Diagnostico rapido

- Panel no abre: ejecuta `diagnose.ps1` y revisa
  `C:\ProgramData\FutsiFaceStation\logs\face-station.log`.
- Video ausente: abre directamente la URL `/stream` de la Raspberry.
- GPU no aparece: `diagnose.ps1` debe listar `CUDAExecutionProvider`.
- Sin internet: el panel muestra `OFFLINE`; las detecciones deben continuar y la
  cola pendiente debe crecer.
- Rostro no coincide: revisa calidad de referencia, luz, tamano facial y umbrales.
