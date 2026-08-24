/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  // Optimizaciones de bundle
  experimental: {
    optimizePackageImports: ['@/components/shared', '@/lib'],
  },

  webpack: (config, { isServer }) => {
    if (!isServer) {
      // Mejores estrategias de code splitting
      config.optimization = {
        ...config.optimization,
        splitChunks: {
          chunks: 'all',
          cacheGroups: {
            default: false,
            vendors: false,
            // Chunk para node_modules
            lib: {
              name: 'lib',
              test: /[\\/]node_modules[\\/]/,
              priority: 10,
              reuseExistingChunk: true,
            },
            // Chunk para código compartido
            commons: {
              name: 'commons',
              minChunks: 2,
              priority: 5,
              reuseExistingChunk: true,
            },
          },
        },
      };
    }
    return config;
  },
};

module.exports = nextConfig;
