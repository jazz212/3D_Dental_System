# Remodeled teeth

The 3D chart's teeth and cavity marks come from our own Blender file,
`dental_chart_model.blend` (it replaced `full_mouth_chart_matched.blend`),
which we remodeled from the BodyParts3D teeth. The file is not in the
project because it is about 34 MB. It holds:

- 28 adult teeth named `Adult tooth 11` … `Adult tooth 47`;
- 20 baby teeth named `Baby tooth 51 (A)` … `Baby tooth 85 (E)` (FDI 51-55,
  61-65, 71-75, 81-85), placed beside the adult teeth (about 60 mm along X);
- under each tooth, one mark per preset (for example `16 class2_mesial`),
  with a custom property `preset` holding the preset name the app uses
  (`lib/cavityClasses.js`). Baby teeth use the same preset names as adult
  ones. Each mark sits 0.035 mm above the tooth.

Adult files are named by their FMA id (`teeth/FMA55681.stl`,
`glb/tooth_11_FMA55681.glb`). Baby teeth have no FMA id, so they are named
after their FDI number (`teeth/baby_51.stl`, `glb/tooth_51_baby_51.glb`). In
`presets.json` an adult entry names its file in `fma`, a baby entry in
`file` (with `"dentition": "baby"`).

The site can't read a `.blend` file, so these two scripts turn it into the
files the chart loads.

## Why the coordinates are kept as they are

The chart draws each tooth from its STL and hangs the marks from the GLB on
it, so both must use the same coordinates: the BodyParts3D body coordinates
in mm, Z up. The export therefore keeps Blender's axes (glTF "+Y Up" off, STL
forward Y and up Z). The viewer itself turns the teeth upright.

## Running it

1. Export with Blender (a portable copy works; nothing needs installing):

   ```
   blender -b dental_chart_model.blend --python scripts/remodeled-teeth/export-teeth.py -- <export folder>
   ```

2. Copy `<export folder>/teeth/*.stl` into `public/models/bodyparts3d/teeth/`
   and `<export folder>/glb/*.glb` into `public/models/bodyparts3d/glb/`.
   Then take the unused tooth mesh out of the GLBs (the chart draws the tooth
   from the STL and only needs the marks; this makes the files ~30% smaller):

   ```
   node scripts/remodeled-teeth/strip-tooth-meshes.mjs
   ```

3. Update the backup face lists in `presets.json`:

   ```
   node scripts/remodeled-teeth/update-presets.mjs <export folder>
   ```

4. Raise `PRESETS_VERSION` in `app/components/staff/presetOverlays.js` by
   one. Browsers keep the model files for a year, so without a new version
   number they would keep showing the old teeth.

## When the baby teeth were added (December 2026)

Only the 20 baby STLs and 20 baby GLBs were copied into the project, and only
the 20 baby entries were added to `presets.json`. The adult files and adult
`presets.json` entries were left as they were: the adult tooth shapes in
`dental_chart_model.blend` are the same as the project's (vertex positions
match), but its adult Class 1 marks (`class1`, `class1_lingual_pit`) are
drawn differently from the ones in the project's adult GLBs. Taking those
over is a separate decision; doing it means copying the adult files too and
running step 3 for every tooth.
