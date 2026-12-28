# Forma

PoC para Android e iOS con una interfaz en español y análisis local de pose. Selecciona el ejercicio y la intención antes de empezar. El modelo estima 33 puntos del cuerpo. Un analizador temporal compara cada repetición con el objetivo elegido. [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web)

## Probar la app

Abre [www/index.html](www/index.html) y pulsa **Buscar ejercicio**. Escribe el nombre en español o inglés, con o sin tildes. Puedes combinar palabras en cualquier orden, buscar por músculo y filtrar por zona. Prueba «jalon», «bench press» o «rumano mancuernas». La lupa abre la lista y la tecla Intro elige el primer resultado. Cerrar el buscador conserva el ejercicio, el objetivo y el peso.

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

Elige un dispositivo físico en el IDE y ejecuta la app. Cada comando `npm run` de plataforma prepara `dist/`, incorpora el modelo y WebAssembly locales, genera el proyecto si hace falta, declara la cámara y sincroniza los cambios. Repite el comando después de modificar `www/`. El identificador de ejemplo es `app.formagym.coach`.

## Prueba con cámara

1. Escoge ejercicio y objetivo. Para pesos libres, suma la barra y los discos o ambas mancuernas. Los 20 kg iniciales en press de banca y sentadilla son un ejemplo. Para dominadas y fondos sin asistencia, indica por separado peso corporal y lastre. En máquinas indica la carga seleccionada. Pulsa la guía para consultar las convenciones del ejercicio.
2. Fija el teléfono nivelado, encuadra solo a una persona y pulsa **Activar cámara**. Para press de banca plano, apunta desde los pies del banco, ligeramente por encima del torso, con ambas muñecas, codos y hombros visibles. Para sentadilla con barra, usa una vista lateral a la altura de la cadera con piernas, tobillos y hombros visibles.
3. Comprueba el esqueleto en la vista previa. Pulsa **Grabar serie** y sigue la indicación de inicio del ejercicio. Las líneas turquesa muestran la trayectoria reciente. Vuelve a la posición inicial para completar una repetición. Si falta seguimiento más de 450 ms, el intento en curso se descarta.
4. Pulsa **Finalizar serie** para ver el resumen. La grabación sin audio dura hasta tres minutos. La cámara se libera al pasar a segundo plano. Si el dispositivo carece de MediaRecorder, la app conserva el análisis en directo. [MediaRecorder](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder)
5. Revisa el vídeo original en el resumen. La web permite descargarlo. En la app empaquetada se conserva para reproducción hasta iniciar otra serie. El vídeo se mantiene en memoria, separado de la superposición.

## Rendimiento y progresión

Al finalizar una serie dinámica, indica las **repeticiones en reserva (RIR)** de 0 a 10. Cero significa que no podrías completar otra repetición. Si omites el RIR puedes revisar la cinemática y el vídeo. El 1RM y el guardado de series dinámicas requieren que elijas un valor.

Pulsa **Guardar serie** para conservar el resumen en este dispositivo. **Ver series anteriores** muestra hasta 20 registros por ejercicio, objetivo y relación de polea, con una gráfica a partir de dos estimaciones de 1RM. Elige otra serie en **Comparar con** para ver el cambio en kilos y porcentaje. El historial usa `localStorage`, se pierde al borrar los datos de la app y excluye vídeo y coordenadas. Las demos solo se comparan entre sí en memoria hasta recargar la app.

