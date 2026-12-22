# QuizFlow · 个人刷题背题助手

移动端优先的纯静态刷题 / 背题 / 模拟考试 / 间隔重复（SRS）Web 应用，支持 PWA（可添加到手机主屏幕离线使用）。

## 已导入题库
- `public/banks/hdfs-final.json`：大数据平台基础期末题库（HDFS）—— 146 题（单选 120、多选 20、简答 6）
- `public/banks/python-crawler-final.json`：Python 数据采集与爬虫期末题库 —— 130 题（单选 60、判断 60、简答 8、编程 2）

## 后续新增题库（AI 专用接口）
1. 将新题库按标准 Schema 写入 `public/banks/<bank-id>.json`。
2. 运行 `npm run validate:banks`，自动校验全部字段并重新生成 `public/banks/index.json`。
3. 提交并推送至 GitHub `main` 分支，GitHub Actions 将在约 1 分钟内自动完成构建并更新手机端网页。

## 部署到 GitHub Pages（仅需配置一次）
1. 在 GitHub 新建一个仓库（如 `quiz-flow`，公开或私有均可，免费账号建议使用公开仓库以免费启用 Pages）。
2. 在本项目目录执行：
   ```bash
   git init
   git add .
   git commit -m "Initial QuizFlow app with HDFS and Python banks"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 打开 GitHub 仓库 → **Settings** → **Pages** → **Build and deployment** → Source 选择 **GitHub Actions**。
4. 等待 Actions 跑完后，手机浏览器访问 `https://<你的用户名>.github.io/<仓库名>/`，在浏览器菜单点击“添加到主屏幕”即可像 App 一样使用。

## 本地开发与构建
```bash
npm install
npm run dev        # 本地预览
npm run build      # 校验题库 + TypeScript 检查 + 生产构建
```
