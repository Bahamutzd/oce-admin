# OCE Admin

OpenContextEngine 的独立静态运维面板。项目使用 Vue 3、Element Plus 和 vue-i18n，由 Vite 构建，可直接部署到 GitHub Pages；浏览器直接请求你填写的 OCE 后端，不经过中间代理。

## 本地开发

```bash
npm install
npm run dev
```

界面支持简体中文和 English，语言选择会保存在当前浏览器。连接地址和 admin key 也只保存在浏览器 localStorage，不会写入仓库、URL 或构建产物。

凭据复制支持覆盖任意渠道字段：填写的字段会覆盖源配置，留空字段会从源凭据继承；留空 API key 会复用源密钥。复制为同一 `kind + model` 时仍会遵守后端的唯一约束。

生产构建：

```bash
npm run build
npm run preview
```

默认 GitHub Pages 项目路径是 `/oce-admin/`。如果仓库名或自定义域名不同，可通过 `VITE_BASE_PATH=/` 覆盖：

```bash
VITE_BASE_PATH=/ npm run build
```

## 后端配置

GitHub Pages 和 OCE 后端是不同来源时，后端需要设置：

```env
CORS_ORIGINS=https://<github-user>.github.io
```

多个来源使用逗号分隔。面板中的 admin key 仅存于当前浏览器 localStorage（不写入仓库、URL 或构建产物）。
