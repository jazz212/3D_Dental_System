---
name: ToothPeak Dental System
description: Calm, green, clinical-but-warm design for ToothPeak Dental Clinic's public site and staff dashboard.
colors:
  forest-green: "#1F4A3D"
  forest-green-deep: "#163A2F"
  forest-ink: "#1F2D28"
  teal-green: "#00685F"
  teal-green-deep: "#004D45"
  mint-surface: "#F0FDFA"
  sage-border: "#D8DAD2"
  sage-line: "#E4E6E0"
  sage-muted: "#8A8D82"
  stone-surface: "#EDEFEE"
  paper: "#F8F4EB"
  paper-white: "#FFFDF8"
  enamel: "#F4EFE3"
  white: "#FFFFFF"
  gray-line: "#E5E7EB"
  gray-border: "#D1D5DB"
  gray-muted: "#6B7280"
  alert-terracotta: "#B4432E"
  alert-blush: "#FCEEEA"
  error-red: "#DC2626"
  error-surface: "#FEF2F2"
typography:
  display:
    fontFamily: "Varela Round, ui-rounded, ui-sans-serif, system-ui, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 1
  headline:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 700
    lineHeight: 1.1
  title:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.55
  body:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.43
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary-staff:
    backgroundColor: "{colors.teal-green}"
    textColor: "{colors.white}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-primary-staff-hover:
    backgroundColor: "{colors.teal-green-deep}"
  button-secondary-staff:
    backgroundColor: "{colors.white}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.lg}"
    padding: "8px 16px"
  button-primary-public:
    backgroundColor: "{colors.forest-green}"
    textColor: "{colors.white}"
    rounded: "{rounded.md}"
    padding: "12px 24px"
  button-primary-public-hover:
    backgroundColor: "{colors.forest-green-deep}"
  button-outline-public:
    backgroundColor: "{colors.white}"
    textColor: "{colors.forest-green}"
    rounded: "{rounded.md}"
    padding: "12px 24px"
  input-staff:
    backgroundColor: "{colors.mint-surface}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.lg}"
    padding: "8px 12px"
  input-public:
    backgroundColor: "{colors.white}"
    textColor: "{colors.forest-ink}"
    rounded: "{rounded.lg}"
    padding: "10px 14px"
  status-pill-confirmed:
    backgroundColor: "{colors.mint-surface}"
    textColor: "{colors.teal-green-deep}"
    rounded: "{rounded.full}"
    padding: "2px 10px"
  panel-staff:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.lg}"
    padding: "20px"
  card-public:
    backgroundColor: "{colors.white}"
    rounded: "{rounded.2xl}"
    padding: "32px"
---

# Design System: ToothPeak Dental System

## Overview

**Creative North Star: "The Calm Clinic"**

ToothPeak should feel like walking into a quiet, well-kept clinic: clean white rooms, soft green accents, and nothing shouting for attention. Patients arriving on the public site are often anxious and many are older, so calm comes before everything else: generous white space, one green voice, plain steps. Staff in the dashboard get the same calm expressed as order: flat bordered panels, consistent light-green inputs, and a single accent reserved for the next action.

The system is restrained, not decorative. Colour does work (actions, current state, status), and the rest of the page is white and grey. Depth is mostly flat: thin borders separate things, and shadows appear only on public cards and on hover.

The two halves use two related greens: a deep forest green on the public site and a brighter teal green in the staff dashboard. They started as an inherited difference, but on 2026-11-24 the team decided to **keep the two halves deliberately distinct**: the patient site and the staff tool have different jobs, so they keep their own green and their own heading voice (see The Two Voices Rule under Typography). Stay inside the half you're working in and don't mix the two greens on one screen.

**Key Characteristics:**
- White surfaces, one green accent per half, grey for everything structural.
- Flat by default: 1px borders, few shadows.
- System sans-serif throughout; hierarchy comes from size and weight, not from typefaces.
- Gently rounded corners: 8px on staff controls, softer 12–16px on public cards.
- Calm motion: short 150–300 ms transitions on a shared "smooth" ease.

## Colors

