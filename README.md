# Visor STL a STEP · G7 desarrollo

G7 mantiene la interfaz del visor y el motor de cálculo de [G6](https://github.com/cronos880-lang/Pruebas-GPT6.3/tree/desarrollo-g6). La rama de desarrollo se publica por separado. La referencia geométrica C17 está en la revisión `5bd87c75` de este repositorio.

[Conversor_GPT_G7_dev.zip](https://github.com/cronos880-lang/Pruebas-GPT6.3/raw/refs/heads/desarrollo-g7/entrega/Conversor_GPT_G7_dev.zip)

El SHA-256 del paquete publicado es `3d27dda2088c9f1c1fad9053c6cb133948981c7071800eda0bbe6d06f3e0fada`.

## Qué cambia

- Reconstrucción de bandas cilíndricas entre dos planos anulares. Se comprueban la continuidad, el radio, el paso angular y los cilindros coaxiales vecinos. El detector requiere al menos 16 paneles y alguna subdivisión adicional. Un polígono regular aislado queda fuera.
- En piezas con estas bandas, las dos mitades de un reborde ranurado pueden compartir un ajuste circular. Se excluyen del ajuste los puntos creados al cortar las cuerdas del STL y se comprueba la distancia final.
- Cuando el error de una arista supera 0,05 mm en sólidos de hasta 50.000 triángulos, G7 puede probar una segmentación más fina. Se reserva para sólidos sin facetas de rescate o con una mayoría de planos y una superficie libre degradada. Para elegir el nuevo resultado se exige reducir caras, aumentar cilindros y mejorar los residuos sobre las superficies asignadas. Esta segunda pasada puede aumentar el tiempo.
- Se conserva la validación con Open CASCADE. Si falla la reconstrucción de una banda, se repite sin esa operación. Las piezas ya válidas conservan el primer resultado si el refinamiento no supera los controles.

El STL no distingue una circunferencia de un polígono intencionado. La comparación con los vértices mide la fidelidad al muestreo. No certifica las cotas del diseño original. Al reemplazar cuerdas por arcos pueden cambiar el área y el volumen. Revisa las zonas de ajuste mecánico.

Para generar el paquete local ejecuta `python tools/build_entrega.py G7_dev`.

## Inicio

1. Extrae el ZIP de desarrollo en una carpeta nueva. En Windows abre `Iniciar_Conversor.bat`. En Linux y macOS ejecuta `sh iniciar_conversor.sh` con Python 3.
2. Abre o arrastra el STL en milímetros. El navegador prepara Open CASCADE al cargar la pieza y reutiliza el módulo compilado durante la sesión.
3. Pulsa **Convertir** y revisa el resumen. **Exportar STEP** guarda el resultado. Comprueba los encajes importantes en tu CAD.

El procesamiento es local. No se envían modelos a terceros. La aplicación necesita un navegador moderno con WebGL, WebAssembly y descompresión gzip.

## Selección del motor

| Entrada | Motor |
|---|---|
| Entre 1 y 400.000 triángulos | G7, derivado de C17 |
| De 400.001 a 1.000.000 de triángulos | G5 experimental |
| Dirección terminada en `/?motor=g5` | G5 experimental para comparar en una segunda pestaña |

El resumen indica el motor utilizado. Se aplica el límite de 100 MB del conversor. No se lanzan ambos motores para un mismo archivo. G7 conserva también sus limitaciones con formas ambiguas, superficies libres y piezas complejas. Ninguno recupera el historial paramétrico nativo de Onshape.

## Corrección de la regresión

La Beta 1 podía preferir las facetas de la malla a una superficie CAD con curvatura. Esto ocurría al usar la distancia al polígono como criterio principal. Un cilindro que pasa por los vértices se aparta necesariamente del punto medio de cada cuerda. Reproducir literalmente el polígono reduce la medida, pero puede eliminar el cilindro y multiplicar el número de caras.

La ruta G7 conserva la salida de su propia validación. En la ruta G5 una desviación elevada informa al usuario sin desencadenar por sí misma una nueva reconstrucción facetada. Se mantiene la posibilidad de rescate si ningún candidato pasa las comprobaciones. La medición de G5 es un muestreo y no certifica tolerancias de fabricación.

## Reproducción de pruebas

```sh
node tools/unpack.mjs
node tests/compatibility.mjs
node tests/spline.mjs
node tests/rings.mjs
node tests/core_test.mjs
node tests/g5.mjs
python tools/build_entrega.py G7_dev
```

Las pruebas de [GitHub Actions](https://github.com/cronos880-lang/Pruebas-GPT6.3/actions) usan modelos sintéticos. Verifican el lanzador de Windows y las dos rutas de exportación en Chrome. Para repetir las pruebas de placas de la ruta experimental se puede ejecutar `python tests/plates.py` con CadQuery y luego `node tests/check_plates.mjs`.

[Procedencia y referencia de C17](ORIGEN.md)

Para comparar con la referencia, extrae la carpeta del motor desde la revisión indicada y pasa la ruta local junto a los STL. Una diferencia de hash requiere revisar la geometría y hace que el comando devuelva un estado distinto de cero. El script alterna el orden de las conversiones, arranca procesos independientes y compara los SHA-256 tras eliminar exclusivamente la marca temporal de FILE_NAME. Los tiempos se expresan en milisegundos. La prueba no incluye la carga de la página, la compilación del módulo ni la descarga.

```sh
refdir=$(mktemp -d)
git archive 5bd87c75e4f1f2faf8f418cd54d675e61215753f static/c17 | tar -x -C "$refdir"
node tools/compare.mjs "$refdir/static/c17" muestra.stl
```
