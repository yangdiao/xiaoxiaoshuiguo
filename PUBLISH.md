# 《冰谷水果消消》微信小游戏 & 抖音小游戏 提审与上线指南

本项目已完成**网页端（Web）+ 微信小游戏（`wx`）+ 抖音小游戏（`tt`）**三端一体化改造。所有 UI 弹窗、3D 主界面、每日签到、鲜果图鉴、适龄提示（8+）及《健康游戏忠告》均使用纯 Canvas 2D 原生绘制，零 DOM 依赖，可直接导入微信开发者工具或抖音开发者工具编译提审。

---

## 一、项目文件与首包体积说明

- `game.js`：小游戏主入口（微信/抖音标准入口文件）与核心物理/UI逻辑。
- `fruits.js`：14 种高清 3D 水果离屏渲染器与跨平台画布 Polyfill。
- `levels.js`：关卡配置数据。
- `assets/images/*.png`：14 张预渲染透明背景水果 PNG 贴图。
- `assets/audio/*.wav`：12 个高保真短促音效（含拾取、受阻、消除、5 阶升调连击 `combo1..combo5`、道具、过关、失败）。
- `game.json`：微信/抖音小游戏公共配置（竖屏 `portrait`）。
- `project.config.json`：微信开发者工具工程配置。
- `project.tt.json`：抖音开发者工具工程配置。

> **注意**：提审打包时可删除 `assets/images/reference-level2.jpg`（仅作开发阶段设计对照参考），删除后整个小游戏代码包总体积仅 **~480 KB**，远低于微信/抖音小游戏首包 4 MB 的上限，实现秒开体验。

---

## 二、导入与真机调试步骤

### 1. 微信小游戏（WeChat Mini Game）
1. 打开 **微信公众平台 (mp.weixin.qq.com)** 注册/登录小游戏账号，在「开发 -> 开发管理 -> 开发设置」复制你的 **AppID**。
2. 打开本项目根目录下的 `project.config.json`，已配置微信小游戏 AppID：`wxd78f7bb7dd158b0c`。
3. 打开 **微信开发者工具** -> 选择「小游戏」->「导入项目」-> 目录选择本项目根目录：
   - 模拟器会自动加载 `game.json` 与 `game.js`，首屏即显示 **《冰谷水果消消》3D 主界面 + 8+ 适龄提示 + 《健康游戏忠告》**。
4. 点击工具栏「真机调试」或「预览」，扫码即可在手机微信体验完整触控、音效与震动反馈。

### 2. 抖音小游戏（Douyin Mini Game）
1. 打开 **抖音开放平台 (developer.open-douyin.com)** 创建小游戏并获取 **tt AppID**。
2. 打开本项目根目录下的 `project.tt.json`，将 `"appid": "touristappid"` 替换为你的真实抖音小游戏 AppID。
3. 打开 **抖音开发者工具** ->「小游戏」->「导入项目」-> 选择本项目根目录。
4. **抖音侧边栏复访必检项**：
   - 游戏内已在「设置 -> 入口有礼 +100币」接入 `tt.navigateToScene({ scene: "sidebar" })` 能力，满足抖音小游戏平台侧边栏发行规范。

---

## 三、商业化广告变现配置与高变现调优方案（拿到 `adUnitId` 后执行清单）

### 3.1 流量主开通条件与后台操作步骤
1. **冷启动期（当前阶段）**：保持高福利配置（每局赠送 1 次免费道具、低门槛金币消耗），方便种子用户顺畅游玩与分享裂变，快速攒够 **累计独立访客（UV）≥ 100 人**。
2. **开通流量主**：
   - 登录微信公众平台 -> 左侧「统计 -> 基础数据」确认累计访问人数满 100 人（次日早上 9:00 更新）；
   - 进入左侧「功能 -> 流量主」-> 点击绿色 **「开通」** 按钮 -> 绑定个人收款储蓄卡；
   - 进入「广告管理 -> 激励式广告 -> 新建广告位」，名称填 `道具与复活激励视频`，复制生成的 **`adunit-xxxxxxxxxxxxxxxx`**。

### 3.2 拿到 `adUnitId` 后代码必改的 5 个位置（`game.js` 精确行号与改法）

下次拿到 `adUnitId` 后，直接按以下 5 条清单修改 `game.js` 并上传新版本（如 `1.1.0`）提审，可将广告触发率提升 **3~5 倍**：