A restrained palette of white and grey with one green voice per half, plus a terracotta reserved for emergencies.

### Primary
- **Forest Green** (#1F4A3D): the public site's voice. Page titles, headings, active nav underline, primary "Book Appointment" buttons, the home tiles' icons, links and status dot, and today's day in the week chips. Forest Green Deep (#163A2F) also fills the home page's Book tile. Selected text on public pages is Forest Green with white text instead of the browser's blue. Darkens to **Forest Green Deep** (#163A2F) on hover.
- **Teal Green** (#00685F): the staff dashboard's voice. Primary buttons, inline action icons, links and "Show … / Hide …" toggles, focus borders, the "today" and count highlights, and the active sidebar item. Darkens to **Teal Green Deep** (#004D45) on hover.

### Neutral
- **Paper** (#F8F4EB): the cream of the logo, with a faint generated grain (fine fibres plus soft mottling), as the `paper` class in `app/globals.css`. The public header, the band behind the home cards, and the public footer. White cards sit on it.
- **White** (#FFFFFF): every page and panel background.
- **Mint Surface** (#F0FDFA): the staff input fill, sidebar hover and active background, soft highlight boxes, and the pinned Upcoming block on a patient record.
- **Forest Ink** (#1F2D28): public body and nav text; near-black with a green cast.
- **Sage Border / Sage Line / Sage Muted** (#D8DAD2 / #E4E6E0 / #8A8D82): public form borders, dividers, and quiet helper text and icons in the booking form.
- **Stone Surface** (#EDEFEE): the hover fill of the phone header's icon buttons.
- **Gray Line / Gray Border / Gray Muted** (#E5E7EB / #D1D5DB / #6B7280): staff panel borders and table lines, input and secondary-button borders, and subtitles and helper text.

### Status
- **Alert Terracotta on Alert Blush** (#B4432E on #FCEEEA): the dental-emergency banner only.
- **Error Red on Error Surface** (#DC2626 on #FEF2F2): form and load errors ("Couldn't load…", validation messages).

### Named Rules
**The One Green Rule.** Each screen uses exactly one green: forest on public pages, teal in the dashboard. Never both on one screen.

**The Green Means Go Rule.** The green accent marks what you can act on or where you are (primary button, active nav, focus, key counts). Structure, dividers and secondary text stay grey.

**The Emergency Is Rare Rule.** Terracotta appears only for dental emergencies. It is never a decorative warm accent.

## Typography

**Public site** (decided 2026-11-24, direction "Soft Earth"): **Varela Round** for headings (`font-display`) and **Nunito Sans** for text (`font-body`), loaded with `next/font` in `app/(public)/layout.js` so the files are served by the site itself. Soft rounded letters make the clinic feel gentle rather than clinical. Varela Round has a single weight (400), so public headings are never bold; the layout turns off the browser's fake bold (`font-synthesis-weight: none`). Earlier tries (Bricolage Grotesque, Atkinson Hyperlegible Next, Public Sans) were dropped.

**Staff dashboard:** the system sans-serif (`ui-sans-serif, system-ui, sans-serif`) for everything. No web font is loaded there, so the tool feels native and stays quick.

### Hierarchy
- **Display** (800, 3rem → 3.75rem on desktop, tight leading): public hero and page titles only ("Our Services").
- **Headline** (700, 1.875rem → 2.25rem from `sm`): staff page titles ("Overview", "Patient Record", "Clinic Settings").
- **Title** (700, 1.125rem): section and panel headings ("All Appointments", "Operating Hours", service card names).
- **Body** (400, 1rem): paragraphs and table cells. Keep public prose to 65–75 characters per line (the site uses `max-w-2xl`).
- **Label** (500, 0.875rem): form labels, buttons in dense areas, helper and status text.

### Named Rules
**The Weight Not Font Rule.** Within each half, hierarchy comes from size and weight steps. The public site has two faces (Varela Round for headings, Nunito Sans for text) and the dashboard one (the system font); never add another for emphasis. Public headings get their hierarchy from size alone, since Varela Round has one weight.

**The Two Voices Rule.** The two halves speak differently on purpose (decided 2026-11-24). Public headings are large, rounded Varela Round, to reassure and invite patients. Staff page and panel titles are bold (700) in near-black, smaller, to stay quiet during daily work. Don't restyle one half to match the other; change this only as a deliberate decision.

**The Readable Floor Rule.** Body text never goes below 0.875rem (14px), because many patients are older. 0.75rem is only for tiny meta text like file sizes.

## Layout

- **Public site:** content in a `max-w-7xl` (1280px) container with 20px side padding on phones and 32px from `sm`; the header and footer use the same container, so their edges line up with the page. Prose is capped near `max-w-2xl`. Sections breathe with 64–80px vertical padding.
- **Public home:** a bento grid of tinted cards on a Paper band, 12 columns from `lg` with 16px gaps (12px on phones), one column below `lg` in the same order: Book (8 columns, two rows tall), Today and Call (4 columns each, stacked beside it), Find us (5) and This week (7), then What we do (all 12).
- **Other public pages** (Services, About Us, Location, booking, support, legal): unchanged. Heroes are centered, and card grids step from 1 column to 2 at `sm` to 3 at `lg`, with 24px gaps.
- **Staff dashboard:** a floating white sidebar (rounded, 16px corners, 8px from the screen edge; collapsible on desktop and a slide-in drawer on phones) next to a full-width white content area with 16px padding. Each page opens with a title and subtitle on the left and primary actions on the right, stacking on phones. Content uses 16px gaps. Two-column layouts (for example 2/3 plus 1/3) only appear from `lg`. A record page (such as a patient) opens with a mint initials circle, the name in Headline, and one facts line of short items joined by "·", where each item never wraps internally; its one primary action sits on the right from `lg` and stacks below on smaller screens.
- **Rows inside panels:** a row that switches from stacked to side by side does so on the panel's own width (a container query), not the screen's. With the sidebar open, a tablet screen is wide but the panel is not.
- **Breakpoints:** Tailwind defaults `sm` 640px, `md` 768px, `lg` 1024px. Tables scroll horizontally inside their bordered box on small screens instead of squeezing.
- **Rhythm:** a 4px base. The common steps are 8, 16, 20 and 24px, with 32px for public cards.

## Elevation & Depth

Mostly flat. Staff panels, tables and inputs sit on white with a 1px grey border and no shadow. Public cards may carry a very soft `shadow-sm`, and lift slightly on hover (a larger shadow plus a 2px rise on primary buttons). Pop-ups and dropdowns are the only things that float, with a large soft shadow.

### Shadow Vocabulary
- **Resting card** (`box-shadow: 0 1px 2px rgba(0,0,0,0.05)`): public form and info cards.
- **Hover lift** (`box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)`): public primary buttons and service cards on hover.
- **Floating** (`box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)`): pop-ups and hover cards.

### Named Rules
**The Flat Staff Rule.** Dashboard surfaces never use resting shadows. Borders do the separating.

## Shapes

Gently rounded, never sharp and never pill-shaped for containers. Staff controls, inputs, buttons and panels use 8px corners. Public buttons are slightly tighter at 6px, and public cards softer at 12–16px. Fully round shapes are only for status badges, avatar circles and pill toggles (like the dashboard's status filter). Borders are always 1px. The only exception is the dashed border on file drop zones.

## Components

### Buttons
Quiet and confident: solid green for the one main action, white with a grey border for everything else.
- **Shape:** 8px corners on staff, 6px on public.
- **Primary (staff):** Teal Green fill with white text, 8×16px padding. On hover it darkens to Teal Green Deep; when pressed it shrinks to 97% scale over 150 ms.
- **Primary (public):** Forest Green fill with white semibold text, 12×24px padding. On hover it darkens to Forest Green Deep and lifts 2px with the hover shadow.
- **Danger:** red-600 fill with white text, the same size as the primary button. Used only to confirm a delete.
- **Shared styles:** staff buttons and fields come from `app/components/staff/staffStyles.js`, so pages and pop-ups use one definition.
- **Secondary:** a white fill with a 1px grey border. Staff secondary buttons turn pale grey on hover. The public outline variant uses a Forest Green border and text, and fills green on hover.
- **Focus:** a 2px Teal Green outline, offset 2px.
- **Disabled:** 50% opacity and a not-allowed cursor. Never hidden.

### Inputs / Fields
- **Staff:** Mint Surface fill, 1px Gray Border, 8px corners, 8×12px padding. On focus the border turns Teal Green, with no glow. Leading icons sit inside the field at 12px from the left, 16px and grey.
- **Public:** white fill, 1px Sage Border, 8px corners, 10×14px padding, Forest Ink text. On focus it gets a green border plus a 1px ring. Errors turn the border red.
- **Labels:** always visible above the field (0.875rem, 500). Never placeholder-only.

### Cards / Containers
- **Staff panel:** white, 1px Gray Line border, 8px corners, 20px padding, no shadow. Section title in Title style with no icon beside it, and an optional one-line grey subtitle (0.875rem) under it.
- **Public card:** white, 1px border, 12–16px corners, 24–32px padding, with an optional resting shadow. Service cards gain a faint green border and a medium shadow on hover.

### Home Cards (public)
The home page's signature (direction "Soft Earth", chosen 2026-11-24, tuned the same day to look less generated): soft cards laid on the paper, each answering one thing a patient comes for and leading with its answer (the status, the phone number, the road) rather than a generic label. Nothing inside a card is boxed again: no cards in cards, no grid of identical tiles. Nothing floats or bounces.
- **Card:** no border or shadow, 22px corners, 24–28px padding. The tint says what kind of card it is: Sage (#DFE8D8) for today's live status, Sand (#EFE3C9) for the cards you tap to reach the clinic (Call, Find us), Light Oat (#FBF7EE) for reference (This week, What we do). Headings in Varela Round, 1.25rem → 1.5rem, near-black (#1F2A24). On wide screens the Today card takes only the height it needs and the Call card fills the rest beside the Book card.
- **Link cards (Call, Find us):** the whole card is the link. On hover a 2px Forest Green border appears (always there, transparent, so nothing shifts), the action line ("Call now", "Open in Google Maps", Forest Green semibold with a small icon) shows its full underline, and an arrow after an action nudges 4px forward (also on "Book a visit" and "All services and X-rays"; none under reduced motion). No lift, no shadow, no icon bubbles. Focus: a 2px Forest Green outline, offset 4px.
- **Book card:** the one dark card, Forest Green Deep (#163A2F) with white text, 28px corners, two rows tall. It holds the page title (Varela Round, up to 4.5rem, at most 13 characters per line), one plain line in a pale green tint, and the page's main action: a cream pill button (at least 56px tall) with Forest Green Deep text.
- **Today card:** only the live status ("Open now" / "Closed now") in Varela Round 1.875rem → 2.25rem with a 14px dot before it (Forest Green and gently pulsing when open, no pulse under reduced motion; warm grey when closed) and one line under it ("Opens tomorrow at 9:00 AM"). The words always say the state, so colour is never the only cue. The week's hours are not repeated here; This week shows them. Loading shows "Checking today's hours…" and a failed load shows the usual hours text, so wrong days never flash up.
- **Call card:** the phone number is the card's heading, in Varela Round, Forest Green (2rem → 2.25rem, never wrapping), with one line under it ("Call the clinic to ask a question or book…") and "Call now" at the bottom.
- **This week:** one Wheat (#EDE4CF) strip with 16px corners for the whole week, split by thin light lines: a column of rows on phones, seven columns from `sm`. Closed days on a paler wheat with warm grey text; today filled Forest Green with white text and the word "Today". Not seven separate boxes.
- **What we do:** the nine services sit on the card itself in 1, 2 or 3 columns, each under a 2px Wheat rule, with its Filipino word under the name. Not boxed as nine identical tiles. "Show what each one is" opens every description in place (300 ms, instant under reduced motion, hidden from screen readers while folded); "All services and X-rays" links to the Services page.

### Inner Public Pages (Services, About Us, Location)
Same world as the home cards (decided 2026-11-24). Card shapes and tints come from `publicStyles.js` (`softCardClass`, `sageTintClass`, `sandTintClass`, `lightOatTintClass`), so every page matches the home page.
- **Ground:** every public page sits on Paper (the `paper` class is on the layout's `<main>`).
- **Page title:** left-aligned, Varela Round 2.25rem → 3.75rem in near-black, with one plain intro line under it at 1.125rem. No centred hero.
- **Lists of services, X-ray views and dentists:** sit on one Light Oat card, divided by 2px Wheat (#EDE4CF) rules. Never a grid of identical white cards. A service opens in place to show its description (one at a time, chevron turns over).
- **Clinic details (address, phone, hours):** on a Sand card beside the map; the map has the same 22px corners.
- **About Us:** the facility statement is the page's one dark card (Forest Green Deep, 28px corners), words only until a real clinic photo exists. The dentists are listed by name and title; no grey "Photo" stand-ins. No unverified numbers (the old "15+ Years of Excellence" tile was removed until the clinic confirms a figure).

### Footer (public)
- **Style:** Paper background with a 1px warm top border (#E6DFCB), in the page's `max-w-7xl` container.
- **Columns:** three from `md`, stacked on phones: the clinic name, address and a "Get directions" link; Hours with a "Call …" link; and Pages, a two-column list of every public page. Headings are Varela Round 1.125rem in Forest Green; text is 0.875rem.
- **Links:** Forest Ink at 0.875rem and at least 44px tall; on hover they turn Forest Green and an underline appears.
- **Bottom line:** below a 1px warm rule (#E6DFCB), the copyright on the left and a separate "Staff login" link on the right, kept apart from the patient links.

### Pill Toggles (staff)
- **Style:** a light grey (gray-100) rounded track with 4px padding. The selected option is a white pill with a small shadow, in Teal Green medium text. The Dashboard uses this for the status filter; Patient Records uses it for its tabs, where the white pill slides between options over 300 ms.
- **Not for status:** appointment status is not a toggle. It shows as the worded tinted pill described under Tables (staff).

### Pop-ups (staff)
- Every pop-up uses the shared `Dialog` component (`app/components/staff/Dialog.js`): a plain 40% black backdrop with no blur, and a white box with a 1px grey border, 8px corners and a soft shadow.
- The header has a dark title in Title/Headline weight (never green) and a lucide X close button with the label "Close". The footer is separated by a thin line and right-aligned, with Cancel or Close before the main action.
- It fades in over 150 ms, with no zoom, and is capped to the screen height with internal scrolling.

### Detail Lists (staff)
- **Style:** label above value, never side by side. The label is 0.875rem grey (gray-600), the value body text in near-black, with 24px between columns and 16px between rows.
- **Columns:** two even on phones (most answers are a word or two), three from `xl`, and one in a narrow side column.
- **Empty values:** an em dash (—), so a blank answer is visibly blank rather than a missing line.

### Disclosure (staff)
- **Style:** a small Teal Green text button (0.875rem, 500) reading "Show …" or "Hide …", with a 16px chevron that turns over 200 ms. It darkens to Teal Green Deep on hover. Used to open optional detail in place instead of a pop-up.
- **Opened content:** fades in over 200 ms on `ease-smooth`, instantly under reduced motion. It gets no border or box of its own; spacing groups it.

### Visit Timeline (staff)
The patient record's signature: one history of the patient, told by day.
- **Spine:** a single 1px light grey (gray-200) line with small grey nodes (15px) at each day. Nodes stay grey; green is not used on the spine.
- **Days:** newest first. Each day shows its date and its visits as rows (time, service, status pill, view and edit icon buttons). A day with an exam or images offers a Disclosure ("Show exam and 2 images") that opens them in place.
- **Upcoming:** visits still ahead are pinned above the spine in a Mint Surface block with 8px corners.
- **Length:** long histories show the latest days first, with a full-width secondary button for earlier days.

### Navigation
- **Public header:** a sticky bar on Paper with a 1px warm bottom border (#E6DFCB); the phone menu opens on the same Paper. The clinic logo sits on the left as the link home, 48px tall on phones and 56px from `md`. It is `public/Logo/ToothPeakLogo-transparent.png`, a copy of `ToothPeakLogo.jpg` with its cream background made see-through, so it prints straight onto the paper with no box around it, with the alt text "ToothPeak Dental Clinic". From `md`, centered links (Home, Services, About Us, Location) at 15px medium in Forest Ink; the active link has a 2px Forest Green underline and `aria-current`, and on hover a link turns green and its underline grows from the left over 300 ms. Booking is not a link: it is the filled public primary "Book Appointment" button on the right, with the clinic's phone number (Forest Green semibold, phone icon) beside it from `lg`.
- **Public header on phones:** below `md`, a 44px call icon button sits beside the 44px menu button, both Forest Green with a Stone Surface hover. The menu opens under the bar (fading in over 200 ms, closing on Escape) with each page as a 48px row between thin grey dividers, then a full-width Book Appointment primary button and a full-width outline "Call …" button.
- **Staff sidebar:** a floating white rounded panel (16px corners) listing Overview, Patient Records, Add Patient and Settings, with Logout pinned to the bottom. All items share one component with 8px corners. They're grey text by default and get a pale grey background on hover. The active page is medium-weight Teal Green on Mint Surface, marked with `aria-current`. There's no solid call-to-action button in the sidebar; the main actions live in each page's header. It collapses to icons on desktop (each icon has a tooltip) and becomes a slide-in drawer with a dimmed backdrop on phones.

### Tables (staff)
- **One panel:** the heading and filters, the table and the paging row all sit in one bordered panel (8px corners). There's no separate box around the table.
- **Header row:** a very light grey (gray-50) with medium grey text at 0.875rem, and a thin line below.
- **Rows:** 12×16px cells, thin grey lines between rows, and a pale grey highlight on hover. The main name is medium weight. Dates read "Sep 22, 2026", and time ranges use an en dash. Numbers use tabular figures so the columns line up.
- **Status:** a small tinted pill that always shows the word. Confirmed is mint with dark teal, Completed grey, Cancelled pale red, No Show pale orange, and Requested pale amber. The same pill is used wherever a visit appears. On a Mint Surface block the pill takes a white fill, so the mint Confirmed pill still reads as a pill.
- **Row actions:** small grey icon buttons that turn Teal Green on Mint Surface when hovered. Delete turns red.
- **Paging:** the shared `Pagination` component ("Showing 1–10 of 34 …", 32px page buttons with arrow icons, the current page in Teal Green).
- **Shared styles:** cell and header styles come from `staffStyles.js`.
- **Narrow screens:** the table scrolls sideways inside the panel, with a minimum width of 720px.

## Do's and Don'ts

### Do:
- **Do** use exactly one green per screen: Forest Green (#1F4A3D) on public pages, Teal Green (#00685F) in the dashboard.
- **Do** give staff inputs the Mint Surface fill (#F0FDFA) with a 1px grey border that turns Teal Green on focus, matching Add Patient and Patient Records.
- **Do** separate staff content with 1px grey borders and white panels (8px corners, 20px padding) instead of shadows.
- **Do** keep a visible label above every field, and always show status as a word, never as colour alone.
- **Do** use `lucide-react` icons at 16–20px, in grey or the section's green.
- **Do** use the shared `ease-smooth` curve for 150–300 ms state transitions, and respect `motion-reduce`.

### Don't:
- **Don't** mix Forest Green and Teal Green on one screen, and don't add a third green.
- **Don't** add a thick coloured left border to cards or panels, or write labels in all capitals. Stat cards use a plain grey border and a sentence-case label.
- **Don't** blur the backdrop behind pop-ups, zoom them in, or give them coloured titles. Use the shared `Dialog`.
- **Don't** use emoji or hand-drawn one-off SVGs as icons.
- **Don't** put an icon beside staff panel headings. The heading words are enough; an icon on every heading reads as decoration.
- **Don't** use Tailwind's `slate`/`teal` scales or off-palette tints (indigo, blue backgrounds) in the staff area. Use the `gray` scale and the exact greens above.
- **Don't** use terracotta outside the emergency banner.
- **Don't** set body text below 14px, or rely on colour alone to show state.
