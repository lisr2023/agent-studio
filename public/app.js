const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const art = '/assets/signal-station.webp';
const symbols = {
  logo: '<path d="M3 13h3l2-6 3 12 3-14 3 10 2-3h2"/>',
  return: '<path d="m12 19-7-7 7-7M5 12h14"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18m0-18a15 15 0 0 0 0 18"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  play: '<path d="m8 5 11 7-11 7V5Z"/>',
  reset: '<path d="M4 11a8 8 0 1 1 2 6m-2-6V5m0 6h6"/>',
  publish: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  chat: '<path d="M21 11a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 15-4Z"/>',
  activity: '<path d="M2 12h4l3-7 4 14 3-7h6"/>',
  send: '<path d="m3 4 18 8-18 8 3-8-3-8Zm3 8h15"/>',
  spark: '<path d="M12 2c0 6-4 10-10 10 6 0 10 4 10 10 0-6 4-10 10-10-6 0-10-4-10-10Z"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  signal: '<path d="M2 17a16 16 0 0 1 20 0M5 20a11 11 0 0 1 14 0M12 9V3m-3 3h6"/>'
};

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[name]}</svg>`;
}

function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

async function api(path, method = 'GET', body) {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

const mode = location.pathname === '/discover' ? 'discover' : location.pathname.startsWith('/play/') ? 'play' : 'studio';
const tabs = [['role', 'user', '角色设定'], ['scenes', 'layers', '剧情场景'], ['agent', 'cpu', 'Agent 配置'], ['release', 'globe', '发布管理']];
const sceneNames = { station: '潮汐信号站', airlock: '下层气闸' };
const phaseNames = { context: '组装上下文', decision: '选择行动', scan_signal: '扫描信号', open_airlock: '开启气闸', commit: '提交回合' };
const state = {
  locale: 'zh-CN', tab: 'role', selectedScene: 'station', previewTab: 'chat', session: null,
  dirty: false, previewStale: false, busy: '', draft: null, published: null, engine: 'demo',
  input: '', chatError: '', retry: null
};
const content = () => state.draft?.locales[state.locale];
const sourceScene = () => content()?.scenes.find(scene => scene.id === state.selectedScene);
const isEnglish = () => state.locale === 'en-US';
const pick = (zh, en) => isEnglish() ? en : zh;
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
}

function brand() {
  return `<a class="brand" href="/" aria-label="Echo Studio 工作台"><span class="brand-icon">${icon('logo', 22)}</span><span>Echo<span class="brand-secondary"> Studio</span></span></a>`;
}

function localeControl() {
  return `<label class="locale-control">${icon('globe', 15)}<select aria-label="内容语言" data-locale ${state.busy ? 'disabled' : ''}><option value="zh-CN" ${isEnglish() ? '' : 'selected'}>简体中文</option><option value="en-US" ${isEnglish() ? 'selected' : ''}>English</option></select>${icon('down', 12)}</label>`;
}

function header() {
  return `<header class="header">${brand()}
    <nav class="top-navigation" aria-label="主导航">
      <a href="/" ${mode === 'studio' ? 'aria-current="page"' : ''}>工作台</a>
      <a href="/discover" ${mode === 'discover' ? 'aria-current="page"' : ''}>发现作品</a>
    </nav>
    <div class="header-end">${mode !== 'discover' ? localeControl() : ''}<span class="avatar" aria-label="本地创作者">E</span></div>
  </header>`;
}

function sidebar() {
  return `<aside class="sidebar" aria-label="项目导航">
    <div class="side-label">当前作品</div>
    <button class="project-tile" type="button" data-tab="role">
      <span class="project-thumb"></span><span class="project-tile-copy"><strong>${escape(state.draft.title)}</strong><small>互动叙事</small></span>${icon('chevron', 15)}
    </button>
    <div class="side-label">项目结构</div>
    ${tabs.map(([id, glyph, label]) => `<button class="side-link ${state.tab === id ? 'active' : ''}" type="button" data-tab="${id}" ${state.tab === id ? 'aria-current="true"' : ''}>${icon(glyph, 17)}<span>${label}</span></button>`).join('')}
    <div class="side-bottom"><span class="side-dot"></span>${state.engine === 'demo' ? '本地演示模式' : '已配置模型'}<span class="side-version">v${state.draft.version}</span></div>
  </aside>`;
}

function field(label, key, value, max, type = 'input') {
  const multiline = type !== 'input';
  const attributes = `data-field="${key}" maxlength="${max}" ${state.busy === 'save' || state.busy === 'publish' ? 'disabled' : ''}`;
  return `<label class="field ${multiline ? 'field-long' : ''}">
    <span class="field-label">${label}${multiline ? `<span class="field-count" data-count="${key}">${value.length} / ${max}</span>` : ''}</span>
    ${multiline ? `<textarea rows="${type}" ${attributes}>${escape(value)}</textarea>` : `<input ${attributes} value="${escape(value)}">`}
  </label>`;
}

function panelHead(glyph, title, subtitle) {
  return `<div class="panel-heading"><span class="panel-icon">${icon(glyph, 18)}</span><div><h2>${title}</h2><p>${subtitle}</p></div></div>`;
}

function editor() {
  const translation = content();
  const scene = sourceScene();
  if (state.tab === 'role') {
    return `<section class="panel editor">${panelHead('user', '角色档案', '设定角色、说话风格与玩家的第一次见面。')}
      <div class="fields">
        <div class="field-pair">${field('角色名称', 'name', translation.name, 50)}${field('角色身份', 'role', translation.role, 80)}</div>
        ${field('角色设定', 'persona', translation.persona, 1200, 5)}
        ${field('开场白', 'greeting', translation.greeting, 500, 3)}
      </div>
      <div class="panel-foot">${icon('globe', 15)} 当前编辑语言 <strong>${pick('简体中文', 'English')}</strong></div>
    </section>`;
  }
  if (state.tab === 'scenes') {
    return `<section class="panel editor">${panelHead('layers', '剧情场景', '编辑场景背景与玩家可以立即采取的行动。')}
      <div class="scene-tabs" aria-label="场景">${translation.scenes.map(item => `<button class="scene-tab ${item.id === scene.id ? 'active' : ''}" type="button" data-scene="${item.id}" aria-pressed="${item.id === scene.id}">${escape(item.title)}</button>`).join('')}</div>
      <div class="fields">
        ${field('场景名称', 'sceneTitle', scene.title, 60)}
        ${field('场景描述', 'sceneSetting', scene.setting, 500, 4)}
        ${field('建议行动 1 · 扫描信号', 'choice0', scene.choices[0], 80)}
        ${field(scene.id === 'station' ? '建议行动 2 · 开启气闸' : '建议行动 2 · 自由对话', 'choice1', scene.choices[1], 80)}
      </div>
    </section>`;
  }
  if (state.tab === 'agent') {
    const tools = [
      ['scan_signal', '扫描信号', '记录信号线索，允许后续开启气闸。'],
      ['open_airlock', '开启气闸', '核验信号线索，通过后进入下层气闸，信任值 +15。']
    ];
    return `<section class="panel editor">${panelHead('cpu', 'Agent 配置', '配置会话可调用的工具与运行权限。')}
      <div class="fields"><div class="engine-card"><span class="side-dot"></span><div><strong>${state.engine === 'demo' ? '本地演示引擎' : 'LLM 引擎'}</strong><p>${state.engine === 'demo' ? '用固定剧情规则执行故事，启动即可试玩。' : '使用配置的模型返回结构化行动，服务端校验后执行。'}</p></div></div>
      ${tools.map(([name, label, description]) => `<label class="tool"><span><strong>${label}</strong><code>${name}</code><p>${description}</p></span><input type="checkbox" role="switch" data-tool="${name}" ${state.draft.tools[name] ? 'checked' : ''} ${state.busy ? 'disabled' : ''} aria-label="${label}"></label>`).join('')}
      </div>
    </section>`;
  }
  return `<section class="panel editor">${panelHead('globe', '发布管理', '发布草稿快照，在作品发现页体验玩家视角。')}
    <div class="fields">${field('作品名称', 'projectTitle', state.draft.title, 60)}
    <div class="engine-card"><span class="side-dot"></span><div><strong>${state.published ? `已发布 v${state.published.version}` : '尚未发布'} · 草稿 v${state.draft.version}</strong>
      <p>${state.published ? '玩家会继续体验当前发布版本，直到你再次发布。' : '点击顶部「发布作品」创建一个可试玩的发布版本。'}</p>
      ${state.published ? `<a class="text-link" href="${escape(state.published.path)}">打开玩家页面 ${icon('arrow', 15)}</a>` : ''}
    </div></div></div>
  </section>`;
}

function preview() {
  const session = state.session;
  const character = session?.character ?? content() ?? { name: '林遥', role: '离岸信号站值守员' };
  const scene = session?.currentScene ?? (mode === 'play' ? state.published?.scenes[state.locale] : sourceScene());
  const messages = session?.messages ?? (mode === 'studio' && scene?.id === 'station' ? [{ role: 'assistant', text: content().greeting }] : []);
  const previewBusy = state.busy === 'turn' || state.busy === 'start';
  return `<section class="panel preview" aria-label="${pick('实时试玩', 'Live playtest')}">
    <div class="preview-heading">
      <div><span class="live-dot"></span><h2>${mode === 'studio' ? '实时试玩' : pick('玩家视角', 'Play')}</h2></div>
      <button class="icon-button" type="button" title="${pick('重新开始', 'Restart')}" aria-label="${pick('重新开始', 'Restart')}" data-action="reset" ${state.busy ? 'disabled' : ''}>${icon('reset', 17)}</button>
    </div>
    <div class="hero">
      <div class="hero-caption"><span class="hero-location">${icon('signal', 14)} ${escape(scene?.title ?? '')}</span>
        <h3>${escape(character.name)}</h3><p>${escape(character.role)}</p></div>
    </div>
    ${mode === 'studio' ? `<div class="preview-tabs">
      <button type="button" class="${state.previewTab === 'chat' ? 'active' : ''}" data-preview-tab="chat" aria-pressed="${state.previewTab === 'chat'}">${icon('chat', 16)} 互动对话</button>
      <button type="button" class="${state.previewTab === 'trace' ? 'active' : ''}" data-preview-tab="trace" aria-pressed="${state.previewTab === 'trace'}">${icon('activity', 16)} 运行轨迹</button>
      <span class="trust">${icon('spark', 12)} 信任值 <b>${session?.trust ?? 30}</b></span>
    </div>` : ''}
    ${state.previewStale || state.chatError ? `<div class="preview-notice" role="status">${escape(state.chatError || '草稿已修改，重新开始即可在新会话中应用。')}${state.retry && !previewBusy ? ' <button class="inline-button" type="button" data-action="retry">重试本轮</button>' : ''}</div>` : ''}
    ${state.previewTab === 'trace' ? traceView(session) : `<div class="conversation">
      <div class="scene-context">${escape(scene?.setting ?? '')}</div>
      <div class="messages" aria-live="polite">${messages.map(({ role, text }) => role === 'assistant'
        ? `<div class="message-assistant"><span class="chat-avatar" aria-hidden="true"></span><div><b>${escape(character.name)}</b><p>${escape(text)}</p></div></div>`
        : `<div class="message-user"><p>${escape(text)}</p></div>`).join('')}
      ${previewBusy ? `<span class="thinking" role="status">${pick('正在运行…', 'Running…')}</span>` : ''}</div>
      <div class="choices">${(scene?.choices ?? []).map((choice, index) => `<button class="choice" type="button" data-choice="${index}" ${state.busy ? 'disabled' : ''}>${escape(choice)}${icon('arrow', 13)}</button>`).join('')}</div>
      <form class="chat-form"><input name="message" maxlength="500" aria-label="${pick('输入玩家消息', 'Player message')}" placeholder="${pick('以玩家身份输入消息…', 'Type a message…')}" value="${escape(state.input)}" ${state.busy ? 'disabled' : ''}>
        <button class="send" type="submit" title="${pick('发送', 'Send')}" aria-label="${pick('发送', 'Send')}" ${state.busy ? 'disabled' : ''}>${icon('send', 16)}</button></form>
    </div>`}
  </section>`;
}

function traceView(session) {
  if (!session?.trace?.length) {
    return `<div class="trace"><p class="trace-empty">发送消息或选择建议行动后，可查看这一轮的上下文、工具授权及状态提交。</p></div>`;
  }
  return `<div class="trace"><div class="trace-meta">第 ${session.turn} 轮 <span>${sceneNames[session.scene]} · 信号线索${session.clue ? '已取得' : '未取得'}</span></div>
    <ol>${session.trace.map(step => `<li><span class="trace-dot ${step.status === 'denied' ? 'denied' : ''}"></span><div><strong>${phaseNames[step.phase]}</strong><code>${escape(step.detail)}</code></div><span class="trace-state ${step.status}">${step.status === 'denied' ? '已拦截' : '完成'}</span></li>`).join('')}</ol></div>`;
}

function studio() {
  const draftStatus = state.dirty ? '有未保存的修改' : '草稿已保存';
  return `${header()}<div class="layout">${sidebar()}<div class="workspace">
    <div class="breadcrumb"><a href="/">工作台</a>${icon('chevron', 13)}<span>作品编辑</span></div>
    <div class="work-title">
      <div><div class="title-line"><h1>${escape(state.draft.title)}</h1><span class="draft-badge">${state.published ? `已发布 v${state.published.version}` : '草稿'}</span></div>
      <p>编辑 AI 角色与场景，在同一工作区验证玩家体验。</p></div>
      <div class="work-actions"><span class="draft-status" role="status">${icon(state.dirty ? 'activity' : 'check', 15)}<span>${draftStatus}</span></span>
        <button class="button secondary" type="button" data-action="save" ${state.busy ? 'disabled' : ''}>${state.busy === 'save' ? '保存中…' : '保存草稿'}</button>
        <button class="button primary" type="button" data-action="publish" ${state.busy ? 'disabled' : ''}>${icon('publish', 16)} ${state.busy === 'publish' ? '发布中…' : '发布作品'}</button>
      </div>
    </div>
    <nav class="workspace-tabs" aria-label="编辑器">${tabs.map(([id, glyph, label]) => `<button type="button" data-tab="${id}" class="${state.tab === id ? 'active' : ''}" aria-pressed="${state.tab === id}">${icon(glyph, 16)}${label}</button>`).join('')}</nav>
    <div class="workspace-grid">${editor()}${preview()}</div>
  </div></div>`;
}

function discovery() {
  const release = state.published;
  return `${header()}<div class="public-page"><h1>发现作品</h1>
    ${release ? `<article class="release-card"><div class="release-art"></div><div class="release-copy"><span class="draft-badge">互动叙事 · v${release.version}</span><h2>${escape(release.title)}</h2><p>${escape(release.scenes['zh-CN'].setting)}</p><a class="button primary" href="${escape(release.path)}">${icon('play', 16)} 开始游玩</a></div></article>`
    : `<div class="empty"><p>发布作品后，玩家就能在这里发现并试玩。</p><a class="button primary" href="/">返回工作台</a></div>`}</div>`;
}

function player() {
  return `${header()}<div class="public-page player-page">
    <a class="text-link" href="/discover">${icon('return', 16)} ${pick('发现作品', 'Discover')}</a>
    ${state.published ? `<h1>${escape(state.published.title)}</h1>${preview()}` : '<h1>作品尚未发布</h1>'}
  </div>`;
}

function render({ followConversation = false } = {}) {
  const previousScroll = app.querySelector('.messages')?.scrollTop ?? 0;
  const focused = document.activeElement;
  const focusAttributes = ['data-action', 'data-tab', 'data-preview-tab', 'data-scene', 'data-choice', 'data-locale'];
  const attribute = focusAttributes.find(key => focused?.hasAttribute(key));
  const inSidebar = focused?.closest('.sidebar');
  const focusValue = attribute ? focused.getAttribute(attribute) : '';
  app.innerHTML = mode === 'studio' ? studio() : mode === 'discover' ? discovery() : player();
  app.setAttribute('aria-busy', 'false');
  const messages = app.querySelector('.messages');
  if (messages) messages.scrollTop = followConversation ? messages.scrollHeight : previousScroll;
  if (attribute) {
    const selector = `${inSidebar ? '.sidebar ' : ''}[${attribute}="${focusValue}"]`;
    (inSidebar ? app.querySelector(selector) : Array.from(app.querySelectorAll(selector)).find(item => !item.closest('.sidebar')))?.focus({ preventScroll: true });
  }
}

function markChanged() {
  state.dirty = true;
  state.previewStale = Boolean(state.session);
  const status = app.querySelector('.draft-status');
  if (status) status.innerHTML = `${icon('activity', 15)}<span>有未保存的修改</span>`;
  const heading = app.querySelector('.title-line h1');
  if (heading) heading.textContent = state.draft.title;
  const tile = app.querySelector('.project-tile-copy strong');
  if (tile) tile.textContent = state.draft.title;
  if (!state.session) {
    const scene = sourceScene();
    app.querySelector('.hero-location')?.replaceChildren(
      app.querySelector('.hero-location svg'), ` ${scene.title}`
    );
    app.querySelector('.hero-caption h3').textContent = content().name;
    app.querySelector('.hero-caption p').textContent = content().role;
    const description = app.querySelector('.scene-context');
    if (description) description.textContent = scene.setting;
    const greeting = app.querySelector('.message-assistant p');
    if (greeting) greeting.textContent = content().greeting;
    const speaker = app.querySelector('.message-assistant b');
    if (speaker) speaker.textContent = content().name;
    app.querySelectorAll('[data-choice]').forEach(choice => {
      choice.replaceChildren(scene.choices[choice.dataset.choice], choice.querySelector('svg'));
    });
  }
  if (state.previewStale && !app.querySelector('.preview-notice')) {
    const notice = document.createElement('div');
    notice.className = 'preview-notice';
    notice.setAttribute('role', 'status');
    notice.textContent = '草稿已修改，重新开始即可在新会话中应用。';
    app.querySelector('.preview-tabs')?.after(notice);
  }
}

async function saveOrPublish(action) {
  if (state.busy) return;
  state.busy = action;
  render();
  try {
    if (state.dirty) {
      state.draft = await api('/project', 'PUT', { version: state.draft.version, draft: state.draft });
      state.dirty = false;
    }
    if (action === 'publish') {
      state.published = await api('/publish', 'POST', { version: state.draft.version });
      state.tab = 'release';
    }
    showToast(action === 'publish' ? `作品已发布 · v${state.published.version}` : '草稿已保存');
  } catch (error) {
    showToast(error.message);
  } finally {
    state.busy = '';
    render();
  }
}

async function startSession() {
  state.session = await api('/sessions', 'POST', {
    locale: state.locale,
    mode: mode === 'studio' ? 'preview' : 'play',
    ...(mode === 'studio' ? { scene: state.selectedScene, draft: state.draft } : {})
  });
  state.previewStale = false;
}

async function resetSession() {
  if (state.busy) return;
  state.busy = 'start';
  state.retry = null;
  state.chatError = '';
  render();
  try {
    await startSession();
    state.input = '';
  } catch (error) {
    state.chatError = error.message;
  } finally {
    state.busy = '';
    render({ followConversation: true });
  }
}

async function sendTurn(intent) {
  if (state.busy) return;
  state.busy = 'turn';
  state.chatError = '';
  render({ followConversation: true });
  try {
    if (!state.session) await startSession();
    const payload = { ...intent, turn: state.session.turn, turnId: intent.turnId ?? crypto.randomUUID() };
    state.retry = payload;
    state.session = await api(`/sessions/${state.session.id}/turns`, 'POST', payload);
    state.input = '';
    state.retry = null;
  } catch (error) {
    state.chatError = error.message;
  } finally {
    state.busy = '';
    render({ followConversation: true });
  }
}

app.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { tab, scene, previewTab, action, choice } = button.dataset;
  if (tab) {
    state.tab = tab;
    render();
  } else if (scene && !state.busy) {
    state.selectedScene = scene;
    state.session = null;
    state.previewStale = false;
    state.chatError = '';
    state.retry = null;
    state.input = '';
    state.previewTab = 'chat';
    render();
  } else if (previewTab) {
    state.previewTab = previewTab;
    render({ followConversation: true });
  } else if (choice !== undefined) {
    void sendTurn({ choice: Number(choice) });
  } else if (action === 'save' || action === 'publish') {
    void saveOrPublish(action);
  } else if (action === 'reset') {
    void resetSession();
  } else if (action === 'retry' && state.retry) {
    void sendTurn(state.retry);
  }
});

app.addEventListener('input', event => {
  const element = event.target;
  if (element.name === 'message') state.input = element.value;
  const key = element.dataset.field;
  if (!key) return;
  if (key === 'projectTitle') state.draft.title = element.value;
  else if (key === 'sceneTitle') sourceScene().title = element.value;
  else if (key === 'sceneSetting') sourceScene().setting = element.value;
  else if (key.startsWith('choice')) sourceScene().choices[Number(key.at(-1))] = element.value;
  else content()[key] = element.value;
  const count = app.querySelector(`[data-count="${key}"]`);
  if (count) count.textContent = `${element.value.length} / ${element.maxLength}`;
  markChanged();
});

app.addEventListener('change', event => {
  const { tool, locale } = event.target.dataset;
  if (tool) {
    state.draft.tools[tool] = event.target.checked;
    markChanged();
  } else if (locale !== undefined) {
    state.locale = event.target.value;
    state.session = null;
    state.previewStale = false;
    state.chatError = '';
    state.retry = null;
    state.input = '';
    state.previewTab = 'chat';
    if (mode === 'play') void resetSession();
    else render();
  }
});

app.addEventListener('submit', event => {
  if (!event.target.matches('.chat-form')) return;
  event.preventDefault();
  if (state.input.trim()) void sendTurn({ text: state.input.trim() });
});

window.addEventListener('beforeunload', event => {
  if (state.dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});

async function load() {
  try {
    if (mode === 'studio') Object.assign(state, await api('/project'));
    else state.published = await api('/discover');
    render();
    if (mode === 'play' && state.published) await resetSession();
  } catch (error) {
    app.setAttribute('aria-busy', 'false');
    app.textContent = `加载失败。${error.message}`;
  }
}

await load();
