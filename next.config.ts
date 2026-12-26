import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Сжатое фото до 400 КБ и миниатюра уходят одним действием; запас на снимки, которые плохо сжимаются.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
};

export default nextConfig;
