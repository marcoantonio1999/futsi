# Prueba aislada de bebidas, 9 de noviembre de 2026

Autorizada para hoy, desde la puesta en marcha hasta el 10 de noviembre a las
00:30, hora de Ciudad de México. No es una función de producción ni un análisis
de un día completo: la calibración revisa como máximo 100 imágenes, repartidas
entre las tres cámaras y a lo largo de la captura. No confirma alcohol o consumo.

Todo se guarda en `F:\FaceGuardData\experiments\beverages`: entorno `venv`,
pesos `models` y ejecución `2026-11-09`. No se instala nada en el entorno de
FaceGuard ni se escriben su configuración, SQLite, asistencias o colas.
No hay reinicio de FaceGuard, cambio de cámaras, resolución, FPS o exposiciones.

El arranque persistente usa `windows/start-beverage-trial.ps1`: crea solo dos
tareas temporales con nombres `FaceGuard-BeverageCapture-2026-11-09` y
`FaceGuard-BeverageAnalysis-2026-11-09`. Son del usuario actual, sin elevar
privilegios ni almacenar contraseñas; usan `pythonw` para no abrir ventanas.
El Programador de tareas las mantiene independientes del chat. No sustituyen
tareas existentes, no se repiten a diario y caducan al día siguiente. La captura
y el observador nocturno conservan estado en disco y se pueden reanudar.

El colector consulta el estado una vez por minuto y obtiene un JPEG de
`/snapshot` en cada Raspberry y de `snapshot.cgi` en Dahua. No abre otro stream,
no usa GPU, no extrae frames recorriendo videos, no usa el preview reducido.
Admite el estado tanto del relay como de uStreamer y rechaza fuentes obsoletas,
JPEG incompletos e imágenes por debajo de 640x360. Registra resolución, bytes,
hora, hash y errores sin credenciales. Límite: 12 GiB de nuevas imágenes y 20 GiB
libres. Se guardan los originales de esta prueba para revisar falsos negativos.

El observador espera a que finalice la captura y al lote nocturno **completado
del 10 de noviembre**, no solo a que esté inactivo. No ejecuta inferencia si hay
videos, recortes, procesamiento manual o vectores en preparación. Vuelve a
consultar antes de cada pequeño grupo (máximo tres imágenes o unos segundos).
El control es observacional entre procesos, no un mutex de GPU compartido:
queda una posible carrera con trabajo nuevo. No afirmar impacto cero.
Si la cola principal no termina antes de las 08:30, el experimento termina
incompleto y lo declara. Ese límite solo afecta al experimento; no determina
cuándo arrancan o paran las cámaras.

Grounding DINO Tiny se carga una vez, después del control nocturno. Usa pesos
safetensors con revisión fijada en el manifiesto y kernels PyTorch normales,
sin compilar extensiones CUDA de terceros. Todo el procesamiento de imágenes
es local. SlimSAM-77 queda descargado y opcional mediante `--slimsam`, solo para
imágenes positivas y como máximo cinco cajas por imagen. La primera calibración
es DINO únicamente. Los pesos y dependencias se descargan de sus fuentes
oficiales; la ejecución posterior usa archivos locales.

El detector redimensiona internamente la imagen; `model_input_hw` deja el tamaño
real de entrada en cada resultado. Esta primera prueba no usa mosaicos, así que
las latas pequeñas o lejanas pueden perderse. Las cajas de distintas etiquetas
que se solapan se deduplican, pero no se cuentan recipientes únicos entre minutos.

Resultados: `capture.json`, `capture.jsonl`, `analysis.json`, `report.html` y
carpetas `images`/`detections`. El reporte separa carga, primera inferencia,
promedio posterior, p95, pico de memoria **del modelo PyTorch**, controles de
disponibilidad y proyección para todas las fotos guardadas. No confundir esa
proyección con una corrida completa ni con el tiempo total de la cola nocturna.
No se suben imágenes a servicios externos. No hay borrado automático de muestras
en esta prueba. Crear un archivo `STOP` en la carpeta de ejecución detiene ambos
observadores, sin detener FaceGuard.

Entorno independiente: `requirements-beverages.txt`, CUDA 12.6 (PyTorch 2.7.1,
compatible con el driver 560.94 y la RTX 2070 SUPER de esta PC). El manifiesto de
pesos conserva el hash de revisión descargado, sin duplicar la base de datos.

## Revisión en FaceGuard

La pestaña **Bebidas** (`/#bebidas`) muestra la muestra publicada, el avance real
cuando sigue en análisis, y las coincidencias de recipientes por cámara y hora.
Cada evidencia abre el original y un acercamiento; las marcas Confirmado o
Descartado se guardan en el navegador, no en el registro de asistencia.

