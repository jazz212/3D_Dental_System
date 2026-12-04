import { Nunito_Sans, Varela_Round } from "next/font/google";
import PublicHeader from "@/app/components/public/PublicHeader";
import Footer from "@/app/components/public/Footer";

// The public site's two typefaces, served from this site (next/font downloads
// them at build time, so no request goes to Google from a patient's phone).
// - Varela Round: headings. Soft rounded letters make the clinic feel gentle
//   and friendly rather than clinical. It has a single weight (400).
// - Nunito Sans: text. A plain, readable sans with the same soft shapes.
// The staff dashboard keeps the system font (see DESIGN.md).
const displayFont = Varela_Round({ weight: "400", subsets: ["latin"], variable: "--font-varela", display: "swap" });
const bodyFont = Nunito_Sans({ subsets: ["latin"], variable: "--font-nunito", display: "swap" });

// Wraps every page in the (public) folder: the clinic website patients see.
// The parentheses keep "(public)" out of the URL, so /services stays /services.
// flex-col + flex-1 keeps the footer at the bottom on short pages.
// Selected text takes the site's green instead of the browser's blue.
// Browsers fake a bold Varela Round by smearing the letters; turning weight
// synthesis off keeps headings at the font's one real weight.
export default function PublicLayout({ children }) {
  return (
    <div
      className={`${displayFont.variable} ${bodyFont.variable} font-body flex min-h-screen flex-col bg-[#F8F4EB] text-[#1F2A24] [font-synthesis-weight:none] selection:bg-[#1F4A3D] selection:text-white`}
    >
      <PublicHeader />
      {/* Every public page sits on the same grained paper as the header and
          footer, so moving between pages never changes the ground. */}
      <main className="paper flex-1">{children}</main>
      <Footer />
    </div>
  );
}
