# 钢铁狂潮 STEEL STORM

浏览器 3D 坦克肉鸽（Survivor-like Roguelite）。驾驶主角坦克在废土防线迎击从四面八方涌来的变异怪物与失控机械：击杀掉落碎片、拾取升级、三选一构筑强化，敌潮与难度随时间持续攀升。

![engine](https://img.shields.io/badge/Three.js-0.170-5ce1ff) ![fx](https://img.shields.io/badge/postFX-UnrealBloom%2BOutputPass-ffd166) ![license](https://img.shields.io/badge/license-MIT-5dff9a)

## 玩法

- **驾驶**：WASD / 方向键移动坦克，所有武器**自动索敌开火**，专注走位。
- **击杀**：怪物与机械掉落碎片，靠近自动吸取，累积经验升级。
- **升级**：三选一强化卡（128 张：11 条武器线 × 5 级 + 火力/生存/机动/传说模块），支持重抽。
- **敌潮**：30 种敌人（怪物/机械/精英/Boss），难度（血量/伤害/密度）随时间持续攀升，每 120 秒一位 Boss。
- **特效**：pmndrs postprocessing 专业后处理（MipmapBlur Bloom / 色差 / 暗角 / 噪点 / 受击红边），GPU 粒子爆炸、冲击波、闪电链、激光束、伤害飘字、震屏闪光。

## 操作

| 键 | 功能 |
|---|---|
| W A S D / 方向键 | 移动坦克 |
| 1 / 2 / 3 | 升级时选择强化 |
| P / Esc | 暂停 |
| R | 结算后重新开始 |
| M | 静音 |

## 运行

```bash
npm install
npm run dev        # 开发: http://localhost:5173
npm run build      # 产物输出到 dist/
npm run preview    # 本地预览构建产物
```

构建产物为纯静态文件，也可直接部署到任意静态托管（Vercel / Netlify / GitHub Pages）。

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
```

## License

MIT
