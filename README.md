# Echo Studio · AI 角色与互动叙事工作台

一个能本地运行的全栈 Demo。用原创科幻故事《零号回声》演示从编辑 AI 角色、试玩剧情和排查 Agent 行为，到发布作品、进入玩家页面的完整流程。

## 实际演示

![Echo Studio 创作者工作台截图，左侧是角色档案，右侧是林遥的试玩对话](docs/studio.png)

![浏览器实录，先尝试开门被拦截，扫描信号后开门成功，最后进入已发布的英文玩家版本](docs/walkthrough.gif)

## 这是什么岗位

这是面向 AI 伴侣产品的资深全栈岗位，工作重心是创作者编辑器。从招聘描述看，工程师需要把角色、场景和互动规则做成可编辑的产品，同时负责支撑这些体验的 Agent 后端。

| 工作内容 | Demo 中的对应功能 |
| --- | --- |
| 创作者编辑器 | 编辑角色身份、人设、开场白、场景和建议行动，切换中英文内容 |
| Agent Harness | 组装上下文、解析模型或规则引擎的行动、校验工具权限和剧情条件、提交对话与状态 |
| 互动叙事运行时 | 扫描信号取得线索，再开启气闸进入新场景，信任值从 30 增加到 45 |
| 发布与玩家体验 | 保存有版本号的草稿，发布一个独立快照，从发现页进入玩家页面 |

## 本地运行

需要 Node.js 20 或更新版本。项目使用 Node.js 标准库与原生 HTML、CSS、JavaScript，无需安装第三方依赖。

```bash
npm start
```

在浏览器打开 [本地工作台](http://127.0.0.1:4173/)。默认使用规则演示引擎，完整流程可以离线运行，数据保存在 `.data/studio.json`。

1. 在「角色设定」修改开场白并保存。可以在右上角切到 English 编辑另一套内容。
2. 在试玩面板先点「试着打开气闸」，切到「运行轨迹」会看到权限检查拦截了这次行动。
3. 回到「互动对话」，先点「扫描这段信号」再开启气闸。场景切换到下层气闸，信任值变为 45。
4. 在「Agent 配置」关闭扫描权限。用试玩标题右边的按钮重开会话，再触发扫描，即可看到 `tool_disabled`。重开会话时会读取当前编辑内容和权限。
5. 点击「发布作品」，打开「发现作品」进入玩家视角。之后修改并保存草稿，已发布版本会继续提供原来的内容，直到下一次发布。

## 运行机制

- [前端工作台](public/app.js)负责编辑、会话预览、运行轨迹、发布和玩家页面。内容有两种语言，工作台界面使用简体中文。
- [API](server/index.js)通过草稿版本号检查并发写入。试玩会话保存创建时的草稿内容，玩家会话读取发布快照。回合序号协调并发，最近一次回合可以用同一个回合 ID 重试。
- [Agent Harness](server/agent.js)将当前剧情、工具权限和最近 12 条消息传给模型。工具调用由服务端执行，扫描条件满足后才能开启气闸。模型响应失败时，回合和剧情状态保持原样。
- [文件存储](server/store.js)串行处理写入，通过临时文件和重命名提交更新。Demo 面向单人、本地、单进程使用。

### 可选模型模式

配置一个兼容 Chat Completions JSON 输出的接口。将环境变量传给启动进程，密钥只由服务端读取。

```bash
export LLM_URL='https://your-provider.example/v1/chat/completions'
export LLM_MODEL='your-model'
read -rs LLM_API_KEY
export LLM_API_KEY
npm start
```

`LLM_URL` 和 `LLM_MODEL` 都设置后，会话才会使用模型。模型会读取编辑器中的角色设定，并返回 `{"tool":"scan_signal","reply":""}` 或 `{"tool":null,"reply":"角色台词"}`，由后端校验。工具结果使用剧情中的固定台词。浏览器实录使用默认离线引擎，该模式按预设规则回复。

## 验证

运行 `npm test`，覆盖剧情条件、关闭工具后的行为，以及模型返回无效行动时的回合恢复。模型接口测试使用模拟响应。

## 美术

[角色与场景图](public/assets/signal-station.webp)使用内置 ImageGen 生成。提示词如下。

> Use case: stylized-concept. Asset type: original raster backdrop for a sci-fi character editor demo. Wide cinematic 3:2 landscape. Grounded realistic digital concept art with film grain, a solitary young adult East Asian woman radio operator, short black windswept bob, dark teal insulated field jacket with a raised hood behind her neck and a subtle earpiece, face three-quarter toward viewer. Frame bust and head slightly RIGHT of center (centered around 62% width, head centered vertically at 34%); left half is stormy deep teal coastal ocean, with a very small distant cyan-lit signal tower on a rugged dark islet. Fine sea spray, fog, dramatic low-key lighting with cyan rim light and a small trace of warm amber in the distance. Desaturated nearly-black blue-green palette with atmospheric emerald glow; natural face detail. Feels like a premium original indie science-fiction game. Strong clear silhouette; scenery readable with dark gradient overlay. No text, typography, watermark, borders, or interface.
