// Shared look for the public site's buttons, so every page matches
// (see DESIGN.md: "Primary (public)" and the public outline variant).
// Mirrors staff/staffStyles.js. Callers add only layout, such as a top
// margin or full width ("w-full"), never another display or colour class:
// two classes that set the same property clash in an unpredictable order.

// Shared by both variants: 48px tall for older patients' fingers, a visible
// keyboard focus ring, and the hover lift switched off under reduced motion.
const buttonBaseClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md px-6 py-3 text-center font-semibold transition-all duration-200 ease-smooth hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4A3D] motion-reduce:transition-none motion-reduce:hover:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none";

// The one main action on a screen: solid Forest Green.
export const primaryButtonClass =
  buttonBaseClass + " bg-[#1F4A3D] text-white hover:bg-[#163A2F]";

// A second, quieter action beside the main one: green outline that fills
// green on hover.
export const outlineButtonClass =
  buttonBaseClass + " border border-[#1F4A3D] text-[#1F4A3D] hover:bg-[#1F4A3D] hover:text-white";

// "Soft Earth" cards (DESIGN.md, Home Cards): no border or shadow, large
// rounded corners, and a tint that says what kind of card it is. Callers add
// one tint and their own layout.
export const softCardClass = "rounded-[1.375rem] p-6 sm:p-7";
export const sageTintClass = "bg-[#DFE8D8]"; // the live "today" status
export const sandTintClass = "bg-[#EFE3C9]"; // cards for reaching the clinic (call, address, directions)
export const lightOatTintClass = "bg-[#FBF7EE]"; // reference cards (hours, services, people)

// Page titles of the inner public pages (Services, About Us, Location):
// left-aligned in Varela Round, with one plain intro line under them.
export const pageTitleClass = "font-display text-4xl text-[#1F2A24] sm:text-5xl md:text-6xl";
export const pageIntroClass = "mt-5 max-w-2xl text-lg text-[#4A5149]";
export const cardTitleClass = "font-display text-2xl text-[#1F2A24] md:text-3xl";
