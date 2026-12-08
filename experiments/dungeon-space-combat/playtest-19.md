# 切片 19：独立地牢试玩候选与生产构建门禁

基线：main 5130620c29a4e1ed6b5c6aecc50022dcade5cc85，PR #187 b827ecf500a1bee72136037a75951155ef43ccf3。#187 完整 Validate H5 已通过（运行 48026506032）。截至本轮检查，#173–#187 是连续的同一条地牢实验链，累计 136 个提交，未进入 main；本次直接以链末端创建独立集成候选 PR，避免依次合并未验收中间版本，也不关闭、重写或修改已有分支。

## 玩家可见目标

- 独立试玩三趟地牢、三类敌人、祝福与精英刻印；保留现行战斗和数值，不新增恢复、经济、存档或手动走位。
- 低信息负担：出发前选择武器，战斗中隐藏禁用的武器选择栏；短屏选择时缩小战斗画面；组合预告直接使用已有 BLESSING_COMBOS 配置。
- 保留旧游戏首页、基础原型、正式存档和原部署 workflow；本页不会调用旧游戏的 bootstrap、存档服务或后台推进。
- 标题和目标用暂名“石径地牢”，不定稿世界观。页面明确无存档。

## 生产构建

Vite 7 官方多页面构建方式：build.rollupOptions.input 同时包含根 index.html 和 experiments/dungeon-space-combat/index.html；无新依赖、无复制静态源文件的脚本。参考 https://v7.vite.dev/guide/build#multi-page-app 。

本地：
```sh
npm ci
npm run dev
# /experiments/dungeon-space-combat/
npm run build -- --base=/learn/
npx playwright test --config playwright.dungeon-preview.config.mjs
```

生产目标路径（只有合并并完成 Pages 部署后才可视为可用）：
https://anlew07.github.io/learn/experiments/dungeon-space-combat/

## 验收

保留原开发服务器四分片全量 E2E；增加独立的 Pages base 路径生产构建 E2E，复用同一组测试，确保不是只测 Vite dev。三种视口 320×568、390×844、430×932 各验证入场/暂停恢复与真实三趟九房间、祝福、刻印、换武器、完成后新会话及刷新重置。按钮必须完整可见、至少 44px 高，命中点真实落在按钮内，用 touchscreen.tap 而非 locator.click。记录 Storage 和 IndexedDB 的方法调用，确保实验会话没有访问这些存储 API；检查横向溢出与 pageerror。使用虚拟时钟推进真实页面模拟，而不是注入胜利或奖励。

CI 增加浏览器报告及完整 dist 试玩构建产物；通过之前不声称已验证生产路径或可上线。合并前审查所有变更，核对最新 main 无新提交冲突。合并后确认 main 的 Validate H5 和 Publish H5 preview 实际成功并打开目标页面；真机与真人游戏体验仍需独立验收。

## 本轮限制

当前执行环境 DNS 无法访问 GitHub，不能克隆完整仓库或安装其 npm 依赖。已读取指定提交和文件、检查 HTML 内联 JS / E2E 语法；实际 npm build、浏览器验收及打包产物以 CI 为准。旧版玩法无变更，本轮未上线。
