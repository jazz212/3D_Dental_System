# Remodeled teeth

The 3D chart's teeth and cavity marks come from our own Blender file,
`full_mouth_chart_matched.blend`, which we remodeled from the BodyParts3D
teeth. The file is not in the project because it is 20 MB. It holds:

- 28 objects named `Tooth 11` … `Tooth 47`;
- under each tooth, one mark per preset (for example `16 class2_mesial`),
  with a custom property `preset` holding the preset name the app uses
  (`lib/cavityClasses.js`). Each mark sits 0.035 mm above the tooth.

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
   blender -b full_mouth_chart_matched.blend --python scripts/remodeled-teeth/export-teeth.py -- <export folder>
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

Don't run `scripts/tooth-presets` on these teeth: it rebuilds the Class 1
and 2 marks automatically and would overwrite the marks from the Blender file.
