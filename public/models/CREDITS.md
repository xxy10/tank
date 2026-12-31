# Enemy 3D Model Credits

All models in `public/models/enemies/` are free low-poly glTF/GLB assets fetched from public repositories:

- **Quaternius** (https://quaternius.com) — CC0 1.0 Universal
  - `easy_enemies_pack`: Frog, Rat, Snake, Snake_angry, Spider, Wasp
  - `platformer_game_pack`: Bee, Crab
  - `cyberpunk_pack`: Enemy_2Legs, Enemy_2Legs_Gun, Enemy_Flying, Enemy_Flying_Gun, Enemy_Large, Enemy_Large_Gun, Tank, Turret_Cannon, Turret_Gun, Turret_GunDouble
  - `ultimate_space_pack`: Enemy_ExtraSmall, Enemy_Flying, Enemy_Large, Mech_BarbaraTheBee, Mech_FernandoTheFlamingo, Mech_FinnTheFrog, Mech_RaeTheRedPanda, Spaceship_BarbaraTheBee, Spaceship_FinnTheFrog
  - `tank_pack`: Tank, Tank2, Tank3, Tank4
  - Source mirror: https://github.com/trebeljahr/quaternius-showcase (Quaternius CC0 assets)
- **Kenney** (https://kenney.nl) and **Quaternius** CC0 models via https://github.com/mintdotgg/free-low-poly-models:
  - `low-poly-zombie-character`, `low-poly-poison-dart-frog`, `low-poly-fantasy-slime`, `mushroom-creature`, `low-poly-shadow-imp`, `low-poly-cave-bat`, `cute-octopus-monster`, `cactus-monster`, `low-poly-gray-wolf`, `low-poly-skull-phantom`, `low-poly-t-rex-dinosaur`, `low-poly-orc-warrior`, `mushroom-king`, `low-poly-blue-imp`, `cute-crab`, `cute-bee`, `low-poly-humanoid-robot`, `small-robot`, `walking-mech`, `heavy-mech`, `cyclops-monster`, `low-poly-orange-dragon`, `skull-monster`, `tree-creature`, `scorpion`, `zombie`, `battle-robot`

Files were renamed to short internal names for the game's enemy mapping; no geometry changes were made to the originals. At load time the game bakes a static pose + merged materials as a fallback, and keeps the original skeleton/clips (idle/move/attack) for runtime skeletal animation on animated models; static models get procedural movement/attack motion.

Draco decoder runtime files in `public/draco/` are from the Three.js distribution (`three/examples/jsm/libs/draco/gltf/`), Apache-2.0.
