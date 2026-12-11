/** @type {import('next').NextConfig} */
const nextConfig = {
  // Old addresses from before pages were renamed or merged, so saved
  // bookmarks and shared links still land on the right page. Temporary (307)
  // redirects, so browsers don't cache them forever if we rename again.
  async redirects() {
    return [
      { source: "/landing", destination: "/", permanent: false },
      { source: "/aboutus", destination: "/about-us", permanent: false },
      // Location was merged into About & Location; #find-us is its map (top of the page; address and hours follow below).
      { source: "/location", destination: "/about-us#find-us", permanent: false },
      { source: "/dashboard/addpatient", destination: "/dashboard/add-patient", permanent: false },
      { source: "/dashboard/patientrecords", destination: "/dashboard/patient-records", permanent: false },
      { source: "/dashboard/settingpage", destination: "/dashboard/settings", permanent: false },
    ];
  },
  // The 3D tooth models are ~16 MB and never change, so browsers may keep
  // them for a year instead of downloading them on every visit. If a model
  // is ever replaced, bump PRESETS_VERSION in presetOverlays.js (the STLs,
  // preset GLBs and presets.json all carry it) so browsers fetch it.
  async headers() {
    return [
      {
        source: "/models/bodyparts3d/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // Basic browser protections on every page. Deliberately no full
      // Content-Security-Policy for scripts/styles: Next.js inline scripts
      // and the 3D viewer would break without nonces.
      {
        source: "/:path*",
        headers: [
          // Stops browsers guessing a file's type (e.g. running an upload as a script).
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Other sites only see our domain, not full page addresses with ids in them.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // No other site may show our pages inside a frame (clickjacking).
          // X-Frame-Options for old browsers, frame-ancestors for new ones.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          // The app never uses the camera, microphone or location.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
