import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { createHash } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const envDir = import.meta.dirname;
  const env = loadEnv(mode, envDir, '');
  const hmrEnabled = env.VITE_DEV_HMR_ENABLED === 'true';

  const metadataPath = path.resolve(import.meta.dirname, 'metadata.json');
  let metadata: any = {};
  try {
    metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));
  } catch (e) {
    console.warn('Could not read metadata.json', e);
  }

  const htmlPlugin = () => {
    return {
      name: 'html-transform',
      transformIndexHtml(html: string) {
        return html
          .replaceAll('%META_TITLE%', metadata.title || env.VITE_APP_TITLE || 'POS CENTER')
          .replaceAll('%META_DESCRIPTION%', metadata.description || env.VITE_APP_DESCRIPTION || '')
          .replaceAll('%META_KEYWORDS%', metadata.seoKeywords?.join(', ') || env.VITE_APP_KEYWORDS || '')
          .replaceAll('%META_AUTHOR%', env.VITE_APP_AUTHOR || "Biti's Retail Systems Division")
          .replaceAll('%META_ICON_TYPE%', metadata.logoUrl ? 'image/x-icon' : 'image/svg+xml')
          .replaceAll('%META_ICON_HREF%', metadata.logoUrl || '/favicon.svg');
      },
    };
  };

  return {
    envDir,
    publicDir: 'static',
    plugins: [
      react(),
      tailwindcss(),
      htmlPlugin(),
      {
        name: 'production-guard-obfuscation',
        apply: 'build',
        enforce: 'post',
        async renderChunk(code, chunk) {
          if (
            mode !== 'production' ||
            code.length > 150_000 ||
            !chunk.moduleIds.some((id) =>
              /\/src\/(?:utils\/keyboard|services\/auditLogger)\.ts$/.test(id.replaceAll('\\', '/')),
            )
          )
            return null;
          const { default: obfuscator } = await import('javascript-obfuscator');
          return {
            code: obfuscator
              .obfuscate(code, {
                target: 'browser-no-eval',
                compact: true,
                sourceMap: false,
                renameGlobals: false,
                controlFlowFlattening: false,
                deadCodeInjection: false,
                debugProtection: false,
                disableConsoleOutput: false,
                selfDefending: false,
                stringArray: true,
                stringArrayEncoding: [],
                stringArrayThreshold: 0.75,
              })
              .getObfuscatedCode(),
            map: null,
          };
        },
      },
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src/workers',
        // Giữ URL đăng ký cũ để các tab đang mở tiếp tục nhận bản cập nhật.
        filename: 'service-worker.js',
        integration: {
          beforeBuildServiceWorker(options) {
            options.swSrc = path.resolve(import.meta.dirname, 'src/workers/app-update.worker.ts');
          },
          configureCustomSWViteBuild(config) {
            const build = config.build;
            if (!build?.outDir) return;
            // Vite PWA 2 still emits the legacy key; normalize it before Vite builds.
            const legacyKey = 'rollupOptions';
            const legacyOptions = Reflect.get(build, legacyKey) as typeof build.rolldownOptions;
            const bundlerOptions = build.rolldownOptions ?? legacyOptions;
            if (!bundlerOptions) return;
            build.rolldownOptions = bundlerOptions;
            Reflect.deleteProperty(build, legacyKey);
            const output = bundlerOptions.output;
            if (output && !Array.isArray(output)) {
              delete output.inlineDynamicImports;
              output.codeSplitting = false;
            }
            // Release detection only needs the fingerprint of the built portal entry.
            const portalHtmlPath = path.resolve(envDir, build.outDir, 'index.html');
            const revision = createHash('sha256').update(fs.readFileSync(portalHtmlPath)).digest('hex');
            config.plugins = [
              ...(config.plugins ?? []),
              {
                name: 'portal-worker-revision',
                generateBundle(_, bundle) {
                  for (const output of Object.values(bundle)) {
                    if (output.type === 'chunk' && output.isEntry) {
                      output.code += `\n/* Portal revision: ${revision} */\n`;
                    }
                  }
                },
              },
            ];
          },
        },
        injectRegister: null,
        registerType: 'autoUpdate',
        manifest: false,
        injectManifest: {
          injectionPoint: undefined,
        },
        devOptions: { enabled: false },
      }),
    ],
    build: {
      outDir: 'public',
      sourcemap: false,
      minify: 'oxc',
      chunkSizeWarningLimit: 2000,
      rolldownOptions: {
        // Entry riêng cho VAT public → bundle độc lập, không lẫn code quản trị
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          vat: path.resolve(import.meta.dirname, 'vat.html'),
        },
        output: {
          // Giữ thứ tự khởi tạo khi các module Ant Design nằm trong chunk import vòng.
          strictExecutionOrder: true,
          entryFileNames: 'assets/[hash].js',
          chunkFileNames: 'assets/[hash].js',
          assetFileNames: 'assets/[hash][extname]',
          minify: { compress: { dropDebugger: false } },
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](?:react|react-dom|react-router-dom)[\\/]/,
                priority: 2,
              },
              {
                // Merge small dependency chunks while keeping each lazy entry's dependency set separate.
                name: 'vendor-small',
                test: /node_modules[\\/]/,
                maxModuleSize: 8 * 1024,
                minSize: 16 * 1024,
                entriesAware: true,
                entriesAwareMergeThreshold: 24 * 1024,
                priority: 1,
              },
            ],
          },
        },
      },
    },
    worker: {
      format: 'es',
      rollupOptions: {
        output: { entryFileNames: 'assets/[hash].js', chunkFileNames: 'assets/[hash].js' },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
        react: path.resolve(import.meta.dirname, 'node_modules/react'),
        'react-dom': path.resolve(import.meta.dirname, 'node_modules/react-dom'),
      },
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      exclude: ['highcharts'],
      entries: ['index.html', 'vat.html'],
      include: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react-router-dom',
        'react-oidc-context',
        'oidc-client-ts',
        'antd',
        '@ant-design/icons',
        'i18next',
        'react-i18next',
        'dayjs',
        'lucide-react',
        'axios',
      ],
    },
    server: {
      ws: hmrEnabled ? undefined : false,
      watch: { ignored: ['**/obj/**', '**/bin/**', '**/.scannerwork/**', '**/.sonarqube/**'] },
    },
  };
});
