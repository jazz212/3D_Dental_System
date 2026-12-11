import { Atkinson_Hyperlegible_Next, Oswald } from "next/font/google";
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

// The headings' typeface: the closest free match to the "ToothPeak" lettering
// in the logo (the logo was AI-generated, so it has no real font behind it).
// Only for headings: it is narrow, which makes small text such as buttons
// and links harder to read, so those keep Atkinson. Variable font (200–700).
const oswaldFont = Oswald({
  subsets: ["latin"],
  variable: "--font-oswald",
  display: "swap",
});

// Wraps every page in the (public) folder: the clinic website patients see.
// The parentheses keep "(public)" out of the URL, so /services stays /services.
// flex-col + flex-1 keeps the footer at the bottom on short pages.
// Selected text takes the clinic's teal instead of the browser's blue.
export default function PublicLayout({ children }) {
  return (
    <div
      className={`${atkinsonFont.variable} ${oswaldFont.variable} font-body flex min-h-screen flex-col bg-white text-[#111827] selection:bg-[#00685F] selection:text-white`}
    >
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
