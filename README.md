# Mini Showdown · Gen 1-3

Simulador de combates Pokémon por turnos, inspirado en Pokémon Showdown, hecho con vibe coding en un solo prompt para la optativa de IA.

## Cómo se usa

1. Abre `index.html` en el navegador (doble clic).
2. La primera vez descarga los datos de [PokéAPI](https://pokeapi.co) (hace falta internet). Después quedan guardados en el navegador.
3. Monta tu equipo de hasta 6 Pokémon desde la Pokédex o pulsa **Equipo aleatorio**. Puedes cambiar los 4 movimientos de cada uno.
4. Pulsa **¡Combatir!** y enfréntate a un rival controlado por la IA.

## Qué incluye

- Los 386 Pokémon de Kanto, Johto y Hoenn con sus stats base y tipos reales.
- Los 354 movimientos de las tres primeras generaciones, con nombre en español, potencia, precisión, PP, prioridad y efectos.
- Tabla de tipos completa: súper eficaz, poco eficaz e inmunidades.
- Fórmula de daño real: nivel 50, STAB, golpes críticos, variación aleatoria y quemadura.
- Estados: quemado, paralizado, envenenado, gravemente envenenado, dormido, congelado, confusión, drenadoras y retroceso.
- Subidas y bajadas de características, movimientos multigolpe, drenaje, retroceso, curación, ataques de carga y de recarga, golpes fulminantes y daño fijo.
- Rival con IA que calcula el daño esperado de cada movimiento, prioriza los KO, usa estados cuando le conviene y cambia de Pokémon si tiene un mal enfrentamiento.

## Simplificaciones

No hay habilidades, objetos ni naturalezas, y se usa la tabla de tipos moderna (con el tipo Hada). Algunos movimientos muy específicos (Protección, Sustituto, Clima…) no tienen efecto.

## Estructura

```
index.html
css/styles.css
js/data.js     tabla de tipos y constantes
js/api.js      descarga y caché de PokéAPI
js/team.js     elección automática de movimientos y equipos aleatorios
js/battle.js   motor de combate
js/ai.js       inteligencia del rival
js/app.js      interfaz
```
