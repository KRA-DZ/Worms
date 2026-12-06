# Project Guidelines (2D Worms-style Artillery Game)

## Tech & Architecture

- Stack includes TypeScript, Phaser 3 with HTML5 Canvas, and Vite. The core game modules live in `src/game/`: `battle.ts`, `field.ts`, `landscape-arenas.ts`, `tactical-arena.ts`, `ballistics.ts`, and `sound.ts`.
- Keep all solid terrain destructible. Use `terrain.ts` as the shared terrain mask for collision and destruction, and render it to Canvas through `paint-terrain.ts`. Visible solid terrain must match the collision mask.
- Preserve the existing PNG character skins (`B1`, `D2`, `D3`, `E2`, `E3`, `F1`, `F3`) and weapon sprites in `public/assets/`.
- When game code or assets change, run `npm run build:live` to refresh `playtest/index.html` for VS Code Go Live.

## Image Generation & Assets Rules

- Never generate new PNG images with `$imagegen` unless the user explicitly requests it.
- Reuse existing sprites in `public/assets/` wherever they fit. Never substitute primitive shapes for an available sprite.
- Build new visual effects with Canvas particles, trails, gradients, or shaders as appropriate.

## Communication & Token Efficiency (Strict)

- Keep changes modular. Start with the files named in the request and read only directly related dependencies or tests when needed.
- Keep chat replies brief and avoid pasting full code blocks.
- Reply in Russian with a concise bulleted list of at most six short lines summarizing the files changed and the result.
