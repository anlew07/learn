# 切片 22：祝福与刻印的实际属性预览

基于主分支 `579ea9a1b01a070531da365a06b7cd8308317d21`。目标是让玩家在选择时理解这张卡会如何改变当前武器，而不是只读一段抽象描述。

## 实现
- 新增 `getCombatBuildStats(player)`，统一计算基础伤害、下一击实际伤害、攻击距离、攻击间隔、已激活联动和下一击触发的联动。
- 战斗 tick 改为调用同一个函数读取伤害、距离、间隔和连携伤害，避免 UI 预览与实际战斗公式分叉。
- 祝福卡显示选择后的变化；精英刻印显示跨趟生效的伤害或攻击间隔变化。
- 原祝福联动提示、卡片操作、战斗数值与存档边界不变；无新增依赖。

## 验证
- 新 Vitest 覆盖三武器基线、三种祝福、两种刻印、两类连携、下一击触发边界和无副作用。
- Playwright 在真实祝福/刻印选择界面检查预览存在，并验证破甲刻印显示伤害变化、疾风刻印显示间隔变化。
- 隔离 JavaScript 环境对照旧/新引擎 225 组（5 seeds × 3 weapons × 3 enemies × 5 blessing loadouts），累计 56,780 个固定步进；每一步完整 combat state 完全一致。构筑预览示例也验证锋速连斩和碎甲连斩的下一击 +2 伤害。
- 本地完整 npm/Vitest/Chromium 未运行；等待 PR CI 验证。

```sh
npx vitest run tests/dungeon-build-preview.test.js
npx playwright test --config playwright.dungeon-preview.config.mjs
```