`windows/start-beverage-replay.ps1` reanuda la muestra de 100 fotos en CPU, a
prioridad baja y con dos hilos de inferencia. Conserva el intento nocturno en
`analysis.json` y escribe la nueva ejecución en `analysis-cpu.json`. Es una tarea
temporal de Windows, no un trabajo recurrente. Usa fotos existentes y no abre
streams, ocupa CUDA, pausa el motor ni programa otra captura.

`publish_beverage_report.py` publica solo fotos con coincidencias en la carpeta
local ignorada por Git `app/static-react/beverages/`; el resto permanece en F:.
Las fotos publicadas se copian sin alterar y el navegador dibuja los recuadros.
El índice se reemplaza de forma atómica, también durante el avance solicitado
con `--publish-progress`. Los cuadros que abarcan casi toda la imagen se omiten.
El build de la estación conserva la carpeta de evidencias. No hay despliegue
externo ni reinicio de FaceGuard para actualizar la pestaña.

La galería omite la línea pintada de la Dahua y la reja de la ELP 2 de esta
estación. La ELP 2 excluye un recuadro si cubre el 65 % de la foto o más;
se mide en el cuadro original, antes de hacer zoom. Los postes y la reja
entreabierta se reconocen por sus contornos y se omiten si aparecen en tres
fotos distintas del informe. La raya se reconoce por su recorrido en la
Dahua y se omite aunque solo aparezca en una foto o el modelo cambie la
etiqueta. Los recuadros pequeños sobre o junto a la raya siguen visibles.
No se cambia el umbral del modelo;
si cambia el encuadre, se deben validar de nuevo las formas.

## Completar la misma prueba en GPU

`windows/start-beverage-gpu-replay.ps1` programa una sola prueba de fotos
existentes, con hasta tres ventanas entre las 00:30 y las 08:30 (Ciudad de
México). No captura material nuevo. Reutiliza los resultados compatibles de
`analysis-cpu.json` y analiza todo lo que falta con Grounding DINO en CUDA,
sin SlimSAM ni alternativa de inferencia en CPU. El estado reanudable y las
métricas exclusivas de GPU están en `analysis-gpu.json`.

Tras el pase de lista de esa madrugada, comprueba que FaceGuard no esté
procesando video, recortes, vectores ni mantenimiento y que haya margen de
memoria en la GPU. Repite la comprobación entre grupos cortos. Si aparece
trabajo prioritario, el proceso que cargó el modelo termina para liberar CUDA;
el siguiente intento continúa desde el avance guardado. Es un control
observacional y no pausa la captura ni cambia el motor de FaceGuard. El
resultado se publica en Bebidas tras liberar la GPU y se conserva el original.

`-Now` permite una prueba puntual autorizada fuera de ese horario, por un
máximo de 90 minutos. Conserva la prioridad de FaceGuard y usa precisión mixta
con un límite menor de VRAM. Divide las consultas independientes de atención
deformable en bloques internos; no cambia los tamaños de entrada ni los
umbrales. El reporte distingue el modo de cada inferencia y registra la
primera inferencia, tiempos por foto y finalización. No cambia la tarea
nocturna ni las grabaciones.

## Muestreo diario (FaceGuard local)

`windows/install-beverage-daily.ps1` instala las tareas permanentes
`FaceGuard-Beverage-DailyCapture` y `FaceGuard-Beverage-NightGPU`. Se ejecutan
con la misma sesión de Windows que FaceGuard y tienen disparadores diarios y
al iniciar sesión. No modifican el motor, los FPS ni la grabación.

El colector guarda un JPEG por cámara que esté grabando en cada intervalo de
30 segundos. Las muestras de cada fecha se separan en `F:\FaceGuardData\experiments\beverages\daily\AAAA-MM-DD`;
el cierre es a las 00:30, hora de Ciudad de México. Si la PC estuvo apagada,
reanuda la captura al volver a estar disponible, sin simular fotos faltantes.
La tarea nocturna espera el pase de lista de esa madrugada y la GPU libre;
si no puede terminar antes de las 08:30, continúa otra madrugada desde el
avance guardado. Ese límite no controla las cámaras.

En **Bebidas** se navega por un solo historial, del día más reciente al más
antiguo. La fecha local encabeza cada grupo y distingue la captura, el análisis
pendiente y los resultados. El índice `daily/history.json` solo lista fechas;
la vista carga informes e imágenes a medida que se consultan. Solo se publican
coincidencias revisables. Los
originales positivos quedan en F: y las vistas para el navegador se guardan
reducidas; los JPEG sin detecciones se retiran solo tras publicar el informe
completo. No se limpian fotos de la prueba ni los videos de FaceGuard.

`beverage_daily.py refilter` muestra cuántas coincidencias ocultaría el filtro
actual en los informes ya publicados. Con `--backup-dir` a una ruta local nueva
fuera de la galería, aplica el cambio y actualiza los totales del Dashboard,
con copia de los JSON anteriores. No usa CUDA, no borra imágenes y solo se
aplica fuera de la ventana nocturna de publicación.
