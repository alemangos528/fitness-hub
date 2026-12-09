import type { NextConfig } from "next";

// Static site: everything runs in the browser and reads Supabase directly.
// Row-level security in the database is what keeps the data private.
const config: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  trailingSlash: true,
};

export default config;