El **1RM estimado** usa una adaptación de Epley. Forma aproxima las repeticiones posibles sumando el RIR a las repeticiones detectadas y calcula `masa × (1 + (repeticiones + RIR) / 30)`. Para una única repetición sin reserva conserva la masa levantada. Como ejemplo, 60 kg × 6 con RIR 2 dan 76 kg. Una serie de 70 kg × 4 con RIR 1 da 81,7 kg, una diferencia de +7,5 %. [Fórmula de Epley y concepto de RIR](https://thecsca.ca/selecting-appropriate-training-load/).

La estimación incluye los ciclos marcados para revisar. Comprueba el conteo, el recorrido, el equipo y la ejecución antes de comparar. La app avisa si las repeticiones más el RIR superan 10 o si el RIR es mayor de 3. Son criterios orientativos. La precisión depende del ejercicio y de la percepción del esfuerzo. [Variabilidad entre ejercicios](https://link.springer.com/article/10.1007/s40279-023-01937-7) y [precisión del RIR](https://pmc.ncbi.nlm.nih.gov/articles/PMC5712461/).

### Cálculo de las métricas

En las 270 fichas dinámicas, [performance.js](www/performance.js) sigue un punto corporal durante la parte detectada de cada ciclo. En press de banca usa el centro de las muñecas y en sentadilla el hombro visible. La rapidez en m/s y la magnitud de la aceleración en m/s² se proyectan sobre el plano de la imagen. Se estima una escala fija por repetición con la mediana de las proporciones entre segmentos corporales en metros y píxeles. La posición se toma de la imagen porque las coordenadas métricas de [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web) tienen el origen en la pelvis.

Las derivadas usan ajustes cuadráticos locales con marcas de tiempo del vídeo y al menos dos muestras a cada lado. Se descartan trayectorias con menos de siete muestras, menos de medio segundo, saltos, huecos mayores de 210 ms o baja visibilidad y escala inestable. Las medias ponderan por el tiempo observado y los máximos proceden de las muestras suavizadas. Se informa de la cobertura. Los huecos no se cuentan como ceros. El tiempo en movimiento suma los intervalos entre los umbrales de detección y el volumen multiplica la masa por los ciclos detectados.

| Tipo de carga | Fuerza estimada y carga usada para el 1RM |
| --- | --- |
| Peso libre | Componente vertical sobre la carga externa, `F = masa × (9,81 + aceleración vertical)`, positiva hacia arriba. Se supone que el punto seguido acompaña al peso. |
| Dominadas y fondos en suspensión | Fuerza vertical de soporte usando el hombro como aproximación al movimiento del cuerpo. La masa del sistema y su 1RM incluyen peso corporal y lastre. |
| Polea de tirón recto | Con transmisión conocida, `F = k × masa de placas × (9,81 + k × aceleración en la dirección del tirón)`. Se usa k = 1 para 1:1 y 0,5 para 2:1. Se omite la fuerza si la trayectoria es demasiado curva. El 1RM se expresa en kilos de placas. |
| Máquina o transmisión desconocida | Se indica el peso nominal de la carga en N. La fuerza en el agarre depende del mecanismo. El 1RM se refiere al ajuste de ese equipo. |
| Bandas, asistencia o peso corporal parcialmente apoyado | Se conserva la cinemática, el conteo y el RIR. Falta una masa efectiva para estimar la fuerza y el 1RM. |
| Elevación isométrica | Se estima el sostén estático de la carga como `masa × 9,81` y se compara tiempo en rango. No hay ciclos ni 1RM. |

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

## Verificación

Ejecuta `npm test` para comprobar el catálogo, la búsqueda, los ciclos, el encuadre y las pérdidas de seguimiento. [Las pruebas de rendimiento](tests/performance.test.mjs) cubren aceleraciones conocidas, distintas frecuencias, transmisión, masa, RIR y agregación temporal. Para validar el PoC en cada móvil, contrasta el conteo con el vídeo y las estimaciones mecánicas con un sensor de referencia.

<details>
<summary>Imagen de referencia</summary>

[ejercicios.png](www/assets/ejercicios.png) se generó con la herramienta integrada ImageGen. Se utilizó el siguiente prompt.

> Photorealistic editorial sports photography diptych. A wide 2:1 asset for a Spanish gym app, exactly 2 separate square photographs side-by-side, equal halves with a hard dividing edge at 50%, no gutter. Both frames feature the same athletic adult man, tan skin, short dark hair, short stubble beard, wearing a pale sage-gray sleeveless athletic top, black shorts and white trainers, in a premium dark industrial gym, soft directional light from high large factory windows, slightly desaturated rich charcoal greens with subtle film grain, crisp highlights and shadow detail. LEFT PHOTO: medium shot of the athlete lying flat on his back on a horizontal flat bench doing a barbell bench press, viewed from the foot end at a slightly elevated frontal three-quarter angle. His two wrists firmly grip a straight steel barbell slightly wider than shoulder width above the middle of his chest, elbows bent at 90 degrees, both arms, hands and shoulders clear in the frame, bar and symmetrical black bumper plates, focused expression. RIGHT PHOTO: a separate pure side-on profile of the athlete facing right, doing a barbell back squat, thighs almost parallel to floor, bar across upper back, round black plates, whole body and entire shoes visible. In each photo center the subject with breathing room top and bottom for mobile cropping. Sports magazine, authentic, incredibly realistic texture, anatomically natural. No text, graphics, line overlays, logos, numerals, watermarks or other people anywhere.

</details>
