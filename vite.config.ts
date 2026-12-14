import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import postcss from 'postcss';
import cascadeLayers from '@csstools/postcss-cascade-layers';
import oklabFunction from '@csstools/postcss-oklab-function';
import colorMixFunction from '@csstools/postcss-color-mix-function';
import {transform as lightningTransform} from 'lightningcss';

async function lowerModernCssForLegacyBrowsers(rawCss: string, minify = true): Promise<string> {
  // 1. Collect static --color-* definitions so color-mix(in oklab, var(--color-...) ...) can be statically resolved
  const colorVars = new Map<string, string>();
  const varDefRe = /(--color-[a-zA-Z0-9_-]+)\s*:\s*([^;{}]+)/g;
  let m: RegExpExecArray | null;
  while ((m = varDefRe.exec(rawCss)) !== null) {
    colorVars.set(m[1], m[2].trim());
  }

  // Replace var(--color-*) inside color-mix(...) calls so postcss-color-mix-function / lightningcss can fold them
  let prepared = rawCss.replace(/color-mix\(([^;{}]*)\)/g, (full, inner: string) => {
    const replaced = inner.replace(/var\((--color-[a-zA-Z0-9_-]+)\)/g, (vFull, name: string) => {
      return colorVars.get(name) ?? vFull;
    });
    return `color-mix(${replaced})`;
  });

  // 2. Flatten @layer blocks, lower oklch/oklab -> rgb, and fold static color-mix -> rgba
  const postcssResult = await postcss([
    cascadeLayers(),
    oklabFunction({preserve: false}),
    colorMixFunction({preserve: false}),
  ]).process(prepared, {from: undefined});

  let lowered = postcssResult.css;

  // 3. Unwrap Tailwind's @supports browser-probe wrapper around *,::before,::after { --tw-border-style: solid; ... }
  // so older Android WebViews (where -webkit-hyphens:none is false) still receive --tw-border-style and transform defaults.
  lowered = lowered.replace(
    /@supports\s*\(\(\(-webkit-hyphens\s*:\s*none\)\)\s*and\s*\(not\s*\(margin-trim\s*:\s*block\)\)\)\s*or\s*\(\(-moz-orient\s*:\s*inline\)\s*and\s*\(not\s*\(color\s*:\s*rgb\(from\s+red\s+r\s+g\s+b\)\)\)\)\s*\{([\s\S]*?\})\s*\}/g,
    '$1',
  );

  // Preserve fallback declarations for dynamic var(--brand-*) inside color-mix()
  lowered = lowered
    .replace(
      /([\w-]+)\s*:\s*color-mix\(in\s+oklab,\s*var\(--brand-primary\)\s+(\d+)%,\s*transparent\)/g,
      (_all, prop: string, pct: string) =>
        `${prop}:rgba(124,58,237,${Number(pct) / 100});${prop}:color-mix(in oklab,var(--brand-primary) ${pct}%,transparent)`,
    )
    .replace(
      /([\w-]+)\s*:\s*color-mix\(in\s+oklab,\s*var\(--brand-surface\)\s+(\d+)%,\s*transparent\)/g,
      (_all, prop: string, pct: string) =>
        `${prop}:rgba(18,20,27,${Number(pct) / 100});${prop}:color-mix(in oklab,var(--brand-surface) ${pct}%,transparent)`,
    )
    .replace(
      /([\w-]+)\s*:\s*color-mix\(in\s+oklab,\s*var\(--brand-text-muted\)\s+(\d+)%,\s*transparent\)/g,
      (_all, prop: string, pct: string) =>
        `${prop}:rgba(148,153,173,${Number(pct) / 100});${prop}:color-mix(in oklab,var(--brand-text-muted) ${pct}%,transparent)`,
    );

  // 4. Lower media range queries (width >= 40rem -> min-width: 40rem), inset, rgb( / ), #rgba, and nesting via LightningCSS
  const transformed = lightningTransform({
    filename: 'bundle.css',
    code: Buffer.from(lowered),
    minify,
    targets: {
      chrome: 60 << 16,
      android: 60 << 16,
      safari: 9 << 16,
    },
  });

  // 5. Unwrap all :where(...) selectors (including nested parens like :where(.space-y-4>:not(:last-child))) for Chrome < 88
  return unwrapWhereSelector(Buffer.from(transformed.code).toString('utf8'));
}

function unwrapWhereSelector(css: string): string {
  let out = css;
  let idx = out.indexOf(':where(');
  while (idx !== -1) {
    let depth = 0;
    let end = -1;
    for (let i = idx + 7; i < out.length; i++) {
      if (out[i] === '(') depth++;
      else if (out[i] === ')') {
        if (depth === 0) {
          end = i;
          break;
        }
        depth--;
      }
    }
    if (end === -1) break;
    const inner = out.slice(idx + 7, end);
    out = out.slice(0, idx) + inner + out.slice(end + 1);
    idx = out.indexOf(':where(', idx);
  }
  return out;
}

function legacyCssCompatDevPlugin(): Plugin {
  return {
    name: 'legacy-css-compat-dev',
    apply: 'serve',
    enforce: 'pre',
    async transform(code, id) {
      if (
        !id.includes('node_modules') &&
        /\.css($|\?)/.test(id) &&
        !/[?&](?:raw|url)\b/.test(id) &&
        !code.includes('updateStyle') &&
        !code.includes('__vite__css') &&
        code.includes('@layer')
      ) {
        const compat = await lowerModernCssForLegacyBrowsers(code, false);
        return {code: compat, map: null};
      }
      return null;
    },
  };
}

function legacyCssCompatBuildPlugin(): Plugin {
  return {
    name: 'legacy-css-compat-build',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (fileName.endsWith('.css') && asset.type === 'asset' && typeof asset.source === 'string') {
          asset.source = await lowerModernCssForLegacyBrowsers(asset.source, true);
        }
      }
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      legacyCssCompatDevPlugin(),
      legacyCssCompatBuildPlugin(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'CUSTOM BRAND — Personal Finance',
          short_name: 'BRAND',
          description:
            'Your Money. Your Rules. Production-grade personal finance management, budgeting, and financial intelligence.',
          theme_color: '#0B0C10',
          background_color: '#0B0C10',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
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
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/__\/auth/, /^\/api\//],
          runtimeCaching: [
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
          enabled: true,
          type: 'module',
        },
      }),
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      target: 'chrome70',
      cssTarget: 'chrome65',
    },
    resolve: {
      dedupe: ['react', 'react-dom', 'react-router-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'react-router-dom',
        'lucide-react',
        'recharts',
        'date-fns',
        'react-hook-form',
        '@hookform/resolvers/zod',
        'zod',
        'jspdf',
        'jspdf-autotable',
        'motion',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/storage',
      ],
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
