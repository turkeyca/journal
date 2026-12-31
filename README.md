# 每日记

一个部署在 GitHub Pages 上的极简个人日志：记录每日待办、今日完成与个人心得。数据以 JSON 文件保存在仓库里，页面通过 GitHub Contents API 写回，不需要服务器。

## 一、部署（约 5 分钟）

1. 在 GitHub 新建仓库，例如 `journal`（公开仓库才能用免费 Pages）。
2. 把本目录所有文件推到该仓库的 `main` 分支：

   ```bash
   git init
   git add .
   git commit -m "init journal"
   git branch -M main
   git remote add origin https://github.com/turkeyca/journal.git
   git push -u origin main
   ```

3. 仓库 Settings → Pages → Source 选 `Deploy from a branch`，分支 `main`、目录 `/ (root)`，保存。
4. 等 1 分钟左右，访问 `https://turkeyca.github.io/journal/`。

> 想放在现有 `turkeyca.github.io` 站点里？把本目录内容复制到那个仓库的子目录（如 `journal/`），然后修改 `config.js` 的 `repo`、`branch`、`dataPath`（例如 `dataPath: 'journal/data'`）。

## 二、配置 Token（让网页可以保存）

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token。
2. Repository access 选 **Only select repositories**，只选这个仓库。
3. Permissions → Repository permissions → **Contents: Read and write**（Metadata 会自动带 Read）。
4. 生成后复制 token。
5. 打开网站，点右上角 ⚙，粘贴 token，点「测试并保存」。

Token 只存在当前浏览器的 localStorage 里；换浏览器或设备需要重新填。不填 token 时，站点仍可浏览，修改只保存在本机浏览器。

## 三、日常使用

- 顶部切换日期，或用右侧**日历**选择任意一天（有记录的日期带圆点）。日历顶部可直接选年份、月份，也可在输入框输入 `2026-12`、`2026年12月` 或只输年份跳转；时间线也可点击跳转。
- 待办：输入后回车；点方框标记完成；悬停出现 × 可删除。
- 今日完成：记录今天实际完成的事。
- 今日心得：支持记录多条。底部输入句子，从下拉框选一个标签，按 Enter 或点「添加」；每条可单独改标签/内容、删除。标签修改立即保存；内容编辑失焦或 `Ctrl/Cmd + S` 保存。
- 预设标签在 `config.js` 的 `tags` 里配置（默认 `心得 / 铭言 / 摘抄 / 灵感`），第一个为新增时的默认标签；历史上自建的非预设标签也会保留在下拉里。
- 左侧「铭言」：只随机轮播标签为**铭言**的句子（由 `config.js` 的 `quoteTag` 控制），自动轮播，可点「换一句」，点击句子会跳到对应日期。
- 左侧「铭言」右上角的「句子墙 →」进入句子墙页面：所有句子以卡片墙陈列，每页 9 句，支持上/下一页、键盘 ← → 和手机左右滑动，翻页带翻转效果；顶部可切换「全部 / 铭言」，点击任意卡片可回到它所属的日期。
- 左侧「铭言」下方的「访谈记录」卡片显示最近 3 条访谈，点「全部 →」进入访谈列表页。
- 访谈列表页（`interviews.html`）：点「＋ 新增访谈」填写访谈人姓名、时间、工作/职业、公司/机构、主题、访谈内容；点击列表项进入详情页。
- 访谈详情页（`interview.html?id=...`）：展示全部字段与内容，支持编辑和删除。
- 每次修改都会自动提交到仓库，Git 历史就是修改记录。

## 四、数据格式

`data/index.json` 是日期索引；`data/YYYY-MM-DD.json` 是一天的记录：

```json
{
  "date": "2026-12-31",
  "todos": [{ "text": "写周报", "done": true }],
  "done": ["完成了周报初稿"],
  "notes": [
    { "text": "知行合一", "tag": "金句" },
    { "text": "今天最大的感受是……", "tag": "" }
  ]
}
```

旧版的单条 `"note": "..."` 字段仍会被自动读取并转换成 `notes` 数组。

访谈记录保存在 `data/interviews.json`：

```json
{
  "interviews": [
    {
      "id": "abc123",
      "name": "张三",
      "time": "2026-12-31T14:30",
      "work": "产品经理",
      "company": "某某科技",
      "topic": "聊产品方法论",
      "content": "要点一\n要点二",
      "createdAt": "2026-12-31T04:39:31.820Z"
    }
  ]
}
```

## 五、安全提示

- 不要在公共电脑上保存 token；用完可在 GitHub 上随时吊销。
- token 只授权这一个仓库，风险可控。
- 本站是纯静态页面，没有服务器；所有读写都直接走 GitHub API。
