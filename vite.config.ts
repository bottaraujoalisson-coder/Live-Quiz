import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({command}) => {
  if (command === 'build') {
    process.env.NODE_ENV = 'production';
  }
  return {
    envPrefix: 'VITE_PUBLIC_',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
        ],
        manifest: {
          id: '/',
          name: 'Level Up Live — Jogos ao Vivo',
          short_name: 'Level Up',
          description:
            'Jogos interativos para TikTok Live: Batle Tik Tok, Torre da Comunidade e Torre Espiral 3D jogados pelo chat em tempo real.',
          lang: 'pt-BR',
          theme_color: '#070B14',
          background_color: '#070B14',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/?source=pwa',
          scope: '/',
          categories: ['games', 'entertainment'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 512 * 1024,
          // Precache ONLY the lightweight core app shell (<450 KB) instead of all 100+ game chunks/images!
          // Heavy lazy game bundles (Three.js, FarmFury, Battle, Towers) & images are cached on-demand via runtimeCaching.
          globPatterns: ['index.html', 'manifest.webmanifest', 'assets/index-*.{js,css}', 'fonts/*.woff2'],
          globIgnores: ['**/*.map'],
          skipWaiting: true,
          clientsClaim: true,
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/auth\//,
            /^\/embed\//,
            /^\/ws(?:\/|\?|$)/,
            /^\/terms(?:\/|\?|$)/,
            /^\/termos(?:\/|\?|$)/,
            /^\/privacy(?:\/|\?|$)/,
            /^\/privacidade(?:\/|\?|$)/,
            /^\/tiktok-developers(?:\/|\?|$)/,
            /^\/tiktok[^/?]*\.txt(?:\?|$)/,
            /^\/robots\.txt(?:\?|$)/,
            /^\/sitemap\.xml(?:\?|$)/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                /^\/assets\/.*\.(?:js|css)$/i.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-chunks-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.origin === self.location.origin &&
                /\.(?:webp|png|jpg|jpeg|svg|ico)$/i.test(url.pathname),
              handler: 'CacheFirst',
              options: {
                cacheName: 'app-images-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
          type: 'module',
        },
      }),
      // Inline compact entry stylesheet into dist/index.html to eliminate
      // the render-blocking CSS round trip on first paint (mobile & desktop).
      {
        name: 'inline-entry-css',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const htmlPath = path.join(distDir, 'index.html');
          if (!fs.existsSync(htmlPath)) return;
          let html = fs.readFileSync(htmlPath, 'utf8');
          const cssLinkRe = /<link\s+rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/g;
          let changed = false;
          html = html.replace(cssLinkRe, (match, href: string) => {
            const cssFile = path.join(distDir, href.replace(/^\//, ''));
            if (!fs.existsSync(cssFile)) return match;
            const cssContent = fs.readFileSync(cssFile, 'utf8');
            if (cssContent.length > 260_000) return match;
            changed = true;
            return `<style>${cssContent}</style>`;
          });
          if (changed) {
            fs.writeFileSync(htmlPath, html, 'utf8');
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            const ALLOWED_STATIC_ASSET_EXT = /\.(?:webp|png|jpg|jpeg|gif|svg|ico|woff2?|mp3|ogg|wav|webm)$/i;
            fs.cpSync(srcAssets, distAssets, {
              recursive: true,
              force: true,
              filter: (src) => {
                const stat = fs.statSync(src);
                return stat.isDirectory() || ALLOWED_STATIC_ASSET_EXT.test(src);
              },
            });
          }
        },
      },
    ],
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 650,
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
