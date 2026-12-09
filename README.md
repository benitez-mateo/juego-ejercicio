# Portales · Entrená peleando

Juego de navegador para entrenar en casa sin hacer ruido. Apoyás el celu a unos 2 metros, hacés sombra de boxeo y la cámara detecta cada golpe para pegarle a un jefe. Cuando el jefe ataca, esquivás con una sentadilla o subís la guardia.

## Qué tiene
- **Pelea contra jefes** con la cámara (MediaPipe Pose, corre en el teléfono, no se sube ningún video).
- **3 portales por día**, con jefes que se ajustan a tu rendimiento.
- **Stats reales**: fuerza, resistencia y velocidad suben con lo que hacés.
- **Misión diaria**, **racha** (podés descansar un día) y **liga semanal** contra cazadores rivales.
- **Misión de fuerza** con ejercicios silenciosos (colchoneta y silla).
- **Base** que se automatiza y produce recursos mientras no jugás.
- **Música de phonk oscuro y épico** compuesta por código (Último aliento, Ruina y Espectro), sin archivos ni derechos de autor. Se graba una vez en el celu y en la pelea solo se reproduce: explota al empezar la ronda, suma la melodía en la ráfaga y la ronda final, y suena slowed en los descansos.
- **🥊 Ring de sombras**: un combate de boxeo por día contra una escalera de rivales inventados, hasta el campeón. Tus golpes pegan poco contra su guardia: esperá a que se abra o esquivá y contraatacá. Para esquivar movés la cabeza al costado (jab), te agachás (gancho) o te cubrís (uppercut). Si no hay nocaut, deciden los jueces.
- **Oleadas**: cada uno o dos días atacan tu base. La defendés peleando (no gasta energía) o con la misión de fuerza; si no, te saquean. Torretas y muralla te preparan.

## Progresión
- Tu **nivel y rango** (E, D, C, B, A, S, SS, SSS, Nacional, Monarca I, II, …) salen del promedio de Fuerza, Resistencia y Velocidad, que suben para siempre.
- Los monstruos tienen nivel: la fuerza define tu daño, la resistencia cuánto te pegan y la velocidad los críticos.
- **Equipo** (arma, brazaletes, armadura, amuleto; armas: dagas, espada, hacha y lanza, cada una con su estilo) con rarezas y mejoras en la forja, y **habilidades** que se activan con gestos.
- **Torre del Abismo**: pisos infinitos con guardianes cada 10 y una pequeña historia.
- **Gráfico de progreso** en la pestaña Cazador.
- **Fotos del físico** (Cazador → Físico): temporizador, guía transparente con la foto anterior para pararte igual, peso opcional y comparador antes/ahora deslizando el dedo. Las fotos se guardan solo en el navegador del teléfono (IndexedDB) y nunca se suben a ningún lado.
- La **cámara cuenta** flexiones, sentadillas, fondos, puentes y planchas en la misión de fuerza.

## Cómo probarlo en la computadora
Cualquier servidor estático sirve, por ejemplo:

```
python3 -m http.server 8000
```

y abrí `http://localhost:8000`. En el modo de prueba: J/K para golpear, S para agacharte, G para la guardia y A/D para esquivar al costado (en el ring).

La cámara solo funciona en `https` o en `localhost`.

## Créditos
- Detección de pose: [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 1.3.0 (Apache 2.0), incluida en `vendor/` junto con el modelo `pose_landmarker_lite`.
