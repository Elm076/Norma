# Forma

PoC para Android e iOS con registro de entrenamientos, historial local y análisis de técnica. El modelo estima 33 puntos del cuerpo y compara cada repetición con el objetivo elegido. [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web)

## Probar la app

Abre [www/index.html](www/index.html). En **Inicio** encontrarás tu actividad de los últimos siete días y el historial de entrenamientos. Para registrar una sesión, ve a **Rutinas** y elige **Comenzar entrenamiento**.

Para analizar una serie con la cámara, pulsa **Analizar técnica** en Inicio y toca el nombre del ejercicio. Puedes buscar por nombre en español o inglés, con o sin tildes, y combinar los filtros **Grupo Muscular** y **Material**. Los filtros también están disponibles al añadir ejercicios a una rutina. La tecla Intro elige el primer resultado. Cerrar el buscador conserva el ejercicio, el objetivo y el peso.

El selector muestra las 431 fichas al abrirse. Cada ficha aparece con todos los materiales de sus variantes en Hevy. Por ejemplo, encontrarás el press de banca tanto al seleccionar **Barra** como **Mancuerna**. Para quitar un filtro, elige **Todos** o **Todos los materiales** en su desplegable.

- **Con análisis** filtra los 271 ejercicios con referencia de movimiento. Pulsa **Probar demo** para simular tres repeticiones o una serie isométrica en unos 13 segundos. Varios ejercicios comparten una referencia de ángulo o de separación entre articulaciones.
- **Medición libre** permite grabar las otras 160 actividades, elegir una articulación y observar el ángulo actual, el mínimo y el máximo. **Probar medición** muestra un ejemplo del ángulo. En este modo no hay conteo de repeticiones ni valoración de técnica.

Las simulaciones alimentan el mismo analizador que la cámara. Pulsa la imagen o el esquema para consultar el encuadre y los criterios del movimiento.

### Catálogo de ejercicios

El [catálogo local](www/hevy.js) reúne las 451 plantillas activas de la biblioteca de Hevy comprobadas el 28 de diciembre de 2026 y 26 títulos personalizados encontrados en la cuenta. Las variantes con barra y mancuernas y los nombres equivalentes comparten ficha. Hay 431 fichas seleccionables. La búsqueda funciona sin conexión. Los cambios posteriores en Hevy requieren actualizar la copia local.

Cada ficha enlaza los títulos de Hevy con un patrón de [medición](www/exercises.js). Los identificadores públicos permiten comprobar la cobertura. Los ejercicios personalizados conservan sus nombres como alias, sin identificadores de cuenta, rutinas ni credenciales. Para añadir un ejercicio sin referencia específica usa el patrón `observe`. Al cambiar el catálogo, actualiza los recuentos en [las pruebas](tests/catalog.test.mjs) y la versión de caché en [sw.js](www/sw.js).

