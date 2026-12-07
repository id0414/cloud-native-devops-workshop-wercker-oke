import { defineConfig } from 'vite';

export default defineConfig({
  // 앱인토스 번들/정적 호스팅 어디에 올려도 동작하도록 상대 경로
  base: './',
  build: {
    target: 'es2019',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: { host: true },
});
