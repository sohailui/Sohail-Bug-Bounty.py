# Custom 3D Models (Optional)

## 1. Custom Rigged Human Players
Drop rigged humanoid `.glb` models in this directory with these exact filenames:
- `player_white.glb` — Player 1 (White side, seated facing `-Z`)
- `player_black.glb` — Player 2 (Black side, seated facing `+Z`)

Then enable them in `public/models/manifest.json`:
```json
{
  "player_white": true,
  "player_black": true
}
```
*(Keeping them `false` prevents unnecessary HTTP 404 console errors when using the built-in sculpted matte-obsidian / tailored-suit fallback figures.)*

The loader (`src/players.js`) automatically:
- Normalizes scale and grounds the model cleanly on the armchair seat using `THREE.Box3`
- Enables `castShadow` and `receiveShadow`
- Auto-detects standard humanoid bone names (`hips`, `spine`, `chest`, `neck`, `head`, `rightShoulder`, `rightUpperArm`, `rightForearm`, `rightHand`, `leftUpperArm`, `leftForearm`, `leftHand`) across Mixamo, Ready Player Me, Rigify, and glTF naming conventions

## 2. Custom Chess Pieces (Optional)
You can also drop `pawn.glb`, `rook.glb`, `knight.glb`, `bishop.glb`, `queen.glb`, and `king.glb` here. See the commented `GLTFLoader` hook in `src/pieces.js`.
