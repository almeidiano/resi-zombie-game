# Resi Game — Zombie TPS (three.js)

FPS/TPS de zumbis **singleplayer** no navegador, com **three.js**.

## Rodar

```bash
npm install
npm run dev
```

## Controles

| Tecla | Ação |
|--------|------|
| WASD | Mover |
| Mouse | Mirar / câmera |
| Clique esquerdo | Atirar |
| Shift | Correr / sprint |
| Esc | Pausar |

## Modos

- **Arcade** — horda infinita com dificuldade progressiva
- **Tradicional** — rounds: mate a cota de zumbis para avançar (mais spawns no próximo round)

## Modelo do condomínio

O GDD prevê **importar o ambiente 3D do condomínio** (sem level design procedural).

1. Exporte o modelo como **glTF/GLB**
2. Coloque em `public/models/condo.glb`
3. Ao carregar, o jogo usa o modelo automaticamente

Enquanto o arquivo não existir, um **pátio placeholder** é usado para testar gameplay.

## Personagens e animações

Atualmente: humanoides **procedurais** com esqueleto lógico e blend de idle/walk/run/sprint/attack/death.

Quando tiver os modelos (~10k tris) com rig:

- Importe via `GLTFLoader`
- Substitua `createHumanoid()` em `src/entities/HumanoidMesh.ts`
- Ligue clips no `AnimationSystem` (API já isolada)

## Qualidade e otimização

Opções no menu: **Baixo / Médio / Alto / Ultra** ajustam:

- Distância de visão (fog)
- Sombras
- Densidade de partículas (chuva/neve)
- Distância de atualização de animação
- Cap de zumbis simultâneos

Também há frustum culling simplificado e “LOD” de acessórios.

## Estrutura

```
src/
  core/       Engine, Input, Audio, Game loop
  entities/   Player, Zombie, mesh procedural
  systems/    Câmera, combate, clima, LOD, animação
  modes/      Arcade + Tradicional
  world/      Environment (GLB ou placeholder)
  ui/         Menu, HUD, minimapa, pause
```

## Stack

- Vite + TypeScript
- three.js (render, GLTF, partículas)
- Web Audio API (SFX procedurais / pássaros)

## Próximos passos sugeridos

1. Importar `condo.glb` e calibrar escala/colisão
2. Trocar humanoides por GLTF + animações mocap
3. Atlas de texturas de uniformes/rostos
4. Workers para decode de assets pesados
5. Mais armas, power-ups e wave events
