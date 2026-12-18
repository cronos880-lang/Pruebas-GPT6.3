# Visor STL a STEP · G8 en desarrollo

Rama de trabajo independiente de G7. Se conserva el visor R21 y la conversión local en WebAssembly. La evaluación en otros sistemas CAD sigue pendiente. Los ZIP históricos de otras versiones no contienen estos cambios.

La función de diagnóstico `compareVariants` de `tools/sections.mjs` compara ambas versiones a las mismas alturas del STL original y separa los cambios de huecos o islas de las capas que dejan de poder medirse.

## Motor

- Reconstrucción de perfiles de revolución, tubos y cortes mediante operaciones CAD. Se miden distancias muestreadas en ambos sentidos, volumen, área y número de sólidos antes de aceptar la vía directa.
- Agrupación de planos coplanarios para preservar polígonos y ajuste de discos suaves mediante B-splines. La prueba de 128 triángulos mide el agrupamiento antes de la exportación.
- Los redondeos toroidales locales con un único contorno y extensión inferior a 216° en ambos parámetros utilizan una superficie racional acotada. Las bandas completas siguen otra ruta.
- En contornos defectuosos se pueden simplificar tramos Bézier y corregir retornos en esquinas. Al retirar una cara plana colapsada se conservan las curvas spline con extremos separados más de 16 mm. Es un umbral experimental. Las pestañas cuyos arcos coinciden con el borde de una pared de revolución pueden compartir la arista. La aplicación advierte de estas reparaciones porque alteran la geometría local y una malla con todas las caras puede producir secciones abiertas.
- En extrusiones con curvas B-spline y reparaciones, polilíneas o superficies tóricas o B-spline, el motor comprueba el mallado antes de exportar. Las demás extrusiones pasan directamente a la comprobación del STEP reabierto. En las reparaciones puede sustituir un arco mayor por su cuerda si la flecha es inferior a 0,045 mm y mejora el ajuste a la pared cilíndrica. En ese caso muestra una advertencia.
- En extrusiones con triángulos colapsados y retornos de contorno se puede probar primero la esquina reparada. Se malla el STEP reabierto con dos precisiones distintas, eliminando la primera malla antes de calcular la segunda. Ambas deben conservar el número de caras y sólidos previsto y diferir menos del 1 % del STL en área y volumen. Si no supera la prueba se vuelve al recorrido habitual.
- Tras reparar una cara colapsada con un borde compartido, se agrupan tramos rectos consecutivos entre superficies cilíndricas o cónicas. Se conservan las esquinas como nudos de una curva B-spline. Se intenta unir superficies y aristas compatibles con tolerancias lineal de 0,0000001 mm y angular de 0,0000000001 rad. Si la reexportación no es válida, se reintenta sin esa unión y, si hace falta, sin agrupar.
- Al reabrir el STEP se comprueba que tenga sólidos y malla en todas las caras. Si la reescritura falla, se comprueba la salida anterior. Una conversión que tampoco supera esa prueba se detiene.
- En mallas sin reparaciones de hasta 50.000 triángulos y con diagonal de al menos 200 mm se prueba primero un ajuste más fino. Si falla la comprobación del sólido, hay sustituciones de superficies, polilíneas, superficies B-spline o una desviación de arista superior a 0,05 mm, se recupera la ruta habitual.
- Al abrir una malla compatible se preparan en segundo plano los módulos del conversor y una instancia de Open CASCADE. Para archivos de hasta 8 MiB y entre 32 y 20.000 triángulos, el navegador también reconoce las superficies en segundo plano. Los datos se mantienen en el equipo. Al pulsar el botón se comprueba byte a byte que el STL sea el mismo antes de usar ese análisis. La construcción del sólido y la escritura del STEP empiezan después de ese clic.
- Se reutiliza una instancia del motor en series de hasta 16 conversiones pequeñas satisfactorias. Se libera al cancelar, fallar o tras un minuto inactiva.

Se pueden unir dos triángulos vecinos en una superficie bilineal si sus normales y el contorno son compatibles. Se conservan las cuatro aristas exteriores. La unión puede cambiar el interior. Se comprueban el sólido reabierto, su volumen, su área y la triangulación de cada cara. Estas pruebas no garantizan la importación en otros núcleos CAD.

G8 atiende mallas de hasta 400.000 triángulos. Por encima se mantiene la vía experimental G5 hasta un millón. Una malla ambigua puede representar un polígono o un cilindro. Conviene revisar las medidas y las advertencias. El STEP reconstruido no contiene el historial de diseño original.

## Verificación

El flujo de GitHub Actions empaqueta y arranca el programa en Windows. En Linux prueba en Chrome las descargas del paquete, lee los STEP y compara cortes a intervalos de 0,08 mm. Se cuentan contornos abiertos, islas y huecos y se registra la diferencia máxima de área. Estos indicadores no garantizan la coincidencia de todas las paredes ni la importación en otro núcleo CAD.

La medición de tiempos usa el motor C17 del commit 5bd87c75, tres ejecuciones por pieza y versión, alternando el orden en un mismo equipo. Mide desde la orden de conversión hasta que se habilita la exportación. La mediana se calcula sobre las reducciones porcentuales de los tiempos medianos por pieza. Las mallas son sintéticas y los resultados dependen del equipo y del orden de carga.

Para generar el paquete de desarrollo desde el código se ejecuta `python tools/build_entrega.py G8_dev`. El conversor empaquetado funciona sin instalar Python.


## Comparación local de rendimiento

El comando `node tools/worker-benchmark.mjs raizC17 entradas salida` necesita Node 24, una copia de la versión de referencia, una carpeta con STL y una carpeta de salida nueva. Guarda los STEP y los tiempos de tres repeticiones por motor en el equipo local. Utiliza una carpeta privada fuera del repositorio para los archivos reales.

La medición incluye el arranque de los hilos y el reconocimiento de la pieza sin tiempo de espera entre selección y conversión. Se precargan los módulos WebAssembly de ambas versiones. Cada hilo tiene su propio contexto de JavaScript. C17 crea uno por pieza y G8 reutiliza los que superan los controles de la aplicación. El orden inicial de las piezas rota entre rondas. Esta prueba no incluye el visor, la lectura del disco ni la descarga. Las pruebas de Chrome se ejecutan por separado.
