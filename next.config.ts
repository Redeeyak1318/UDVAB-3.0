import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // Allow multipart overhead for a 5 MiB organizer poster. Validate the file independently.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  logging: { incomingRequests: { ignore: [/\/auth\/callback/, /\/api\/google\/forms\/callback/] } },
};
export default config;