Para usar la cámara web, ejecuta desde la carpeta que contiene este README y abre [localhost](http://localhost:8000).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory www
```

- **Android por USB**. Con la depuración USB autorizada y el servidor en marcha, ejecuta `adb reverse tcp:8000 tcp:8000` y abre `http://localhost:8000` en Chrome del teléfono.
- **PWA en móvil**. Sirve el contenido de `www/` desde un origen HTTPS. Abre esa dirección en Chrome de Android o Safari de iOS y añade Forma a la pantalla de inicio. El navegador requiere un contexto seguro para acceder a la cámara. [Requisitos de getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- **Conexión**. En web, el primer análisis descarga MediaPipe de jsDelivr y Pose Landmarker Lite de Google. El servicio de caché conserva los recursos cargados si el navegador lo permite. Solo se piden permisos de vídeo. Los fotogramas se procesan en el dispositivo.

## Proyecto móvil con Capacitor

Requiere Node.js 22 o superior con npm, internet para la instalación inicial y las herramientas de la plataforma correspondiente. [Entorno de Capacitor 8](https://capacitorjs.com/docs/v8/getting-started/environment-setup)

```sh
npm install
```

En Android, usa Android Studio con el SDK de Android.

```sh
npm run android
npx cap open android
```

En iOS, usa Xcode en macOS. Selecciona tu equipo de firma para instalar en un iPhone.

```sh
npm run ios
npx cap open ios
```

Elige un dispositivo físico en el IDE y ejecuta la app. Cada comando `npm run` de plataforma prepara `dist/`, incorpora el modelo y WebAssembly locales, genera el proyecto si hace falta, declara la cámara y sincroniza los cambios. Repite el comando después de modificar `www/`. El identificador de ejemplo es `app.normagym.coach`. En iOS, el script incluye [PrivacyInfo.xcprivacy](PrivacyInfo.xcprivacy) como recurso de la aplicación para [Filesystem](https://capacitorjs.com/docs/v8/apis/filesystem) y conserva el manifiesto si ya existe.

## Rutinas de Hevy

En **Mis rutinas**, toca una tarjeta para mostrar **Comenzar entrenamiento** y **Editar rutina**. Tócala de nuevo o pulsa el icono del ojo para consultar los ejercicios, sus notas y las series previstas. Puedes volver a la lista sin cambiar el entrenamiento en curso. Para registrar y guardar series, elige **Comenzar entrenamiento**.

Para importar tus rutinas, pulsa **Importar Hevy** y selecciona un archivo JSON. El archivo puede contener una lista de rutinas o un objeto con una propiedad `routines`. Forma identifica los ejercicios por su plantilla o por un nombre exacto del catálogo. Al volver a importar el mismo archivo, conserva las rutinas y notas que ya guardaste.

Abre el editor de una rutina para cambiar las **Notas del ejercicio**, el **Peso inicial** o el **Descanso (s)** de cada ejercicio. Se aprovechan los descansos que vienen en el plan de Hevy. Deja el campo en blanco o escribe cero para desactivar el descanso.

Guarda el archivo como `rutinas-hevy.local.json` en la raíz de la app, junto a `package.json`, para incluirlo al ejecutar `npm run android` o `npm run ios`. Git ignora ese archivo. Forma importa las rutinas una vez por instalación, conservando las que ya estén guardadas.

Para usar otro archivo, indica su ruta en `FORMA_HEVY_ROUTINES_FILE`. Para preparar una compilación destinada a otras personas, ejecuta `FORMA_HEVY_ROUTINES_FILE= npm run android` o su equivalente en iOS. Así el paquete se genera sin datos personales.

## Entrenamiento en directo

El cronómetro empieza al pulsar **Comenzar entrenamiento**. La franja superior muestra el tiempo y el número de series completadas. La tarjeta inicial incluye el volumen, los récords y un botón para pausar y reanudar ambos relojes. Puedes volver a la lista, consultar otra rutina o pasar al análisis con la cámara. En las demás pantallas, una franja fija muestra el nombre de la rutina, el tiempo en directo y las series hechas. Pulsa el nombre para volver, incluso tras reabrir la app. A su lado están los botones de pausa, finalización y descarte.

- Ajusta los kilos, repeticiones y RIR de una serie y toca su marca de la derecha. Vuelve a tocarla para corregir datos. Las series de Hevy programadas exclusivamente por tiempo admiten segundos.
- Desliza una serie a la izquierda o toca su número para eliminarla. Puedes deshacer la eliminación. Añadir o quitar series y ejercicios durante el entrenamiento conserva la plantilla original. Los comentarios de la sesión quedan en el historial.
- Ajusta el próximo descanso del ejercicio en pasos de 15 segundos. Si ya hay un descanso en marcha, los botones de la barra inferior cambian solo la cuenta actual. Al llegar a cero se reproduce un aviso mediante Web Audio. Si el sistema suspende la app o silencia el dispositivo, el sonido puede no oírse. Un ejercicio sin descanso no programa aviso. **Omitir** cancela la cuenta actual y su aviso, conservando el tiempo del próximo descanso. También puedes omitirlo desde la franja fija.
- **Finalizar entrenamiento** guarda las series marcadas. **Descartar entrenamiento** elimina la sesión en curso y sus vídeos vinculados. Ambas acciones requieren dos confirmaciones desde cualquier pantalla. Si hay una grabación en marcha, primero termina la serie para revisarla.

### Vídeos y análisis del entrenamiento

Pulsa la cámara de una serie para grabarla. La cámara de la cabecera del ejercicio selecciona la primera serie disponible. También puedes entrar desde **Analizar técnica** y elegir una fila en **Vincular al entrenamiento**. Si prefieres analizar por separado, selecciona **Sin vincular al entrenamiento**. Las demos están excluidas.

Al finalizar la grabación, Forma vincula las métricas disponibles a esa fila y rellena el peso y las repeticiones detectadas si estaba pendiente. Puedes revisar estos datos y ajustar el RIR antes de marcar la serie. Las series ya marcadas mantienen sus valores. Pulsa **Guardar vídeo con la serie** para conservar la versión anotada en IndexedDB. Puedes pedirlo durante la preparación y cancelar la petición mientras se prepara. Mantén la app abierta hasta que se confirme el guardado. La exportación a un archivo externo es independiente.

Pulsa **Volver a la serie**, revisa el resultado y marca la serie como completada. Solo las filas marcadas y sus análisis pasan al historial al finalizar. Los botones de análisis y reproducción de cada fila abren el detalle tanto durante el entrenamiento como en el historial. Incluye la velocidad en ambas fases, la fuerza y la aceleración concéntricas cuando se pueden estimar, y el detalle por repetición. Si guardaste el vídeo, puedes saltar a los picos de aceleración.

### Historial y marcas personales

El resumen de **Inicio** muestra los últimos siete días, el mes o año natural en curso o todo el historial. Suma el tiempo registrado sin pausas. Despliega **Grupos trabajados** para ver el reparto. También aparece al abrir cualquier entrenamiento.

El reparto estima el volumen por grupos a partir de las series marcadas. Cada serie cuenta como 1 para el músculo principal y 0,5 para cada secundario. El porcentaje usa la suma de estas contribuciones, mientras que el contador general cuenta cada serie una vez. Por ejemplo, dos series de press de banca con objetivo pectoral aportan 2 a pecho, 1 a hombros y 1 a tríceps. Los grupos secundarios proceden de las plantillas públicas de Hevy, sin repetir músculos al agrupar variantes. Los ejercicios personalizados usan movimientos equivalentes. En press de banca y sentadilla se respeta el objetivo muscular elegido. Es una estimación del volumen programado por grupo, independiente de las fuerzas que estima la cámara.

Un récord activa un sonido breve y un aviso de dos segundos. El trofeo de la fila abre los valores superados en esa serie. Si vuelves a batir la misma marca en otro intento, ambos trofeos conservan su propio resultado y el resumen muestra el mejor. Puedes deslizar hacia la izquierda para eliminar una fila con trofeo.

En **Inicio**, usa la lupa para filtrar por rutina o ejercicio. Pulsa un entrenamiento para consultar sus series. Al tocar un ejercicio puedes comparar sus marcas y revisar todas las fechas en que lo registraste. Durante una sesión, el campo **1RM** abre la misma consulta y muestra el máximo histórico estimado de ese ejercicio. Si todavía no hay una estimación, muestra un guion.

El volumen suma los kilos registrados multiplicados por las repeticiones. Forma calcula tres marcas por ejercicio del catálogo, compartidas entre rutinas. Son el mayor peso por repetición, el mayor volumen de una serie y el mayor 1RM estimado. La primera marca positiva sirve como referencia y los empates la conservan. Se aplica la fórmula de Epley de esta app con RIR cero si queda vacío. Las series por tiempo cuentan como completadas sin convertir segundos en repeticiones.

Como invitado, los datos se guardan solo en el dispositivo. Con una cuenta y [Supabase configurado](supabase/README.md), se sincronizan automáticamente el perfil, las rutinas, los entrenamientos finalizados y las métricas de las series guardadas. Los vídeos permanecen en el dispositivo. La app comprueba los cambios al abrirse, iniciar sesión, guardar, recuperar la conexión o volver al primer plano y cada cinco minutos mientras esté visible. **Perfil** muestra el estado, los cambios pendientes y la última sincronización. Si falla la conexión, la app vuelve a intentarlo automáticamente.

Tras iniciar sesión, abre **Perfil → Editar perfil** para cambiar tu nombre de usuario en Norma, seleccionar una foto de la galería o hacerla con la cámara. **Quitar foto** recupera las iniciales. El nombre completo, el sexo, la altura en cm y el peso en kg son opcionales. Puedes usar coma o punto para indicar un decimal. Los datos se actualizan al pulsar **Guardar cambios**. El peso del perfil es independiente del registrado en los entrenamientos.

En Android e iOS, Forma copia las rutinas, borradores e historial anteriores de `localStorage` a IndexedDB al abrir la nueva versión por primera vez. Al finalizar, guarda el historial y cierra la sesión activa en una sola transacción. Si falla la escritura, puedes reintentarlo. La versión web sigue utilizando `localStorage`.

Cada entrenamiento conserva su nombre y sus datos al cambiar o borrar la rutina. Los entrenamientos antiguos sin cronómetro se muestran sin duración. Borrar los datos de la app o del sitio elimina los registros. El comparador de la cámara mantiene su propio historial de métricas.

## Prueba con cámara

1. Escoge ejercicio y objetivo. Para pesos libres, suma la barra y los discos o ambas mancuernas. Los 20 kg iniciales en press de banca y sentadilla son un ejemplo. Para dominadas y fondos sin asistencia, indica por separado peso corporal y lastre. En máquinas indica la carga seleccionada. Pulsa la guía para consultar las convenciones del ejercicio.
2. Fija el teléfono nivelado, encuadra solo a una persona y pulsa **Activar cámara**. Para press de banca plano, apunta desde los pies del banco, ligeramente por encima del torso, con ambas muñecas, codos y hombros visibles. Para sentadilla con barra, usa una vista lateral a la altura de la cadera con piernas, tobillos y hombros visibles.
3. Comprueba el esqueleto en la vista previa. Pulsa **Grabar serie** y sigue la indicación de inicio del ejercicio. Las líneas turquesa muestran la trayectoria reciente. Vuelve a la posición inicial para completar una repetición. El resultado permanece hasta cuatro segundos en reposo. Al volver a moverte o perder el encuadre, reaparecen las indicaciones en directo. Si falta seguimiento más de 450 ms, el intento en curso se descarta.
4. Pulsa **Finalizar serie** para ver el resumen. La grabación sin audio dura hasta tres minutos. La cámara se libera al pasar a segundo plano. Si el dispositivo carece de [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder) o [captura de canvas](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream), la app conserva el análisis en directo.
5. Mantén Forma abierta mientras se prepara el vídeo. Puedes revisar el análisis e indicar el RIR durante la espera. Si se interrumpe el proceso, pulsa **Reintentar vídeo**. Guarda el archivo antes de pulsar **Nueva serie**.

## Vídeo anotado

[La grabación](www/video.js) compone la imagen con el esqueleto estabilizado y las trayectorias que ves en pantalla. El archivo incluye las anotaciones aunque se abra en otro reproductor. En medición libre e isometría se muestran el modo, el tiempo y el esqueleto.

En ejercicios dinámicos, al cerrar cada repetición se conservan temporalmente las mismas muestras válidas que usa el resumen. Al finalizar la serie, un segundo pase local incorpora las mediciones al vídeo siguiendo el tiempo de cada fotograma. Tarda aproximadamente lo que dura la serie. Las bandas de datos dejan libre el encuadre del cuerpo.

- La franja superior muestra el reloj y, durante las repeticiones, la fase. En la inferior, las cifras se actualizan cada 0,25 s y al llegar al pico. Esta cadencia solo afecta al dibujo. El análisis utiliza todas las muestras válidas.
- La velocidad en m/s es la magnitud de la velocidad proyectada del punto seguido en ambas fases. La fuerza en N se estima únicamente durante la concéntrica si se conoce el modelo de carga. Cuando falta un dato actual, **Pico R1** identifica el valor que tenía en el instante del pico de aceleración de la primera repetición. El guion indica que tampoco hay un valor de referencia.
- Cada pico de aceleración concéntrica en m/s² permanece visible hasta el siguiente o hasta el final del vídeo. El máximo de la serie se destaca en verde. Las tarjetas bajo el vídeo conservan la hora del pico, la velocidad y, si está disponible, la fuerza en ese mismo instante. Los máximos de velocidad y fuerza pueden ocurrir en otros momentos.
- Pulsa una tarjeta para reproducir desde 0,4 s antes del pico. Puedes pausar, desplazarte por el vídeo o elegir **0,5×** para revisarlo a cámara lenta. El archivo se guarda a velocidad normal.
- En la web, **Descargar vídeo anotado** guarda el MP4 o WebM compatible con el navegador. En Android, **Guardar vídeo anotado** escribe en `Documentos/Forma`. En iOS y cuando Android no permite escribir ahí, [Forma abre el menú del sistema](https://capacitorjs.com/docs/v8/apis/share) para elegir destino. Elige **Guardar en Archivos** en iOS.
- **Guardar serie** guarda otra copia de las métricas en el comparador, que excluye vídeos y muestras por fotograma. La cámara, el análisis y la composición funcionan en el dispositivo.

## Rendimiento y progresión

La guía de cada ejercicio dinámico indica qué fase va primero. Forma muestra la fase en directo y registra por separado la **concéntrica** y la **excéntrica** de cada repetición completa. En sentadilla y press de banca se empieza arriba y la subida es concéntrica. En curl se empieza con el brazo extendido y la flexión es concéntrica. En jalón al pecho la concéntrica corresponde al tirón hacia abajo.

| Métrica por repetición y por serie | Concéntrica | Excéntrica |
| --- | --- | --- |
| Duración, total y media por repetición | Sí | Sí |
| Rapidez media y máxima (m/s) | Sí | Sí |
| Aceleración media y máxima (m/s²) | Sí | — |
| Fuerza media y máxima (N), si la carga permite estimarla | Sí | — |

Las pausas detectadas en el cambio de sentido se contabilizan aparte. Si hay pocas muestras o baja visibilidad, el resumen muestra un guion en el dato afectado. El desglose indica el motivo. El momento por lado en N·m de press y sentadilla sigue indicando el pico del ciclo completo.

Al finalizar una serie dinámica, indica las **repeticiones en reserva (RIR)** de 0 a 10. Cero significa que no podrías completar otra repetición. Si omites el RIR puedes revisar la cinemática y el vídeo. En el comparador de la cámara el cálculo de 1RM y el guardado independiente requieren un valor. En el entrenamiento el RIR es opcional.

Pulsa **Guardar serie** para conservar el resumen y las métricas por fase de cada repetición en este dispositivo. **Ver series anteriores** muestra hasta 20 registros por ejercicio, objetivo y relación de polea, con una gráfica a partir de dos estimaciones de 1RM. Usa **Ver por repetición** para desplegar los datos individuales. Elige otra serie en **Comparar con** para ver el cambio en kilos y porcentaje. Las series guardadas antes del desglose conservan el 1RM y se identifican como registros sin fases. El comparador usa `localStorage`, se pierde al borrar los datos de la app y excluye vídeo y coordenadas. Las demos solo se comparan entre sí en memoria hasta recargar la app.

El **1RM estimado** usa una adaptación de Epley. Forma aproxima las repeticiones posibles sumando el RIR a las repeticiones detectadas y calcula `masa × (1 + (repeticiones + RIR) / 30)`. Para una única repetición sin reserva conserva la masa levantada. Como ejemplo, 60 kg × 6 con RIR 2 dan 76 kg. Una serie de 70 kg × 4 con RIR 1 da 81,7 kg, una diferencia de +7,5 %. [Fórmula de Epley y concepto de RIR](https://thecsca.ca/selecting-appropriate-training-load/).

La estimación incluye los ciclos marcados para revisar. Comprueba el conteo, el recorrido, el equipo y la ejecución antes de comparar. La app avisa si las repeticiones más el RIR superan 10 o si el RIR es mayor de 3. Son criterios orientativos. La precisión depende del ejercicio y de la percepción del esfuerzo. [Variabilidad entre ejercicios](https://link.springer.com/article/10.1007/s40279-023-01937-7) y [precisión del RIR](https://pmc.ncbi.nlm.nih.gov/articles/PMC5712461/).

### Cálculo de las métricas

En las 270 fichas dinámicas, [motion.js](www/motion.js) conserva hasta 400 ms de la salida de la posición inicial mientras confirma el movimiento. [performance.js](www/performance.js) localiza el extremo del recorrido articular sin el retardo del filtro de conteo. Usa el máximo respaldado por dos muestras consecutivas. Si el recorrido se mantiene a menos de 0,6 puntos porcentuales del extremo durante al menos 300 ms, ese intervalo se considera una pausa. El orden depende de la posición inicial indicada en [exercises.js](www/exercises.js). Si se pierde el giro, se omite el desglose de esa repetición.

La trayectoria sigue un punto corporal, como el centro de las muñecas en press de banca o el hombro visible en sentadilla. La rapidez y la magnitud de la aceleración se proyectan sobre el plano de la imagen. Se estima una escala fija **por fase** con la mediana de las proporciones entre segmentos corporales en metros y píxeles. La posición se toma de la imagen porque las coordenadas métricas de [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web) tienen el origen en la pelvis.

Cada fase se valida y suaviza por separado. Los ajustes cuadráticos locales utilizan marcas de tiempo del vídeo y al menos dos muestras a cada lado dentro de la misma fase. Solo la concéntrica aporta muestras a la aceleración, la dirección del tirón de la polea y la fuerza. Se descartan trayectorias con menos de siete muestras, menos de medio segundo, saltos, huecos mayores de 210 ms, baja visibilidad o escala inestable. Las medias se ponderan por el tiempo observado en cada fase y los máximos proceden de las muestras suavizadas. Se indica cuántas trayectorias son válidas. Las duraciones se miden entre umbrales de detección y el volumen multiplica la masa por los ciclos detectados.

| Tipo de carga | Fuerza estimada y carga usada para el 1RM |
| --- | --- |
| Peso libre | Componente vertical sobre la carga externa, `F = masa × (9,81 + aceleración vertical)`, positiva hacia arriba. Se supone que el punto seguido acompaña al peso. |
| Dominadas y fondos en suspensión | Fuerza vertical de soporte usando el hombro como aproximación al movimiento del cuerpo. La masa del sistema y su 1RM incluyen peso corporal y lastre. |
| Polea de tirón recto | Con transmisión conocida, `F = k × masa de placas × (9,81 + k × aceleración en la dirección del tirón)`. Se usa k = 1 para 1:1 y 0,5 para 2:1. Se omite la fuerza si la trayectoria es demasiado curva. El 1RM se expresa en kilos de placas. |
| Máquina o transmisión desconocida | Se conserva la carga seleccionada en kg y se omite la fuerza en N. El 1RM se refiere al ajuste de ese equipo. |
| Bandas, asistencia o peso corporal parcialmente apoyado | Se conserva la cinemática, el conteo y el RIR. Falta una masa efectiva para estimar la fuerza y el 1RM. |
| Elevación isométrica | Se registran la carga y el tiempo en rango. Al carecer de fase concéntrica se omiten la aceleración, la fuerza y el 1RM. |

Estos modelos simplificados aplican la [segunda ley de Newton](https://openstax.org/books/university-physics-volume-1/pages/5-3-newtons-second-law) y la [ventaja mecánica ideal](https://openstax.org/books/physics/pages/9-3-simple-machines). Ignoran rozamiento, holgura, movimiento en profundidad y diferencias entre la trayectoria del cuerpo y la carga. La cámara no es un dinamómetro. Ni los picos ni el 1RM se han validado con instrumentación física. Los newtons y el 1RM se calculan por separado.

## Qué significan los resultados

En los ejercicios con **Recorrido** y **Ritmo**, se mide el ángulo proyectado del lado visible o la separación de muñecas o rodillas en relación con la anchura de hombros o caderas. Se señala un ciclo por debajo del 90 % del recorrido de referencia. Ritmo añade un mínimo de 2,5 s por ciclo. La elevación lateral isométrica suma el tiempo en el rango elegido y muestra el tramo continuo más largo. Estos umbrales son heurísticas del prototipo y dependen de la perspectiva y visibilidad de las articulaciones.

| Ejercicio e intención | Referencia que usa el prototipo en la zona baja |
| --- | --- |
| Press · Pectoral | Distancia entre muñecas de 1,25 a 2 veces la anchura de hombros |
| Press · Tríceps | Distancia de 0,78 a 1,24 veces la anchura de hombros |
| Sentadilla · Cuádriceps | Inclinación del tronco menos la de la tibia, hasta 5° |
| Sentadilla · Glúteos | La misma diferencia, 10° o más |

Los umbrales de [motion.js](www/motion.js) son heurísticas del PoC, pendientes de calibración con vídeos etiquetados. Se revisan también el recorrido y, en press, el desnivel entre muñecas. La adecuación a la referencia no garantiza una técnica segura ni demuestra qué músculo predomina. Los datos sobre agarre y actividad muscular varían según las condiciones del ejercicio. [Estudio de agarres](https://pubmed.ncbi.nlm.nih.gov/34198674/) · [Fuerzas laterales en press](https://pubmed.ncbi.nlm.nih.gov/37624134/) · [Inclinaciones en sentadilla](https://pubmed.ncbi.nlm.nih.gov/37001335/)

El **momento externo por lado** se estima en N·m mediante `(kg × 9,81 / 2) × distancia horizontal en metros`. Se usa la coordenada horizontal de los puntos 3D del modelo. El punto de aplicación aproximado es la muñeca en press y el hombro en sentadilla. En press se promedian ambos brazos. La estimación supone reparto simétrico y cámara nivelada. Omite aceleraciones, peso corporal, fuerzas laterales y componentes fuera del plano. La perspectiva, la postura tumbada y las oclusiones por los discos pueden alterar los resultados. Para estimar fuerzas de músculos individuales hacen falta más datos y un modelo musculoesquelético. [Modelado de fuerzas musculares](https://pubmed.ncbi.nlm.nih.gov/17070969/)

## Avatar 3D del buscador y las rutinas

Las 23 figuras musculares y las 56 posturas se renderizan antes de compilar. La app carga dos láminas PNG transparentes desde `www/assets` y reutiliza las posturas entre ejercicios similares. El rojo identifica la zona destacada de cada ilustración.

El modelo está en [body.mjs](tools/avatar/body.mjs) y las posiciones de las articulaciones, las cámaras y el material en [poses.mjs](tools/avatar/poses.mjs). Para actualizar las láminas tras editar el modelo, ejecuta `node tools/avatar/generate.mjs` con Node 22.2 o posterior y un compilador C++17 (`c++` o la variable `CXX`). Las imágenes ya están incluidas en el repositorio, así que puedes compilar la app directamente.

## Verificación

Ejecuta `npm test` para comprobar el catálogo, la búsqueda, los ciclos, el encuadre y las pérdidas de seguimiento. [Las pruebas de rendimiento](tests/performance.test.mjs) cubren ambos órdenes de fase, ritmos asimétricos, pausas, pérdidas en el giro, aceleraciones conocidas, distintas frecuencias, transmisión, masa, RIR y agregación temporal. También verifican que variar solo la excéntrica conserve los resultados concéntricos. [Las pruebas de vídeo](tests/video.test.mjs) comprueban la sincronización de los relojes, la interpolación y la coincidencia entre las marcas y el resumen. Para validar el PoC en cada móvil, contrasta el conteo con el vídeo y las estimaciones mecánicas con un sensor de referencia.

<details>
<summary>Imagen de referencia</summary>

[ejercicios.png](www/assets/ejercicios.png) se generó con la herramienta integrada ImageGen. Se utilizó el siguiente prompt.

> Photorealistic editorial sports photography diptych. A wide 2:1 asset for a Spanish gym app, exactly 2 separate square photographs side-by-side, equal halves with a hard dividing edge at 50%, no gutter. Both frames feature the same athletic adult man, tan skin, short dark hair, short stubble beard, wearing a pale sage-gray sleeveless athletic top, black shorts and white trainers, in a premium dark industrial gym, soft directional light from high large factory windows, slightly desaturated rich charcoal greens with subtle film grain, crisp highlights and shadow detail. LEFT PHOTO: medium shot of the athlete lying flat on his back on a horizontal flat bench doing a barbell bench press, viewed from the foot end at a slightly elevated frontal three-quarter angle. His two wrists firmly grip a straight steel barbell slightly wider than shoulder width above the middle of his chest, elbows bent at 90 degrees, both arms, hands and shoulders clear in the frame, bar and symmetrical black bumper plates, focused expression. RIGHT PHOTO: a separate pure side-on profile of the athlete facing right, doing a barbell back squat, thighs almost parallel to floor, bar across upper back, round black plates, whole body and entire shoes visible. In each photo center the subject with breathing room top and bottom for mobile cropping. Sports magazine, authentic, incredibly realistic texture, anatomically natural. No text, graphics, line overlays, logos, numerals, watermarks or other people anywhere.

</details>
