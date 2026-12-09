# 百度 Sitemap 提交与发版后推送说明

域名：`https://hxgc.cc`  
Sitemap：`https://hxgc.cc/sitemap.xml`（构建时来自 `admin-app/public/sitemap.xml`）

---

## 一、首次配置（只需做一次）

### 1. 验证站点
1. 打开 [百度搜索资源平台](https://ziyuan.baidu.com/)
2. 添加站点 `https://hxgc.cc`（建议同时添加 `www` 若启用）
3. 使用 HTML 标签验证（已写入 `index.html` 的 `baidu-site-verification`）
4. **发版上线后**再点「验证」；验证成功后勿删除该 meta

### 2. 提交 Sitemap
1. 资源提交 → sitemap → 添加新数据
2. 填写：`https://hxgc.cc/sitemap.xml`
3. 提交后状态变为「成功」即可（首次抓取可能要几天）

### 3. 开通 API 主动推送
1. 普通收录 → API 提交
2. 复制 **推送接口** 里的 `token`
3. 本机保存（勿提交到 git）：

```powershell
# 当前用户长期环境变量（推荐）
[System.Environment]::SetEnvironmentVariable("BAIDU_PUSH_TOKEN", "你的token", "User")
```

或仅当前终端：

```powershell
$env:BAIDU_PUSH_TOKEN = "你的token"
```

---

## 二、每次官网发版后（推荐流程）

```text
改官网 / SEO → npm run build:admin → 部署到服务器 → 确认 sitemap 可访问 → 跑推送脚本
```

### 1. 确认线上文件

浏览器或命令行：

```powershell
Invoke-WebRequest https://hxgc.cc/sitemap.xml -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest https://hxgc.cc/robots.txt -UseBasicParsing | Select-Object StatusCode
```

打开 https://hxgc.cc 查看源码，确认仍有：

```html
<meta name="baidu-site-verification" content="codeva-Zh0VS3UFjo" />
```

### 2. 执行推送脚本

**A. 腾讯云 / OpenCloudOS 等 Linux 服务器（推荐）**

把 `admin-app/scripts/baidu-sitemap-push.sh` 上传到服务器后：

```bash
# 把引号里的内容换成百度「API 提交」页面的真实 token（不要用说明文字）
export BAIDU_PUSH_TOKEN="粘贴真实token"

# 若脚本在当前目录：
chmod +x baidu-sitemap-push.sh
bash baidu-sitemap-push.sh
```

没有脚本时，可直接用一条 curl（同样先 export token）：

```bash
export BAIDU_PUSH_TOKEN="粘贴真实token"

curl -sS -X POST \
  "http://data.zz.baidu.com/urls?site=https://hxgc.cc&token=${BAIDU_PUSH_TOKEN}" \
  -H "Content-Type: text/plain" \
  --data-binary $'https://hxgc.cc/\nhttps://hxgc.cc/about\nhttps://hxgc.cc/products\nhttps://hxgc.cc/process\nhttps://hxgc.cc/compliance\nhttps://hxgc.cc/news\nhttps://hxgc.cc/contact\nhttps://hxgc.cc/inquiry\n'
```

**B. 本机 Windows（PowerShell）**

```powershell
$env:BAIDU_PUSH_TOKEN = "粘贴真实token"
cd d:\porject\Zt_dismantling\admin-app\scripts
.\baidu-sitemap-push.ps1
```

成功时会打印类似：

```json
{"remain":xx,"success":8}
```

说明：
- `success`：本次推送成功的 URL 数
- `remain`：当日剩余配额（免费站配额有限，发版推一次即可）
- Linux 上不要用 `$env:...` / `.\xxx.ps1`，那是 Windows PowerShell 语法

### 3. 平台手工补推（可选）
若 API 配额用尽，可在「普通收录 → 手动提交」粘贴首页等重要链接：

```
https://hxgc.cc/
https://hxgc.cc/about
https://hxgc.cc/products
https://hxgc.cc/contact
https://hxgc.cc/news
```

---

## 三、和打包脚本联动（可选）

在 `deploy` 发版成功后追加一步，例如 `install-and-start.ps1` 末尾或运维手工执行：

```powershell
$push = Join-Path $PSScriptRoot "..\admin-app\scripts\baidu-sitemap-push.ps1"
if (Test-Path $push) {
  & $push
}
```

注意：服务器上需已配置 `BAIDU_PUSH_TOKEN`；无 token 时脚本会跳过推送并提示，不会中断发版。

---

## 四、常见问题

| 现象 | 处理 |
|------|------|
| 验证失败 | 先发版再验证；确认访问的是 https://hxgc.cc 而非内网 IP |
| sitemap 抓取失败 | 查 nginx 是否把 `sitemap.xml` 指到 frontend 根目录；勿被 SPA 回退成 index.html |
| API 返回 site not verify | 站点未验证或 site 参数必须与平台登记一致（含 https） |
| 推送成功但不收录 | 正常；百度还看内容质量与外链。配合 `docs/seo/百度资讯文案.md` 持续发布 |
| robots 拦截 | 确认 `robots.txt` 允许百度蜘蛛抓取 `/`，勿 Disallow 全站 |

### Nginx 注意（SPA）

`try_files $uri $uri/ /index.html` 时，真实文件优先。只要部署目录里有 `sitemap.xml`、`robots.txt`，就不会被回退成首页。发版后务必确认：

```text
DEPLOY_ROOT/frontend/sitemap.xml
DEPLOY_ROOT/frontend/robots.txt
```

---

## 五、内容运营提醒

技术提交只解决「被发现」；排名仍依赖：
- 标题/正文含「临汾报废车厂」等词（已做站内 SEO）
- 百度地图门店认领
- 定期发资讯（见同目录 `百度资讯文案.md`）
