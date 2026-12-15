# Visor STL a STEP · G5 Beta 2

Versión de compatibilidad para conservar las superficies que reconocía C17 y evitar repeticiones de la conversión. El código de C17 se mantiene aislado en `static/c17/`. La Beta 1 se conserva en el historial y en [su informe](HISTORICO_BETA_1.md).

[Descargar Conversor_GPT_G5_Beta_2.zip](https://github.com/cronos880-lang/Pruebas-GPT6.3/raw/refs/heads/main/entrega/Conversor_GPT_G5_Beta_2.zip) · [Pruebas en Windows y Chrome](https://github.com/cronos880-lang/Pruebas-GPT6.3/actions/runs/49642230046)

## Inicio

1. Extrae el ZIP de la Beta 2 en una carpeta nueva. En Windows abre `Iniciar_Conversor.bat`. En Linux y macOS ejecuta `sh iniciar_conversor.sh` con Python 3.
2. Abre o arrastra el STL en milímetros. El navegador prepara Open CASCADE al cargar la pieza y reutiliza el módulo compilado durante la sesión.
3. Pulsa **Convertir** y revisa el resumen. **Exportar STEP** guarda el resultado. Comprueba los encajes importantes en tu CAD.

El procesamiento es local. No se envían modelos a terceros. La aplicación necesita un navegador moderno con WebGL, WebAssembly y descompresión gzip.

## Selección del motor

| Entrada | Motor |
|---|---|
| Entre 1 y 400.000 triángulos | C17, con la validación original de Open CASCADE |
| De 400.001 a 1.000.000 de triángulos | G5 experimental |
| Dirección terminada en `/?motor=g5` | G5 experimental para comparar en una segunda pestaña |

El resumen indica el motor utilizado. Se aplica el límite de 100 MB del conversor. No se lanzan ambos motores para un mismo archivo. La selección de C17 conserva también sus limitaciones con formas ambiguas, superficies libres y piezas complejas. Ninguno recupera el historial paramétrico nativo de Onshape.

## Corrección de la regresión

La Beta 1 podía preferir las facetas de la malla a una superficie CAD con curvatura. Esto ocurría al usar la distancia al polígono como criterio principal. Un cilindro que pasa por los vértices se aparta necesariamente del punto medio de cada cuerda. Reproducir literalmente el polígono reduce la medida, pero puede eliminar el cilindro y multiplicar el número de caras.

La ruta C17 entrega directamente su STEP. En la ruta G5 una desviación elevada informa al usuario sin desencadenar por sí misma una nueva reconstrucción facetada. Se mantiene la posibilidad de rescate si ningún candidato pasa las comprobaciones. La medición de G5 es un muestreo y no certifica tolerancias de fabricación.

## Reproducción de pruebas

```sh
node tools/unpack.mjs
node tests/compatibility.mjs
node tests/core_test.mjs
node tests/g5.mjs
python tools/build_entrega.py G5_Beta_2
```

Las pruebas de [GitHub Actions](https://github.com/cronos880-lang/Pruebas-GPT6.3/actions) usan modelos sintéticos. Verifican el lanzador de Windows y las dos rutas de exportación en Chrome. Para repetir las pruebas de placas de la ruta experimental se puede ejecutar `python tests/plates.py` con CadQuery y luego `node tests/check_plates.mjs`.

[Procedencia y referencia de C17](ORIGEN.md)

SHA-256 del ZIP de la Beta 2

`2539153c81603bc78cc93ae2d15ebebcc4d715691e6a77f51f4e41cbab3253f1`
