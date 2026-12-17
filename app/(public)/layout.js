import { Atkinson_Hyperlegible_Next, Instrument_Sans } from "next/font/google";
import PublicHeader from "@/app/components/public/PublicHeader";
import Footer from "@/app/components/public/Footer";

// The public site's typeface, served from this site (next/font downloads it
// at build time, so no request goes to Google from a patient's phone).
// Atkinson Hyperlegible Next was drawn for low-vision readers: letters that
// are easy to confuse (I, l, 1) look clearly different, which helps the
// clinic's many older patients. It is a variable font (200–800), so bold
// text such as names and buttons gets real bold weights and no weight list
// is needed.
// The staff dashboard keeps the system font for now (see DESIGN.md).
const atkinsonFont = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  variable: "--font-atkinson",
  display: "swap",
  // Next has no stored size metrics for this font, so it can't build an
  // adjusted fallback anyway; false just stops the build warning about it.
  adjustFontFallback: false,
});

// The headings' typeface: Instrument Sans, a plain, even sans-serif, because
// the teammate found the earlier Oswald (narrow, poster-like) not clean or
// professional enough for a clinic (2026-12-16). Headings only; body text,
// buttons and links keep Atkinson for its easy-to-tell-apart letters.
// Variable font (400–700).
const instrumentFont = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
});

// Wraps every page in the (public) folder: the clinic website patients see.
// The parentheses keep "(public)" out of the URL, so /services stays /services.
// flex-col + flex-1 keeps the footer at the bottom on short pages.
// Selected text takes the clinic's teal instead of the browser's blue.
export default function PublicLayout({ children }) {
  return (
    <div
      className={`${atkinsonFont.variable} ${instrumentFont.variable} font-body flex min-h-screen flex-col bg-white text-[#111827] selection:bg-[#00685F] selection:text-white`}
    >
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
