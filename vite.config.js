import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: true,
    open: false, // 自动化测试用 headless，禁止自动开浏览器
    watch: { ignored: ['**/references/**', '**/test/artifacts/**'] },
    fs: { allow: ['.'] }, // 限制文件访问/依赖扫描到项目目录，避免误扫桌面等其他目录
  },
  optimizeDeps: {
    entries: ['index.html'],
  },
});
