// Shared look for the public site's buttons, headings, links and page box, so every page matches
// (see DESIGN.md: "Primary (public)" and the public outline variant).
// Mirrors staff/staffStyles.js. Callers add only layout, such as a top
// margin or full width ("w-full"), never another display or colour class:
// two classes that set the same property clash in an unpredictable order.

// The teal ring keyboard users see on every public link and button, instead
// of the browser's default blue. :focus-visible keeps it off mouse clicks.
export const focusRingClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00685F]";

// The same ring in white, for links and buttons on the darkened photo header
// (PhotoHeader.js): there the teal ring is only about 1.5:1 against the
// photo, below the 3:1 a focus ring needs to be seen.
export const focusRingOnPhotoClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

// Section headings (What we treat, Your dentists) and the smaller headings
// in the side column (Find us, Clinic hours). Headings use Instrument Sans
// (`font-heading`) at semibold (600) rather than bold: with a plain
// sans-serif, bold headings looked heavy next to the body text
// (2026-12-16). Big headings get a little tighter letter spacing.
// The section heading's type and its colour are kept apart like the side
// heading's below, so the white variant on Services' X-rays photo shares the
// same type and only swaps the colour, with no second colour class to clash.
const sectionHeadingTypeClass =
  "font-heading text-[1.75rem] leading-tight font-semibold tracking-[-0.01em] lg:text-4xl";
export const sectionHeadingClass = sectionHeadingTypeClass + " text-[#111827]";
export const sectionHeadingOnPhotoClass = sectionHeadingTypeClass + " text-white";

// The side heading's type and its colour are kept apart, so the white
// variant on the photo header (the "Open now" / "Closed now" box) shares the
// same type and only swaps the colour, with no second colour class to clash.
const sideHeadingTypeClass = "font-heading text-xl font-semibold";
export const sideHeadingClass = sideHeadingTypeClass + " text-[#111827]";
export const sideHeadingOnPhotoClass = sideHeadingTypeClass + " text-white";

// The home page's sections under the photo (2026-12-16): the small teal
// "About us" label over the about statement (Landing.js), and the big
// headings of the care section (Landing.js) and "Our dentists"
// (DentistStrip.js), one step above sectionHeadingClass. The label is plain
// teal text, not a pill: the user has found pills AI-looking before
// (2026-12-13).
export const homeSectionLabelClass = "text-[15px] font-bold text-[#00685F]";
export const homeSectionTitleClass =
  "font-heading text-[2rem] leading-[1.15] font-semibold tracking-[-0.02em] text-balance text-[#111827] sm:text-[2.25rem] lg:text-[2.75rem]";

// A teal text link with an arrow (Get directions, All services and X-rays).
// The underline is always there but transparent, so it appears on hover
// without moving the text.
export const arrowLinkClass = `inline-flex min-h-11 items-center gap-1.5 rounded-lg text-[17px] font-bold text-[#00685F] underline decoration-transparent underline-offset-4 transition-colors duration-200 hover:text-[#004D45] hover:decoration-current motion-reduce:transition-none ${focusRingClass}`;

// Shared by every button: 48px tall for older patients' fingers. Flat like
// the dashboard (DESIGN.md, 2026-12-09): on hover only the colour changes,
// with no lift or shadow. The focus ring is added separately, because a
// button on the photo header needs the white ring instead of the teal one.
const buttonShapeClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-6 py-3 text-center font-bold transition-colors duration-200 ease-smooth motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-60";

// Shared by both variants on white: the shape and a visible teal focus ring.
const buttonBaseClass = `${buttonShapeClass} ${focusRingClass}`;

// The one main action on a screen: solid teal, the same green as the
// dashboard. Plain "hover:" rather than the staff "enabled:hover:", because
// these classes also go on links (<a>, <Link>), which never match :enabled.
// "disabled:hover:" keeps a disabled button (the booking form while it sends)
// from darkening as if it could still be pressed.
const primaryButtonColourClass = "bg-[#00685F] text-white hover:bg-[#004D45] disabled:hover:bg-[#00685F]";
export const primaryButtonClass = buttonBaseClass + " " + primaryButtonColourClass;

// The same teal button on the photo header ("Request a visit" on home and
// Services): it stays teal, and only its focus ring turns white.
export const primaryButtonOnPhotoClass = `${buttonShapeClass} ${focusRingOnPhotoClass} ${primaryButtonColourClass}`;

// A second, quieter action beside the main one: white with a grey border and
// teal text, taking a mint fill on hover.
export const outlineButtonClass =
  buttonBaseClass + " border border-[#D1D5DB] bg-white text-[#00685F] hover:bg-[#F0FDFA] disabled:hover:bg-white";

// The big page title on every restyled public page and the plain intro line
// under it. The title is Instrument Sans at medium (500) with slightly
// tighter letter spacing, as big clinic headlines usually are (2026-12-16;
// it was light Oswald). Type and colour are kept apart: home, About &
// Location and Services show their title and intro in white on the photo
// header (the ...OnPhoto classes); the booking page keeps the dark ones on
// white.
const pageTitleTypeClass =
  "font-heading text-[2.5rem] leading-[1.05] font-medium tracking-[-0.02em] text-balance sm:text-5xl lg:text-[3.5rem] xl:text-[4rem]";
export const pageTitleClass = pageTitleTypeClass + " text-[#111827]";
export const pageTitleOnPhotoClass = pageTitleTypeClass + " text-white";

const pageIntroTypeClass = "mt-5 max-w-[34em] text-lg leading-relaxed text-pretty lg:text-xl";
export const pageIntroClass = pageIntroTypeClass + " text-[#374151]";
export const pageIntroOnPhotoClass = pageIntroTypeClass + " text-white";

// The box a restyled public page's white content sits in: the header's width
// and side padding, and space above and below. On home, About & Location and
// Services it holds what comes under the photo header; on the booking page
// it also holds the title. It sets no display of its own, so a page can add
// pageColumnsClass to it without a clash.
export const pageContainerClass = "mx-auto max-w-7xl px-5 pt-10 pb-16 sm:px-8 sm:pt-14 lg:pt-18 lg:pb-24";

// The two columns from lg: a wide left side and a 360px right column. Shared
// by the photo header and the white grid under it, so the right column on the
// photo (status box, map) lines up with the one below (Find us, hours).
// One column below lg. Callers add only gap-y-* and items-* (and the page
// box), never another display or column class.
export const pageColumnsClass = "grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:gap-x-16";
