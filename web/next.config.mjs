const apiUrl = process.env.NEXT_PUBLIC_API_URL || process.env.VITE_API_URL || '';

export default {
  experimental: { externalDir: true },
  env: { NEXT_PUBLIC_API_URL: apiUrl, EXPO_PUBLIC_API_URL: apiUrl },
  webpack(config) {
    config.resolve.extensions.unshift('.web.ts');
    return config;
  },
};
