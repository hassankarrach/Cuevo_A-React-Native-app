import { fileURLToPath } from 'node:url';

const apiUrl = process.env.NEXT_PUBLIC_API_URL || process.env.VITE_API_URL || '';

export default {
  experimental: { externalDir: true },
  env: { NEXT_PUBLIC_API_URL: apiUrl, EXPO_PUBLIC_API_URL: apiUrl },
  webpack(config) {
    // Shared mobile hooks must use the same React instance as the web renderer.
    config.resolve.alias['react$'] = fileURLToPath(import.meta.resolve('react'));
    config.resolve.extensions.unshift('.web.ts');
    return config;
  },
};
