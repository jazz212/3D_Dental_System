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

3. Update the backup face lists in `presets.json` (add tooth numbers after
   the folder, e.g. `11 12 21`, to update only those teeth):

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

## When the incisors were replaced (December 2026)

The 8 adult incisors (11, 12, 21, 22, 31, 32, 41, 42) came from a
teammate's file, `dental_full_model_compressed.glb`, not from a `.blend`.
That file is Draco-compressed and Y-up, so a one-off Node script (not in the
project) decoded it, turned it to Z-up and wrote the same outputs as steps 1
and 2.

- Only the 8 incisor STLs and GLBs were copied into the project, and step 3
  was run with just those numbers
  (`... update-presets.mjs <export folder> 11 12 21 22 31 32 41 42`).
- The other teeth were not copied. Their triangles are in a different order
  from the project's, which would break their backup face lists (those point
  at triangles by position). The canines and the baby front teeth in that
  file were also slightly reshaped (up to about 0.5 mm); the canines are
  being redesigned separately.
- The lower incisors (31, 32, 41, 42) have no `class1_lingual_pit` mark: the
  app only allows Class 1 on upper front teeth (`lib/cavityClasses.js`).
- These incisors are a stand-in until the teammate's W-shaped version is
  ready.

## When the canines were replaced (December 2026)

The 4 adult canines (13, 23, 33, 43) came from the teammate's `.blend`
(`dental_full_model.blend`) and were exported with `export-teeth.py`.

- Only the 8 canine files (4 STLs and 4 GLBs) were copied into the project,
  and step 3 was run with just those numbers
  (`... update-presets.mjs <export folder> 13 23 33 43`).
- The teammate had drawn Class 1 marks on the lower canines (33, 43). They
  were deleted before the export, because the app only allows Class 1 on
  upper front teeth (`lib/cavityClasses.js`).
- The upper canines' `class1_lingual_pit` is now W-shaped.
- The teammate didn't refit the Class 3, 4 and 5 marks to the reshaped
  crowns. They sit 0.005-0.156 mm above the tooth instead of 0.035 mm.
