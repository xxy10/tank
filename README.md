# 钢铁狂潮 STEEL STORM

浏览器 3D 坦克肉鸽（Survivor-like Roguelite）。驾驶主角坦克在废土防线迎击从四面八方涌来的变异怪物与失控机械：击杀掉落碎片、拾取升级、三选一构筑强化，敌潮与难度随时间持续攀升。

![engine](https://img.shields.io/badge/Three.js-0.170-5ce1ff) ![fx](https://img.shields.io/badge/postFX-UnrealBloom%2BOutputPass-ffd166) ![license](https://img.shields.io/badge/license-MIT-5dff9a)

## 玩法

- **驾驶**：WASD / 方向键（或手柄左摇杆）移动坦克，所有武器**自动索敌开火**，专注走位。
- **视角**：随时切换**战术斜视 / 垂直俯视**，切换平滑过渡并持久化记忆。
- **索敌**：炮塔与全部武器自动锁定最近的敌人（含 Boss）开火，并按目标实时移速计算提前量（边移动边打也能命中）；主炮弹带近炸引信，未直接命中或飞到尽头也会自爆造成范围伤害。
- **击杀**：怪物与机械掉落碎片，靠近自动吸取（初始仅能吸身边 1.8 米，可通过磁力吸取卡叠加扩大），累积经验升级。
- **成长**：升级所需经验随等级递增，开局极快（1 级仅需 1 点、2 级 3 点，之后平滑增长）；射速、经验获取倍率、拾取范围均有可叠加强化卡。
- **升级**：三选一强化卡（128 张基础卡 + 46 张升华卡：11 条武器线 × 5 级 + 火力/生存/机动/传说模块），支持重抽；Boss 宝箱必出稀有以上三选一。**时间越往后，史诗/传说/升华等高强度卡出现概率越高**。
- **满级升华**：任意 buff 满级（属性/特殊 3 层、武器 Lv.5）时自动与同系其他强化融合为**升华卡**（直接获得全系满级基准效果），之后升华卡会持续出现在升级选项中继续升级（最高 Lv.5）；46 条属性/武器/特殊模块升华路线各有独立效果。
- **炮弹外观联动**：获得的 buff 会实时改变炮弹外观——伤害/暴击让弹体变得更炽白更大，范围/爆炸类增大弹体与爆炸半径，燃烧→赤焰橙红、冷冻→寒冰蓝、电磁→紫电并附加拖尾粒子，武器升华后弹体更大、拖尾更强、爆炸附加光环。
- **敌潮**：42 种敌人（怪物/机械/精英/Boss），**8 大 BOSS**（铁颚、腐喉、蜂巢之主、泰坦炮、熔核霸主、雷暴引擎、噬星巨口、蜂群之父，每 120 秒一位并循环增强）；刷怪间隔、单批数量与同屏敌人上限随**时间和玩家等级**逐渐提升（上限：间隔 0.14 秒、单批 10 只、同屏 280 只）；敌人血量动态成长——开局很低（约 0.6 倍），随后随时间与玩家攻击力同步上调；玩家输出系数沿缓出曲线缓慢爬升（35 秒到目标）；爬升途中输出若再次变化，会以当前已生效系数为新起点重新计算目标继续爬升，不会瞬间跳变。
- **场景**：无尽废土战场——84 组动态场景：岩石、三色能量水晶簇、**熔岩池**（呼吸发光的岩浆 + 焦黑围岩 + 地表裂纹）、玄武岩柱群、残破建筑废墟、被击毁的坦克残骸、弹坑，以及缓缓上飘的熔岩余烬火星与氛围尘埃。
- **暂停与图鉴**：按 P / Esc 暂停后可查看**已获强化**的等级、详细说明与**升华路线**（点击强化图标或 HUD 上的强化图标），并切换到**敌人图鉴**——50 种敌人与 BOSS 均展示**实时渲染的真实模型头像**，附属性数值与技能详细说明。
- **特效**：Three.js 内置后处理链（UnrealBloom 泛光 + 自定义 FinalFX 色散/暗角/噪点/受击红边/低血量脉动 + OutputPass），GPU 粒子爆炸、冲击波、闪电链、激光束、伤害飘字、震屏闪光。
- **适配**：键盘 + 手柄（Web Gamepad API）双输入，全部按键提示随设备自动切换。

## 操作

| 键盘 | 手柄 | 功能 |
|---|---|---|
| W A S D / 方向键 | 左摇杆 / 十字键 | 移动坦克 |
| V | Y / △ | 切换视角（战术斜视 ⇄ 俯视角） |
| 1 / 2 / 3 | A / B / X | 升级时选择强化 |
| Q / Z | Y / △（选牌时） | 重抽 |
| P / Esc | ✕ (Start) | 暂停 |
| R | A（暂停/结算时） | 重新开始 |
| M | ☰ (Select) | 静音 |
| Enter / Space | A（菜单时） | 开始作战 |

## 运行

```bash
npm install
npm run dev        # 开发: http://localhost:5173
npm run build      # 产物输出到 dist/
npm run preview    # 本地预览构建产物
```

构建产物为纯静态文件，也可直接部署到任意静态托管（Vercel / Netlify / GitHub Pages）。

## 桌面版 (Windows 便携包)

```bash
python scripts/make-icon.py     # 重新生成 desktop/icon.png + icon.ico (需 Pillow)
npm run build:win               # 一键产出 release/STEEL-STORM-win32-x64/ 与同名 zip
```

- 打包脚本 `scripts/build-windows.mjs`：从 npmmirror 下载 Electron 28 运行时（缓存于 `.tooling/cache/`，约 100MB，首次联网，之后离线可用）→ 裁剪多余语言资源 → 嵌入图标与版本信息（rcedit）→ 放入 `vite build` 的网页产物 → 生成免安装目录与 zip。
- `desktop/` 为桌面壳：私有 `app://` 协议加载游戏、独显优先、失焦不降频、防休眠、单实例、渲染进程崩溃自动重载、F11 全屏。
- 产物目录双击 `STEEL-STORM.exe` 即可运行，整个目录可拷贝到任意位置。

## 技术

- **Three.js 0.170** 渲染：**tank.glb**（sculta DSL 建模，含可动炮塔/炮管/履带/车轮节点）
- **UnrealBloomPass + OutputPass + ShaderPass** 后处理特效链
- 敌人全部程序化几何（无外部模型/贴图依赖）
- WebAudio 程序化音效（无音频文件）
- Vite 4 构建

## 目录

```
src/
├─ main.js        装配 / 输入 / 主循环
├─ game.js        状态机 / 玩家 / 生成器 / Boss / 升级流程
├─ world.js       渲染器 / 灯光 / 地面着色器 / 后处理链
├─ fx.js          粒子 / 冲击波 / 闪电 / 光束 / 飘字
├─ tankModel.js   坦克模型加载与动画
├─ enemies.js     敌人 AI / 状态效果
├─ enemyDefs.js   30 敌人 + 4 Boss 数据 / 难度曲线
├─ enemyMeshes.js 敌人程序化几何
├─ weapons.js     11 种武器
├─ projectiles.js 弹丸 / 爆炸伤害
├─ pickups.js     碎片 / 宝箱 / 特殊掉落
├─ upgrades.js    128 张强化卡 / 抽卡算法
├─ ui.js          HUD / 选牌 / 面板
├─ audio.js       程序化音效
└─ util.js        数学 / 空间哈希 / 对象池
desktop/          Electron 桌面壳 (main.js / preload.js / 图标)
scripts/          make-icon.py 图标生成 · build-windows.mjs 桌面打包
```

## 调试

浏览器控制台可用 `window.__steel`：

```js
__steel.start()        // 直接开始
__steel.addXp(500)     // 加经验触发升级
__steel.spawn('crawler', 20)   // 生成敌人 (id 见 enemyDefs.js)
__steel.give('w_mg_2')  // 直接获得强化
__steel.time(300)      // 快进到 300 秒
__steel.god()          // 满血无敌
__steel.killAll()      // 清场
__steel.view(1)        // 切换视角 (0 战术斜视 / 1 俯视角)
__steel.power()        // 查看当前玩家输出倍率与敌人血量系数
```

## License

MIT