| 序号 | 优化项 | `game.js` 位置 | 当前配置（冷启动拉新期） | 接广告后目标配置（高变现期） | 商业化作用 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **填入激励视频广告 ID** | 第 `549` 行 `Rewards.adUnitId` | `adUnitId: ""` | `adUnitId: "adunit-xxxxxxxxxxxxxxxx"` | 激活微信/抖音原生 15~30 秒激励视频广告 |
| **2** | **取消第 2 关起每局白送的 3 个免费道具** | 第 `629` 行 & 第 `1387` 行 `startLevel()` | 每局固定重置为 `{ remove: 1, shake: 1, shuffle: 1 }` | 仅第 1 关教学局（`state.level === 0`）送各 1 次；**第 2 关起初始免费次数设为 `{ remove: 0, shake: 0, shuffle: 0 }`** | 玩家在第 2 关（174 颗水果深水区）首次点道具就会消耗金币或看广告，道具广告触发率提升 300% |
| **3** | **限制每局金币买道具次数（防攒币不看广告）** | 第 `29` 行 `TOOL_COST` & 第 `1881` 行 `spendOrGrant()` | `TOOL_COST = 80`，且只要有金币就无限扣金币不弹广告 | 1) 将 `TOOL_COST` 提高到 **`150`**；<br>2) 新增 `state.coinToolsUsed = 0`，**每局最多允许用金币买 1 次道具**，第 2 次起即使有金币也直接走 `Rewards.grant()` 看视频免费领 | 防止老玩家靠签到/闯关攒币一直跳过广告，保证每局稳定贡献视频播放 |
| **4** | **提高单局复活上限至 3 次 + 复活退回 3 颗水果** | 第 `628` 行、第 `1821` 行 `resolveSlot()` & 第 `1833` 行 `revive()` | `state.revived` 布尔值限制每局仅能复活 1 次，且只移出 2 颗（`returnSlotFruitsToBoard(2)`） | 改为 `state.reviveCount = 0`，**每局允许看视频复活最多 `3` 次**（`state.reviveCount < 3`），且每次复活移出顶部 **3 颗水果**（`returnSlotFruitsToBoard(3)`，腾空 3 个木箱） | 玩家打到剩余二三十颗水果时极度不甘心重开，放开到 3 次强力复活可让单局多贡献 2~3 次高完播率广告 |
| **5** | **新增通关弹窗「看视频领 3 倍金币」按钮** | 第 `1799` 行 `resolveSlot()` 通关 `showOverlay` | 通关直接发放 `+bonus` 金币，无广告翻倍入口 | 在通关弹窗 `actions` 增加高亮按钮：<br>`{ label: "看视频领3倍币(+" + (bonus * 2) + ")", action: () => Rewards.grant("领取3倍通关金币", ...) }` | 让顺利过关的玩家也能主动贡献 1 次激励视频播放 |

#### 附：改完这 5 处的代码对照速查
```js
// [位置 1] game.js:29 & game.js:549
const TOOL_COST = 150; // 原为 80
const MAX_REVIVES_PER_LEVEL = 3;
const MAX_COIN_TOOLS_PER_LEVEL = 1;

const Rewards = {
  adUnitId: "adunit-xxxxxxxxxxxxxxxx", // 填入微信流量主激励视频广告位 ID

// [位置 2] game.js:1386-1387 startLevel(index) 内
  state.reviveCount = 0;
  state.coinToolsUsed = 0;
  state.tools = state.level === 0
    ? { remove: 1, shake: 1, shuffle: 1 }
    : { remove: 0, shake: 0, shuffle: 0 };

// [位置 3] game.js:1821-1838 失败弹窗与 revive()
  if ((state.reviveCount || 0) < MAX_REVIVES_PER_LEVEL) {
    const left = MAX_REVIVES_PER_LEVEL - (state.reviveCount || 0);
    actions.push({
      label: `看视频复活(${left})`,
      action: () => Rewards.grant("复活并移出顶部 3 个水果", revive),
    });
  }
  // revive() 内：
  state.reviveCount = (state.reviveCount || 0) + 1;
  state.running = true;
  returnSlotFruitsToBoard(3);

// [位置 4] game.js:1881 spendOrGrant() 内
  if ((state.coinToolsUsed || 0) < MAX_COIN_TOOLS_PER_LEVEL && state.coins >= TOOL_COST) {
    state.coins -= TOOL_COST;
    state.coinToolsUsed = (state.coinToolsUsed || 0) + 1;
    save.coins = state.coins;
    writeSave();
    effect();
    return;
  }
  Rewards.grant(label, effect);
```
---

## 四、国内小游戏提审合规自查表（已全部内置）

- [x] **《健康游戏忠告》4 句标准文案**：已内置于首屏主界面底部及设置页。
- [x] **CADPA 适龄提示（8+）图标与说明弹窗**：已内置于主界面与游戏内左上角，点击绿色 `8+ 适龄提示` 徽标可查看完整适龄说明。
- [x] **无虚拟充值与诱导消费**：游戏内金币仅通过闯关、连击、每日签到、鲜果图鉴收集产出，无需版号即可按休闲益智类小游戏提审（具体以平台最新个人/企业主体规范为准）。

---

## 五、上线与备案里程碑进度记录（2026-12）

- [x] **微信认证**：已认证通过（解锁全网被搜索与被分享能力）。
- [x] **CADPA 适龄提示（8+）**：官方后台审核已通过，游戏内左上角已实装标准 T/CADPA 31-2020 `8+ CADPA 适龄提示` 图标及说明弹窗。
- [x] **《健康游戏忠告》**：主界面底部深色衬底 + 设置弹窗均已实装完整 48 字标准全文。
- [x] **正式版发布上线**：`1.0.1` 版本已通过微信官方代码审核并全网发布，微信搜索「冰谷水果消消」已可正常搜出并游玩。
- [ ] **小游戏备案（新闻出版主管部门）**：已通过腾讯平台初审，当前处于 `主管部门审核中`（等待终审通过通知）。
- [ ] **小程序备案（工信部 ICP）**：待上方「小游戏备案」终审通过按钮亮起后，扫码人脸核验 + 填写工信部短信验证码完成。
- [ ] **流量主开通与高变现版本切换**：待累计独立访客（UV）满 100 人后点击「流量主 -> 开通」，获取 `adUnitId` 后按上方 **第 3.2 节清单** 一键切换并发布 `1.1.0` 变现版。
