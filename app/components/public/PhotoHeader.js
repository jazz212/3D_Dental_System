import Image from "next/image";
import { pageColumnsClass } from "./publicStyles";

// A real photo of the clinic as the top of the page, edge to edge under the
// white header bar, with the page's title and intro in white on it. Shared by
// the home page, About & Location and Services (the project extracts a part
// from its third use); each page passes its own photo, alt text and
// objectPosition. children is the left column (title, intro, any button);
// side is an optional right column (the open status and the map).
// - An even dark layer (Gray Ink at 60%) covers the photo, a flat colour
//   rather than a gradient (DESIGN.md bans gradients), so the white words
//   stay readable on every part of the photo.
// - The container is written out, like the mint bands', instead of using
//   pageContainerClass: that box has more space above than below (it suits
//   a white page's top), while the photo header wants even space, 48px and
//   64px from lg, as in the approved mockup.
// - pageColumnsClass is shared with the white grid below, so the right
//   column on the photo lines up with the one under it.
// - preload: the photo is the first thing on the page, so the browser
//   starts loading it before it reaches the <img>. sizes="100vw" tells it
//   the photo is as wide as the screen, so a phone downloads a small copy.
// - objectPosition is a style, not a class: Tailwind only generates classes
//   it finds written out in full, and each page picks its own value.
export default function PhotoHeader({ imageSrc, imageAlt, objectPosition, side, children }) {
  return (
    <div className="relative">
      <Image
        src={imageSrc}
        alt={imageAlt}
        fill
        sizes="100vw"
        preload
        className="object-cover"
        style={{ objectPosition }}
      />
      <div aria-hidden="true" className="absolute inset-0 bg-[#111827]/60" />
      <div className={`relative mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16 ${pageColumnsClass} gap-y-8 lg:items-center`}>
        <div className="min-w-0">{children}</div>
        {side && <div className="min-w-0">{side}</div>}
      </div>
    </div>
  );
}
