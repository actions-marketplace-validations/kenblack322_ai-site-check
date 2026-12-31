<p align="right"><a href="https://github.com/kenblack322/ai-site-check/blob/main/README.md">English</a> · 简体中文</p>

<p align="center">
  <a href="https://github.com/kenblack322/ai-site-check">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/brand/logo-dark.svg">
      <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/brand/logo-light.svg">
      <img alt="AI Site Check" src="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/brand/logo-light.svg" width="446" height="80">
    </picture>
  </a>
</p>

<p align="center"><b>免费的 MCP 服务器和 CLI，在网站上线前进行检查：失效的后端、坏掉的表单、泄露的密钥、AI 爬虫访问、llms.txt、sitemap，另外还能校验 Webflow 重定向 CSV 和 CMS CSV。</b></p>

<p align="center">
  <img alt="npx ai-site-check example.com --quick: 真实的终端输出，含评分和问题列表" src="https://raw.githubusercontent.com/kenblack322/ai-site-check/main/assets/readme/cli-demo.gif" width="900">
</p>

[![npm](https://img.shields.io/npm/v/ai-site-check)](https://www.npmjs.com/package/ai-site-check) [![license: MIT](https://img.shields.io/npm/l/ai-site-check)](LICENSE) [![GitHub stars](https://img.shields.io/github/stars/kenblack322/ai-site-check?style=flat)](https://github.com/kenblack322/ai-site-check/stargazers) [![Glama](https://glama.ai/mcp/servers/kenblack322/ai-site-check/badges/score.svg)](https://glama.ai/mcp/servers/kenblack322/ai-site-check) [![mcptry](https://mcptry.com/badge/dev.misharin/ai-site-check)](https://mcptry.com/servers/dev.misharin/ai-site-check)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-kenblack322-ai-site-check-5f3d69dd/badge.svg)](https://www.tensorblock.co/mcp/servers/github-kenblack322-ai-site-check-5f3d69dd)
[![AI Site Check MCP on mcprush](https://mcprush.com/badge/ai-site-check-mcp/compact.svg)](https://mcprush.com/to/ai-site-check-mcp?ref=badge)

为使用 Lovable、Bolt、v0、Replit、Framer AI、Webflow 或 Cursor 构建的网站而设计，也适用于任何公开网站。它同时也是用于 Webflow 重定向和 CMS 导入的 MCP 工具：`webflow_redirects_validate` 在导入 Webflow 之前检查 301 重定向 CSV 中的循环、链式重定向和重复项，并返回一份干净的 CSV；`check_cms_csv` 在导入之前找出 Webflow CMS CSV 的导入错误（缺少 Name、错误的 slug、错误的字段格式、套餐限制）。参见 [Webflow 工具](#webflow-工具)。

CLI 和 MCP 服务器。全部自动检查项列表：https://misharin.dev/tools/checks

**在合并之前就对预览部署运行检查，而不只是检查生产环境。** 参见 [上线前检查预览部署](#上线前检查预览部署)。

**快速跳转：** [安装](#安装) · [在你的 AI 中安装](#在你的-ai-中安装) · [能发现什么](#能发现什么) · [使用](#使用) · [MCP](#mcp) · [MCP 工具](#mcp-工具) · [Webflow 工具](#webflow-工具) · [GitHub Action](#github-action) · [预览检查](#上线前检查预览部署) · [隐私](#隐私) · [开发](#开发)

## 安装

| 位置 | 命令 |
| --- | --- |
| CLI (npx) | `npx ai-site-check yoursite.com` |
| Claude Code 插件 | `/plugin install site-check --marketplace kenblack322/ai-site-check` |
| Claude Code MCP（本地） | `claude mcp add site-check -- npx -y ai-site-check mcp` |
| 远程 MCP，无需安装 | `https://misharin.dev/mcp` |
| 网页版，无需安装任何东西 | https://misharin.dev/tools/site-check |

## 在你的 AI 中安装

远程服务器 `https://misharin.dev/mcp` 免费、只读，无需 API key，也无需登录（Streamable HTTP，14 个工具）。本地服务器（`npx -y ai-site-check mcp`）有 15 个：同样的 14 个，外加 `scan_site_full`。所有工具都列在 [MCP 工具](#mcp-工具) 中。

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=ai-site-check&config=eyJ1cmwiOiJodHRwczovL21pc2hhcmluLmRldi9tY3AifQ%3D%3D) [![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_Server-0098FF)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522ai-site-check%2522%252C%2522type%2522%253A%2522http%2522%252C%2522url%2522%253A%2522https%253A%252F%252Fmisharin.dev%252Fmcp%2522%257D)

| 客户端 | 命令或设置 |
| --- | --- |
| Claude (claude.ai, Desktop) | Settings、Connectors、Add custom connector，粘贴 `https://misharin.dev/mcp`，登录方式：无 |
| Claude Code | `claude mcp add --transport http ai-site-check https://misharin.dev/mcp` |
| VS Code | `code --add-mcp '{"name":"ai-site-check","type":"http","url":"https://misharin.dev/mcp"}'` |
| Cursor | `~/.cursor/mcp.json`: `{"mcpServers":{"ai-site-check":{"url":"https://misharin.dev/mcp"}}}` |
| Gemini CLI | `gemini mcp add --transport http --scope user ai-site-check https://misharin.dev/mcp`，或 `gemini extensions install https://github.com/kenblack322/ai-site-check` |
| Codex CLI | `codex mcp add ai-site-check --url https://misharin.dev/mcp` |
| Cline | `{"mcpServers":{"ai-site-check":{"type":"streamableHttp","url":"https://misharin.dev/mcp"}}}` |
| 任意客户端，本地 | `npx -y ai-site-check mcp` |

ChatGPT、Windsurf、Zed、Goose、LM Studio、Continue、JetBrains 等更多客户端的步骤：https://misharin.dev/tools/install-mcp

## 能发现什么

让 AI 构建的网站流失客户或显得没做完的问题：

- **后端离线**：网站背后的 Supabase 项目已暂停或被删除，网站虽然还能打开，但注册和表单都会失败。
- **什么都不发送的表单**：表单显示“Thanks, we'll be in touch”，但网站里没有任何把数据发送出去的代码。
- **暴露的密钥**：Stripe、OpenAI、Anthropic、Resend、Supabase service_role 等密钥被发送到了浏览器。
- **构建器遗留物**：构建器留下的默认标题、favicon、社交图片和 X 账号，占位文本，noindex，缺失的 meta 和 sitemap。
- **同意与统计**：没有 cookie 横幅的跟踪器，在用户同意之前就触发的跟踪（在真实浏览器中测试，识别 Google Consent Mode），重复安装两次的 Google Analytics，没有 dataLayer 的 GTM。
- **结构化数据**：无效的 JSON-LD，Google 对各类型要求的字段缺失，非 ISO 格式的日期，页面上不可见的 FAQ schema。
- **图片**：体积过大的文件，应该用 WebP 的 JPG/PNG，远大于显示尺寸的图片，没有 srcset，没有懒加载，首屏大图被设为懒加载。
- **无障碍与标记**：键盘陷阱和不可见的焦点（通过按 Tab 测试），重复的 id，阻塞渲染的脚本，Webflow 默认的表单提示信息。
- **AI 可见性**：robots.txt 屏蔽了 AI 搜索机器人，缺失或有问题的 llms.txt（不是链接的列表项、没有描述的链接、超过 80 个链接、无法响应 GET 的链接页面），针对 AI 助手的隐藏指令（提示词注入），没有日期或作者的文章，没有 sameAs 资料，没有 RSS 的博客，关键词堆砌。
- **回答就绪度**（建议项，仅限内容页）：以问句形式表述的 H2/H3 标题占比，问句标题后面没有紧跟简短的直接回答，更新日期只在 JSON-LD 中而页面上看不到，没有列表或表格的长页面。
- **仅完整扫描**：在真实浏览器中扫描所有页面，375px 移动端布局，失效的链接和按钮，无障碍（axe），速度。

每个问题都附带一段可以直接粘贴到构建器中的提示词。只读：不会向网站提交任何内容，遵守 robots.txt。

## 使用

```bash
npx ai-site-check yoursite.com            # full browser scan, HTML report saved locally
npx ai-site-check yoursite.com --quick    # quick check, no browser
npx ai-site-check yoursite.com --json
```

完整扫描需要先安装一次无头浏览器：`npx playwright install chromium-headless-shell`。没有它时你会得到快速检查的结果。

**受保护的预览或预发布环境。** 用 `--header "Name: value"`（可重复）发送额外的请求头，或者更适合密钥的方式：使用 `AI_SITE_CHECK_HEADERS` 环境变量，每行一个 `Name: value`，这样值不会留在 shell 历史中：

```bash
AI_SITE_CHECK_HEADERS="x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
  npx ai-site-check https://my-branch-myteam.vercel.app
npx ai-site-check https://staging.example.com --header "Authorization: Basic $STAGING_BASIC"
```

请求头只发送到你所检查 URL 的源（协议、主机和端口）：首页、robots.txt、sitemap、网站自身的 JS 包，以及浏览器发往该源的请求。第三方主机、CDN、Supabase 和 DNS 查询、指向其他源的重定向，以及 misharin.dev 上的托管服务器都不会收到它们。输出、JSON 和 HTML 报告只显示请求头的名称，从不显示值。请求头名称必须是有效的 HTTP token，包含换行的值会被拒绝。

## 在 Claude 中使用

**Claude Code 插件**（MCP 服务器加上一个 skill，用来检查你的网站并在你的代码中修复问题）：

```
/plugin install site-check --marketplace kenblack322/ai-site-check
```

然后直接提问：*"check mysite.com before launch"*、*"why do my Lovable form submissions not arrive?"*、*"audit the SEO and schema of this page and fix it"*。

**Claude Desktop 扩展**：从 [最新发布](https://github.com/kenblack322/ai-site-check/releases/latest) 下载 `ai-site-check-<version>.mcpb` 并双击打开。不需要配置文件。

**Claude.ai 和其他 MCP 客户端**：添加远程服务器 `https://misharin.dev/mcp`。

## MCP

远程，无需安装（Claude Code）：

```bash
claude mcp add --transport http site-check https://misharin.dev/mcp
```

本地（Claude Code、Cursor、Claude Desktop）：

```json
{ "mcpServers": { "site-check": { "command": "npx", "args": ["-y", "ai-site-check", "mcp"] } } }
```

### MCP 工具

托管在 `https://misharin.dev/mcp` 的服务器有 14 个工具。本地服务器有 15 个：同样的 14 个，外加 `scan_site_full`。全部都是只读的。

| 工具 | 作用 | 网页版 |
| --- | --- | --- |
| `check_site` | 在上线前检查网站：给出 0 到 100 的评分和问题列表，每个问题都附带一段给构建器用的修复提示词 | [免费的上线前网站检查](https://misharin.dev/tools/site-check) |
| `scan_site_full` | 仅本地服务器。在真实浏览器中完整扫描所有页面：移动端布局、失效的链接和按钮、无障碍（axe）、速度。未安装浏览器时退回到快速检查 | 无，在你的机器上运行 |
| `check_meta` | 检查单个页面的 SEO meta 标签、Open Graph 和 Twitter card | [Open Graph 和 meta 标签测试器](https://misharin.dev/tools/og-preview) |
| `generate_schema` | 生成 JSON-LD schema 标记，可粘贴到 Webflow 或任何网站的 head 中 | [JSON-LD schema 生成器](https://misharin.dev/tools/schema-generator) |
| `webflow_limits` | 查询各套餐的 Webflow CMS 限制和其他 Webflow 限制，每条都附有官方来源 | [各套餐的 Webflow 限制](https://misharin.dev/webflow/limits) |
| `ai_crawlers` | 显示 GPTBot、ClaudeBot、PerplexityBot 和其他 AI 机器人是否可以抓取某个网站 | [AI 爬虫检查器](https://misharin.dev/tools/ai-crawler-checker) |
| `llms_txt` | 按照 llmstxt.org 格式校验网站的 llms.txt | [llms.txt 生成器](https://misharin.dev/tools/llms-txt-generator) |
| `check_sitemap` | 校验 XML sitemap，并抽样检查其中的 URL 是否有 404、重定向和 noindex | [XML sitemap 校验器](https://misharin.dev/tools/sitemap-validator) |
| `llms_full` | 根据网站 sitemap 中的页面生成 llms-full.txt | [llms-full.txt 生成器](https://misharin.dev/tools/llms-full-txt-generator) |
| `detect_builder` | 判断网站是用哪种建站工具、CMS 或框架构建的，并给出证据 | [网站构建工具检测器](https://misharin.dev/tools/website-builder-detector) |
| `supabase_status` | 测试网站背后的 Supabase 项目是否已暂停或被删除 | [Supabase 暂停项目检查器](https://misharin.dev/tools/supabase-project-checker) |
| `security_check` | 被动安全检查：子域名接管、暴露的密钥、可读取的 .git 和 .env 文件、source map | [网站安全检查](https://misharin.dev/tools/security-check) |
| `compare_sites` | 用同样的被动检查并排比较两个网站 | [比较两个网站](https://misharin.dev/tools/compare-sites) |
| `webflow_redirects_validate` | 在导入前校验 Webflow 301 重定向 CSV，并返回一份干净的 CSV | [Webflow 301 重定向 CSV 生成器](https://misharin.dev/tools/webflow-redirects) |
| `check_cms_csv` | 在导入之前找出 Webflow CMS CSV 的导入错误 | [Webflow CMS CSV 导入检查器](https://misharin.dev/tools/webflow-cms-csv-validator) |

### Webflow 工具

有三个工具专为 Webflow 工作而设计。它们接收粘贴的文本，因此在无法读取文件的聊天客户端中也能使用。

- **`webflow_redirects_validate`**：在 Webflow 重定向导入之前校验新旧 URL 对。找出循环、链式重定向（默认会展平）、重复的源、源为 `/`、外部目标、源中的查询字符串和末尾斜杠，还可以标记仍然存在于 sitemap 中的旧路径。返回带行号的问题列表，以及一份可直接用于 Webflow 重定向导入的 CSV。示例提示词：*"Validate these 301 redirects for a Webflow import and give me the CSV: /old-blog/post-1 to /blog/post-1, /about-us to /about"*。网页版：[Webflow 301 重定向 CSV 生成器](https://misharin.dev/tools/webflow-redirects)。
- **`check_cms_csv`**：在 Webflow CMS 导入之前检查 CSV：缺少 Name、无效或重复的 slug、列数不齐的行、重复的表头、编码损坏，switch、日期、颜色、数字、邮箱、链接和选项的格式，Webflow 会去掉的富文本标签，以及条目、字段和引用的套餐限制。示例提示词：*"Check this CSV for Webflow CMS import errors against the Starter plan limits"*，后面附上 CSV。网页版：[Webflow CMS CSV 导入检查器](https://misharin.dev/tools/webflow-cms-csv-validator)。
- **`webflow_limits`**：按关键词和套餐查询 Webflow 限制（CMS 条目、集合、字段、语言区域、Data API 速率限制、自定义代码和上传大小），每条都附有官方来源 URL 和核对日期。示例提示词：*"How many CMS items and collections does each Webflow plan allow?"*。网页版：[各套餐的 Webflow 限制](https://misharin.dev/webflow/limits)。

重定向和 CSV 输入只在本次调用的内存中处理，不会被存储。

### 本地服务器如何工作

本地服务器列出与托管服务器相同的 14 个工具，外加 `scan_site_full`（共 15 个）；工具列表内置在包中（`src/remote-tools.json`，通过 `node scripts/sync-remote-tools.mjs` 刷新），因此 `tools/list` 可以离线使用。`check_site` 和 `scan_site_full` 在你的机器上运行。其他所有工具都会转发到 https://misharin.dev/mcp，需要联网；只会发送你传入的工具参数（一个 URL、一份 CSV、一组重定向）。

MCP 工具不接受自定义请求头，MCP 服务器也会忽略 `AI_SITE_CHECK_HEADERS`，因此绕过密钥和密码永远不会经过模型的上下文。请改用 CLI 或 GitHub Action 检查受保护的预览。

## 在线版

- 网页版：https://misharin.dev/tools/site-check
- 给 AI 助手的纯文本版：https://misharin.dev/check/yoursite.com

## 隐私

在你的机器上运行。扫描是被动的：它像访客一样加载公开页面，遵守 robots.txt，从不提交表单。

全部的出站请求如下：

- 你要求检查的网站：它的公开页面、robots.txt、sitemap、llms.txt（以及其中最多 20 个指向同一网站的链接，每个一次 GET）和它自己的 JavaScript。
- 通过 HTTPS 向 Cloudflare 公共解析器（`cloudflare-dns.com`）进行 DNS 查询，查询被检查的主机名以及在其代码中发现的任何 Supabase 项目主机，用来区分仍在运行的后端和已删除的后端。只发送该主机名。
- 在本地 MCP 服务器中，除 `check_site` 和 `scan_site_full` 之外的所有工具都会连同你传入的参数（一个 URL、一份 CSV、一组重定向）转发到托管服务器 `https://misharin.dev/mcp`。

不会读取本地文件、环境变量或密钥，也不会向任何地方发送使用数据或遥测。

如果它帮你避免了一次糟糕的上线，点个 star 可以帮助更多人发现它。

MIT。由 [Iurii Misharin](https://misharin.dev/) 制作。

## 开发

```bash
npm install
npx playwright install chromium-headless-shell
npm test   # quick check + full scanner against local fixture sites
```

主动的表单测试只针对本地 fixture（`fixture/server.mjs`）运行；在真实网站上，扫描器是被动的，从不提交表单。

一致性测试套件：[conformance/](conformance/README.md)

## GitHub Action

在合并之前就对预览部署运行检查，而不只是检查生产环境。检查会把评分写入 job summary，并在出现高严重性问题时让构建失败。

```yaml
- uses: kenblack322/ai-site-check@v1
  with:
    url: https://your-preview-or-prod-url.com
    # mode: quick            quick (default) or full (headless browser, slower)
    # fail-on: high          none | high (critical and high) | medium
    # ignore: noindex        finding ids left out of the gate and the counts (score unchanged)
    # wait-seconds: '60'     wait for a fresh deployment to answer, 0 (default) means no wait
    # comment: 'true'        sticky PR comment, needs permissions: pull-requests: write
    # headers: |             extra request headers for a protected preview, one "Name: value" per line,
    #   x-vercel-protection-bypass: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}
```

`url` 接受任意表达式，因此来自前一步骤或事件 payload 的 URL 都可以使用。输出：`score`、`issues-count`、`high-count`、`report-path`（完整模式）。要保留完整扫描生成的 HTML 报告，请添加一个后续步骤：

```yaml
- id: check
  uses: kenblack322/ai-site-check@v1
  with: { url: https://your-site.com, mode: full }
- uses: actions/upload-artifact@v4
  if: always() && steps.check.outputs.report-path != ''
  with: { name: site-check-report, path: '${{ steps.check.outputs.report-path }}' }
```

## 上线前检查预览部署

在较大的项目中，你要测试的是即将上线的构建，而不是大家已经看到的那个版本。把检查指向预览或预发布 URL，并让它阻止合并。

**Vercel 预览。** Vercel 会为每次部署向 GitHub 发布 deployment status。下面的配置会在预览就绪时运行检查，并在出现 critical 和 high 问题时失败：

```yaml
name: site-check-preview
on:
  deployment_status:
permissions:
  contents: read
jobs:
  check:
    if: github.event.deployment_status.state == 'success' && startsWith(github.event.deployment_status.environment, 'Preview')
    runs-on: ubuntu-latest
    steps:
      - uses: kenblack322/ai-site-check@v1
        with:
          url: ${{ github.event.deployment_status.environment_url || github.event.deployment_status.target_url }}
          fail-on: high
          wait-seconds: '60'
          ignore: noindex,sitemap-foreign-host,canonical-foreign
          # only needed with Deployment Protection on previews, see "Protected previews" below
          headers: |
            x-vercel-protection-bypass: ${{ secrets.VERCEL_AUTOMATION_BYPASS_SECRET }}
            x-vercel-set-bypass-cookie: true
```

Vercel 还会发送 `repository_dispatch` 事件（`vercel.deployment.success`，URL 在 `github.event.client_payload.url` 中）。这种写法见 [examples/check-on-deploy.yml](examples/check-on-deploy.yml)。

**Netlify、Cloudflare Pages 和其他托管平台。** 只要托管平台向 GitHub 发布 deployment status（它们会出现在仓库的 Deployments 页面上），同样的 `deployment_status` 工作流就能使用。Netlify 和 Cloudflare Pages 的文档描述的是 commit status 和 check run，所以如果那里什么都没有出现，就在工作流中部署预览并传入它的 URL：[examples/check-netlify-cloudflare.yml](examples/check-netlify-cloudflare.yml)。

**任意预发布 URL。** 推送到 staging 分支，或在 Actions 标签页中手动运行：

```yaml
on:
  push:
    branches: [staging]
  workflow_dispatch:
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: kenblack322/ai-site-check@v1
        with: { url: https://staging.example.com, mode: full }
```

完整文件：[examples/check-staging.yml](examples/check-staging.yml)。按计划检查生产环境：[examples/weekly-production.yml](examples/weekly-production.yml)。

**本地。**

```bash
npx ai-site-check https://my-branch-myteam.vercel.app
```

**在预览中可以忽略什么。** 预览本来就应该不被搜索引擎收录，所以有些发现项在预览中是正确的，只在生产环境中才是错误的：

| 发现项 id | 为什么会出现在预览中 |
| --- | --- |
| `noindex` | Vercel 会给预览部署添加 `X-Robots-Tag: noindex`。许多托管平台和预发布环境也会这样做。 |
| `sitemap-foreign-host` | sitemap 列出的是生产域名，而不是预览主机。 |
| `canonical-foreign` | canonical 标签指向生产域名（完整模式）。 |

把它们传给 `ignore`。检查生产环境时不要使用 `ignore`，因为在生产环境中 `noindex` 是真正的上线阻碍。

**受保护的预览。** Vercel Deployment Protection、密码保护或访问网关会让预览返回 401 或 403，检查会报告网站宕机（job summary 会说明该 URL 要求登录）。请在 `headers` 输入中传入凭据：

- **Vercel Deployment Protection。** 在 Vercel 项目中打开 Deployment Protection，并在 Protection Bypass for Automation 下创建一个密钥（Vercel 会以 `VERCEL_AUTOMATION_BYPASS_SECRET` 的形式把它提供给部署）。把同样的值保存为名为 `VERCEL_AUTOMATION_BYPASS_SECRET` 的 GitHub Actions secret，并像上面的工作流那样通过 `x-vercel-protection-bypass` 请求头发送。`x-vercel-set-bypass-cookie: true` 是可选的：这样 Vercel 还会设置一个绕过 cookie，有助于完整浏览器扫描处理同源重定向。
- **Basic auth。** 把整个请求头的值存为 secret，例如 `Basic dXNlcjpwYXNz`（`user:password` 的 base64），并传入 `Authorization: ${{ secrets.STAGING_BASIC_AUTH }}`。
- **令牌请求头**（Cloudflare Access 服务令牌、自定义网关）：`CF-Access-Client-Id: ${{ secrets.CF_ACCESS_CLIENT_ID }}` 和 `CF-Access-Client-Secret: ${{ secrets.CF_ACCESS_CLIENT_SECRET }}`，每行一个。

Action 通过 `AI_SITE_CHECK_HEADERS` 环境变量把请求头交给 CLI，从不放在命令行上，GitHub 也会在日志中屏蔽 secret。请求头只发送到 `url` 的源，从不发送到其他主机，summary、PR 评论和报告中只显示请求头的名称。不需要密钥的其他做法：把预览域名加入 Vercel Deployment Protection Exceptions，或者检查一个没有保护的预发布域名。
