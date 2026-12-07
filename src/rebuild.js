import "./rebuild.css";

const SETTINGS_KEY = "simultaneous-rebuild-settings-v1";
const defaults = Object.freeze({ largeText: false, reducedMotion: false });

function readSettings() {
  try {
    const value = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    return { largeText: value?.largeText === true, reducedMotion: value?.reducedMotion === true };
  } catch {
    return { ...defaults };
  }
}

const app = document.querySelector("#app");
let settings = readSettings();
let screen = "home";
let saveNotice = "";

document.title = "同时穿越 · 基础原型";
document.body.classList.add("rebuild-body");
app.className = "rebuild-app";

function render() {
  app.dataset.largeText = String(settings.largeText);
  app.dataset.reducedMotion = String(settings.reducedMotion);
  app.dataset.screen = screen;
  const footer = '<footer class="rebuild-footer">基础原型 01 <span>·</span> 玩法尚未确定</footer>';
  if (screen === "home") {
    app.innerHTML = '<main class="rebuild-home"><div class="rebuild-emblem" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<div class="rebuild-title"><p>多世界 · 生存</p><h1>同时穿越</h1><h2>末日模拟器</h2></div>' +
      '<nav class="rebuild-menu" aria-label="主菜单"><button class="rebuild-primary" data-rebuild="start">开始新局</button>' +
      '<button data-rebuild="settings">设置</button></nav></main>' + footer;
  } else if (screen === "settings") {
    app.innerHTML = '<main class="rebuild-page"><header><button data-rebuild="home" aria-label="返回标题">←</button><h1>设置</h1></header>' +
      '<section class="rebuild-settings"><label>大字号<input type="checkbox" data-setting="largeText"' + (settings.largeText ? " checked" : "") + '></label>' +
      '<label>减少动态效果<input type="checkbox" data-setting="reducedMotion"' + (settings.reducedMotion ? " checked" : "") + '></label>' +
      '<button data-rebuild="reset-settings">恢复默认设置</button><p role="status">' + saveNotice + '</p></section></main>' + footer;
  } else {
    app.innerHTML = '<main class="rebuild-page"><header><button data-rebuild="home" aria-label="返回标题">←</button><h1>新局</h1></header>' +
      '<section class="rebuild-empty"><div class="rebuild-emblem small" aria-hidden="true"><i></i><i></i><i></i></div>' +
      '<h2>准备出发</h2><p>基础框架已就绪。冒险规则尚未接入。</p><p>这里不会随时间推进，也不会读取旧存档。</p>' +
      '<button data-rebuild="home">返回标题</button></section></main>' + footer;
  }
}

function persistSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    saveNotice = "设置已保存";
  } catch {
    saveNotice = "无法保存设置，本次会话仍可使用";
  }
}

app.addEventListener("click", event => {
  const action = event.target.closest("button[data-rebuild]")?.dataset.rebuild;
  if (!action) return;
  if (action === "reset-settings") {
    settings = { ...defaults };
    persistSettings();
  } else if (action === "start") screen = "ready";
  else if (action === "home" || action === "settings") screen = action;
  render();
  app.querySelector("h1")?.setAttribute("tabindex", "-1");
  app.querySelector("h1")?.focus({ preventScroll: true });
});

app.addEventListener("change", event => {
  const key = event.target.dataset.setting;
  if (!Object.hasOwn(defaults, key)) return;
  settings = { ...settings, [key]: event.target.checked };
  persistSettings();
  render();
  app.querySelector('[data-setting="' + key + '"]')?.focus({ preventScroll: true });
});

render();
