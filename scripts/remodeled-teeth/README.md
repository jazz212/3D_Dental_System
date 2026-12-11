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

   If the baby teeth were re-exported, then also run
   `node scripts/remodeled-teeth/transfer-adult-class1.mjs`, because the
   export brings back their old Class 1 marks (see the section below about
   the baby Class 1 marks).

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

## When the baby Class 1 marks were taken from the adult teeth (December 2026)

The teammate's Class 1 marks on the baby teeth didn't match the adult
drawing, and the baby upper canines (53, 63) only had a tiny dot. So 10
baby teeth now use the Class 1 mark of the adult tooth they were made from:

- `class1`: 54 from 17, 55 from 16, 64 from 27, 65 from 26, 74 from 37,
  75 from 36, 84 from 47, 85 from 46. The baby first molars (54, 64, 74,
  84) were made from the adult second molars, and the baby second molars
  from the adult first molars.
- `class1_lingual_pit`: 53 from 13 and 63 from 23 (the W-shaped pit).

Run from the project folder:

```
node scripts/remodeled-teeth/transfer-adult-class1.mjs
```

How it works: each of these baby teeth was made from a copy of the adult
tooth's mesh, so it has the same triangles in the same order, only shrunk,
tilted and reshaped. Each corner of the adult mark is written as a spot on
its nearest adult triangle plus a height above it, then put at the same spot
and height on the baby triangle with the same number. The script stops
unless the triangle order really is the same (one overall fit of the adult
corners onto the baby corners must be off by less than 1 mm; it is
0.18-0.33 mm). It then works out the new face lists for `presets.json` with
the same rule as `export-teeth.py`, after checking that this rule gives
exactly the lists already in `presets.json` for the baby tooth's other marks.

What stayed the same:

- The STLs, the baby teeth's other marks, all adult files and every other
  tooth.
- The baby incisors (51, 52, 61, 62) keep the teammate's Class 1 until the
  teammate's W-shaped adult incisors are ready. The project's current adult
  incisors came from a different file with another triangle order (the fit
  is off by about 5 mm), so the script would refuse them.
- The lower front baby teeth (71-73, 81-83) have no Class 1 mark: the app
  only allows Class 1 on upper front teeth.

Heights: the new marks sit as high above the baby tooth as the adult marks
above the adult tooth: median 0.035 mm on the molars and 0.050 mm on the
canines. Every corner stays within 0.022 mm of its adult height except 2 of
the 3274 corners of 75's mark, which end 0.43-0.46 mm below the tooth
surface: they sit beside a very thin adult triangle whose baby copy is
tilted differently, and following that triangle moves them too far.
