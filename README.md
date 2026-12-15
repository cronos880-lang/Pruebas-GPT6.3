# Visor STL a STEP · G6 desarrollo

G6 parte de C17. El objetivo de esta etapa es acelerar los cálculos conservando la geometría STEP. La última descarga anterior se conserva en [G5 Beta 2](https://github.com/cronos880-lang/Pruebas-GPT6.3/tree/5bd87c75e4f1f2faf8f418cd54d675e61215753f).

[Paquete de desarrollo para Windows, Linux y macOS](https://github.com/cronos880-lang/Pruebas-GPT6.3/raw/refs/heads/desarrollo-g6/entrega/Conversor_GPT_G6_dev.zip) · [Pruebas de Windows y Chrome](https://github.com/cronos880-lang/Pruebas-GPT6.3/actions/runs/49647503592)

El ZIP distribuido tiene el SHA-256 `1b4276dc02198a7f1878e251114bbfdf00f8ddac5519b6d9ebdd161d110542c2`

## Cambios del motor

- El ajuste de superficies libres usa bases cúbicas explícitas y la banda de la matriz de Cholesky. El mapa armónico recorre solo los vecinos libres en cada iteración.
- El ajuste de primitivas reutiliza las matrices de trabajo entre intentos.
- Open CASCADE reutiliza la forma validada en la última ronda cuando coincide con la elegida. Si gana otra ronda, vuelve a leer el STEP. Si la reescritura falla, conserva el original validado. Sigue comprobando la exportación final.
- Los cambios se encuentran en `static/c17/`. La versión de referencia puede extraerse de la revisión anterior.

Para generar el paquete local ejecuta `python tools/build_entrega.py G6_dev`.

## Inicio

1. Extrae el ZIP de desarrollo en una carpeta nueva. En Windows abre `Iniciar_Conversor.bat`. En Linux y macOS ejecuta `sh iniciar_conversor.sh` con Python 3.
2. Abre o arrastra el STL en milímetros. El navegador prepara Open CASCADE al cargar la pieza y reutiliza el módulo compilado durante la sesión.
3. Pulsa **Convertir** y revisa el resumen. **Exportar STEP** guarda el resultado. Comprueba los encajes importantes en tu CAD.

El procesamiento es local. No se envían modelos a terceros. La aplicación necesita un navegador moderno con WebGL, WebAssembly y descompresión gzip.

## Selección del motor

| Entrada | Motor |
|---|---|
| Entre 1 y 400.000 triángulos | G6, derivado de C17 |
| De 400.001 a 1.000.000 de triángulos | G5 experimental |
| Dirección terminada en `/?motor=g5` | G5 experimental para comparar en una segunda pestaña |

El resumen indica el motor utilizado. Se aplica el límite de 100 MB del conversor. No se lanzan ambos motores para un mismo archivo. G6 conserva también sus limitaciones con formas ambiguas, superficies libres y piezas complejas. Ninguno recupera el historial paramétrico nativo de Onshape.

## Corrección de la regresión

La Beta 1 podía preferir las facetas de la malla a una superficie CAD con curvatura. Esto ocurría al usar la distancia al polígono como criterio principal. Un cilindro que pasa por los vértices se aparta necesariamente del punto medio de cada cuerda. Reproducir literalmente el polígono reduce la medida, pero puede eliminar el cilindro y multiplicar el número de caras.

La ruta G6 entrega directamente su STEP. En la ruta G5 una desviación elevada informa al usuario sin desencadenar por sí misma una nueva reconstrucción facetada. Se mantiene la posibilidad de rescate si ningún candidato pasa las comprobaciones. La medición de G5 es un muestreo y no certifica tolerancias de fabricación.

## Reproducción de pruebas

```sh
node tools/unpack.mjs
node tests/compatibility.mjs
node tests/spline.mjs
node tests/core_test.mjs
node tests/g5.mjs
python tools/build_entrega.py G6_dev
```

Las pruebas de [GitHub Actions](https://github.com/cronos880-lang/Pruebas-GPT6.3/actions) usan modelos sintéticos. Verifican el lanzador de Windows y las dos rutas de exportación en Chrome. Para repetir las pruebas de placas de la ruta experimental se puede ejecutar `python tests/plates.py` con CadQuery y luego `node tests/check_plates.mjs`.

[Procedencia y referencia de C17](ORIGEN.md)

SHA-256 del ZIP de desarrollo

`2539153c81603bc78cc93ae2d15ebebcc4d715691e6a77f51f4e41cbab3253f1`

Para comparar con la referencia, extrae la carpeta del motor desde la revisión indicada y pasa la ruta local junto a los STL. El script alterna el orden de las conversiones, arranca procesos independientes y compara los SHA-256 tras eliminar exclusivamente la marca temporal de FILE_NAME. Los tiempos se expresan en milisegundos. La prueba no incluye la carga de la página, la compilación del módulo ni la descarga.

```sh
refdir=$(mktemp -d)
git archive 5bd87c75e4f1f2faf8f418cd54d675e61215753f static/c17 | tar -x -C "$refdir"
node tools/compare.mjs "$refdir/static/c17" muestra.stl
```
