// Wraps every public page, inside the layout's <main>. Unlike the layout,
// Next.js builds the template anew on every page change, so the page's
// entrance (the .page-entrance rules in globals.css) plays each time a page
// opens, and on the first visit. The top bar and the footer are in the
// layout, outside it, so they stay still.
export default function PublicTemplate({ children }) {
  return <div className="page-entrance">{children}</div>;
}
