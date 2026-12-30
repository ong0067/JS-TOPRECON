# JS TOPRECON — Supabase 部署完成记录

## 当前状态（2026-12-30）

现有 Supabase 项目：js-toprecon  
Project ref：escxpkgoovvuiqtfaqub  
Project URL：https://escxpkgoovvuiqtfaqub.supabase.co  
Edge Function：https://escxpkgoovvuiqtfaqub.supabase.co/functions/v1/record-analytics

已经完成：
- 新建 analytics_page_views、analytics_vehicle_views；两张表启用 RLS。
- 部署 get_admin_dashboard_summary、get_admin_traffic_analytics、get_admin_vehicle_rankings。
- 实际数据库 smoke test：服务器角色写入、管理员统计、非管理员拒绝均通过；事务内测试数据已回滚。
- 部署 record-analytics，版本 1，ACTIVE；verify_jwt=false，供公开网站使用 Publishable Key 调用。
- 真实 HTTP 测试：OPTIONS 204、GET 405、错误 JSON 400、Page View 200、Vehicle View 200。确认两条有效测试记录进入正确表后，精确删除这两条测试行。
- 原有车辆、车辆图片、管理员记录未被修改；部署前后数量一致。
- 前端 js/supabase-config.js 的 Project URL 和 Publishable Key 已核对，匹配现有项目。

## 1. 合并本地项目

此压缩包包含完整网站源码及已上线的 Supabase 配置/代码。先备份原本 Git 仓库，保留 .git 目录，合并本版本。不要覆盖你在上次上传后独立完成的改动。

重要：线上 migration 版本号由 Supabase 分配为 20261230152056。此版本中的本地文件名已改为
`supabase/migrations/20261230152056_dashboard_analytics_v2.sql`，SQL 内容不变，保证远端历史和本地文件名一致。

未执行的旧版 migration 已原样移至
`supabase/legacy/20261230000000_dashboard_analytics.sql`，不再位于自动迁移目录。
如果你合并到旧文件夹，请手动移除（或移到 legacy/）旧目录中的两个不应再执行的文件：
- 20261230000000_dashboard_analytics.sql
- 20261230195000_dashboard_analytics_v2.sql

不要运行旧 SQL 或重新执行 v2。不要执行 db reset。现有数据库业务表由此前项目建立，本仓库的 Analytics migration 不是完整数据库的初始迁移。

## 2. 本地 CLI link（可选）

ChatGPT 已通过授权连接完成远端部署，因此不需要再次部署。

如果以后希望 Cursor / 本地 Supabase CLI 也关联到同一个远端项目，先安装 Supabase CLI，再在 JS-TOPRECON 文件夹终端执行：

```sh
supabase login
supabase link --project-ref escxpkgoovvuiqtfaqub
supabase migration list
```

根据 CLI 提示在自己的浏览器完成登录。不要把数据库密码或 access token 粘贴进聊天、Git、公共代码。仅检查 migration list；先不要 db push。

## 3. 发布前端（仍需完成）

1. 启动本地静态 HTTP server（例如 Python：python -m http.server 5500），浏览器打开 http://localhost:5500/。
2. 在自己的实际 GitHub 仓库合并更新，并发布到原来的 GitHub Pages 或其他托管平台。ChatGPT 未找到已连接的 JS-TOPRECON GitHub 仓库，因此没有修改任何远端网站文件。
3. 首页、库存、关于、联系页面累计可见 60 秒；有效车辆详情页累计可见 10 秒。
4. 登录 Admin Dashboard，点击 Refresh Analytics。确认合格浏览事件和车辆排名在实际浏览器中更新。
5. 退出管理员会话，检查非 Admin 无法访问统计。
6. 检查手机和桌面布局。此前本地 Node.js 20 项模拟测试通过，真实浏览器渲染、Deno 独立类型检查未运行（部署版本已成功启动并通过线上 HTTP 测试）。

## 4. 安全及未修改事项

- 两张 Analytics 表禁止 anon/authenticated 直接读写；三个 Admin RPC 各自验证 auth.uid() 对应 admin_users。
- 公开记录端点没有认证和速率限制，可被恶意调用或伪造浏览事件，因此不是独立访客统计或计费级统计。保留项目原本不引入外部防刷基础设施的要求。
- Supabase Advisors 提示 authenticated 可调用 SECURITY DEFINER RPC（按设计，函数内部拒绝非管理员，已验证）。原有密码泄露防护、旧业务表 RLS 查询开销及旧 set_updated_at search_path 警告不属于本次 Analytics 修改范围，未擅自修改。
- 不要把 Service Role / Secret Key 放在前端代码。
- 可用 supabase/checks/analytics-postflight.sql 查看真实表、权限和统计行数（只读）。
