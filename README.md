# Visor STL a STEP · G5 Beta 1

Aplicación web local para reconstruir sólidos STEP desde mallas STL en milímetros. Mantiene el visor R21 y trabaja en el navegador. El archivo se procesa en el ordenador del usuario.

[Descargar la versión de prueba para Windows, Linux y macOS](https://github.com/cronos880-lang/Pruebas-GPT6.3/raw/refs/heads/main/entrega/Conversor_GPT_G5_Beta_1.zip) · [Resultados de 43 conversiones](Resultados_G5.csv) · [Procedencia de C17](ORIGEN.md)

## Uso en Windows

1. Extrae el ZIP completo en una carpeta nueva.
2. Ejecuta `Iniciar_Conversor.bat`. El servidor escucha en localhost. Deja abierta la consola.
3. Abre o arrastra el STL, pulsa **Convertir** y revisa los avisos de la barra inferior.
4. Pulsa **Exportar STEP**. En tu CAD revisa los taladros, los apoyos y las cotas críticas.
5. Para terminar, cierra la pestaña y la consola.

En Linux y macOS se puede ejecutar `sh iniciar_conversor.sh` con Python 3. Usa un navegador moderno con WebGL, WebAssembly y descompresión gzip. En la aplicación local no se necesitan Node ni CadQuery.

## Qué incorpora esta beta

| Fase | Implementación | Alcance |
|---|---|---|
| G1 | Relectura del STEP final, número de sólidos, área, volumen y distancia en ambos sentidos mediante un árbol de cajas | Muestreo de caras recortadas trianguladas, con vértices, aristas e interiores. Puede omitir un defecto entre muestras. |
| G2 | Análisis de bandas de pared, protección de esquinas, ajuste de círculos, reconocimiento de taladros ciegos y pasantes, cajeados, avellanados, ranuras y chaflanes | Una malla ambigua puede corresponder tanto a un polígono como a un cilindro. Hay que comprobar el resultado. |
| G3 | Detección de ejes locales, patrones lineales, rectangulares y circulares, simetría central, ajuste de radios, redondeos tangentes y control de ondulación de B-splines | Se intenta sustituir únicamente la región defectuosa. Si es necesario se conserva una alternativa facetada. |
| G4 | Índices compactos para vértices y triángulos, adyacencias, vía rápida para piezas planas, reutilización del núcleo y mediciones en paralelo cuando hay recursos | Hasta 1.000.000 de triángulos y 100 MB por conversión. La capacidad práctica depende de la complejidad y la RAM. |
| G5 | Reconstrucción de perfiles extruidos y de revolución, cortes y acabados con operaciones de Open CASCADE | Experimental. Solo se conserva la secuencia ejecutada en los candidatos reconstruidos que superan los controles. |

La inferencia de operaciones se intenta en cuerpos individuales de hasta 160.000 triángulos. Las demás piezas siguen por el reconocimiento general de superficies. Una secuencia inferida se incluye como comentario G5_RECIPE_V1 del STEP y se puede consultar con `node tools/operations.mjs pieza.step`. Onshape importa la geometría resultante. El comentario no crea un árbol paramétrico nativo. Otros editores pueden eliminarlo al guardar.

## Resultados del 15 de diciembre de 2026

Se reabrieron las 43 salidas con Open CASCADE nativo mediante OCP. Las 43 se leyeron como geometría válida. Nueve llevan avisos de desviación, cierre o posible solapamiento. Las pruebas nativas y WebAssembly usan la misma familia de núcleo CAD. Falta la comprobación en Onshape y con piezas reales del usuario.

| Pieza | C17 | G5 Beta 1 |
|---|---|---|
| Alojamiento octogonal de 7 mm entre caras | Cilindro de diámetro 7,577 mm con la triangulación más simple | Octógono de 7 mm en las dos triangulaciones |
| Tubo Ø40 × Ø20 × 30, 16 segmentos | 34 caras planas | 2 cilindros y 2 planos con aviso |
| Mismo tubo, 18 segmentos | 8 B-splines | 2 cilindros y 2 planos con aviso |
| Placa con redondeos, 24.728 triángulos | 39 caras | 36 caras como el CAD de origen |
| Misma placa, 3.560 triángulos | 108 caras | 36 caras como el CAD de origen |
| Dos cubos separados, uno invertido | Rechazo | 2 sólidos, 12 planos |
| Placa con ranura en dos resoluciones | 27 caras | 27 caras |

Las placas redondeadas vuelven a tener 10 planos, 17 cilindros y 9 caras toroidales. Su volumen reabierto es de 11.923,769 mm³ en ambas resoluciones. Las distancias máximas muestreadas respecto a los STL son 0,00422 y 0,03762 mm. En las zonas donde C17 se abombaba se comprobaron también dos puntos de la geometría nominal. Ambos quedaron sobre el STEP de G5 dentro de 0,000001 mm.

El volumen de una malla poligonal difiere del cilindro matemático. Para dos anillos coaxiales compatibles el motor permite una compensación de cuerda acotada. En el tubo de 16 lados reconstruido a diámetro nominal, la diferencia respecto al centro de una faceta alcanza 0,384 mm. Si las caras planas fueran intencionadas esta interpretación sería incorrecta. Las diferencias muestreadas por encima de 0,05 mm se avisan. La cifra se refiere al STL y no certifica una tolerancia de fabricación.

### Rendimiento reproducible

Caja plana de 200.000 triángulos, tres procesos Node independientes por versión en el mismo entorno Linux. Mediana del tiempo de conversión de 2,19 s en C17 y 1,18 s en G5. Pico de memoria residente mediano de 771.736 a 703.260 KiB. La reducción medida de memoria ronda el 9 %, por debajo del objetivo del 25 %. En una caja de 1.000.000 de triángulos G5 generó seis planos en 3,57 s con un pico de 989.128 KiB. Estas cifras excluyen la visualización y no predicen el coste de superficies libres o piezas con miles de caras.

## Desarrollo y comprobaciones

Para servir el proyecto basta con alojar `index.html` y `static/` en la misma ruta. El navegador descomprime el motor local incluido. Los programas de prueba en Node utilizan la copia descomprimida, que se obtiene con el primer comando.

```sh
node tools/unpack.mjs
node tests/core_test.mjs
node tests/g5.mjs
node tests/dense.mjs 100 100 200
node tests/dense.mjs
python tools/build_entrega.py G5_Beta_1
```

Para los trece ejemplos de placas se necesita CadQuery en Python.

```sh
python tests/plates.py
node tests/check_plates.mjs
python tools/check_step.py pieza.step
```

El flujo de [pruebas de GitHub](https://github.com/cronos880-lang/Pruebas-GPT6.3/actions/runs/49624295071) comprueba el lanzador de Windows y los archivos servidos, las pruebas del núcleo y las ocho exportaciones desde Chrome con el paquete reconstruido. El visor y el motor de conversión se distribuyen sin servicios de terceros.

SHA-256 del ZIP publicado en esta revisión

```
0e4d5d76d42a1ad7a853aa2ac0ee405c989442e35abe5cbcbae2cbe703aeeef5
```
