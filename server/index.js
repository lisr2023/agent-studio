import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { engine, runTurn } from './agent.js';
import { ApiError, locales, slug, validateDraft } from './project.js';
import { createStore } from './store.js';

const publicPath = fileURLToPath(new URL('../public/', import.meta.url));
const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/discover': ['index.html', 'text/html; charset=utf-8'],
  [`/play/${slug}`]: ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/assets/signal-station.webp': ['assets/signal-station.webp', 'image/webp']
};
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

async function jsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 32_768) throw new ApiError(413, '请求内容过长。');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    throw new ApiError(400, '请求需要有效的 JSON。');
  }
}

function send(response, status, data) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(data));
}

function sessionView(session) {
  const { id, project, locale, mode, scene, trust, clue, messages, turn, trace } = session;
  const content = project.locales[locale];
  return {
    id, locale, engine, scene, trust, clue, messages, turn,
    character: { name: content.name, role: content.role },
    currentScene: content.scenes.find(item => item.id === scene),
    ...(mode === 'preview' ? { trace } : {})
  };
}

export async function createApp(dataFile) {
  const store = await createStore(dataFile);
  const running = new Set();

  async function api(request, path) {
    const action = `${request.method} ${path}`;
    if (action === 'GET /api/project') {
      const { draft, published } = store.read();
      return { draft, published: published?.info ?? null, engine };
    }
    if (action === 'PUT /api/project') {
      const body = await jsonBody(request);
      const draft = validateDraft(body?.draft);
      return store.update(state => {
        if (body.version !== state.draft.version) throw new ApiError(409, '草稿版本已更新，请刷新后重试。');
        state.draft = { ...draft, version: state.draft.version + 1 };
        return state.draft;
      });
    }
    if (action === 'POST /api/publish') {
      const body = await jsonBody(request);
      return store.update(state => {
        if (body?.version !== state.draft.version) throw new ApiError(409, '草稿版本已更新，请刷新后重试。');
        if (state.published?.info.version === state.draft.version) return state.published.info;
        const info = {
          slug,
          title: state.draft.title,
          version: state.draft.version,
          publishedAt: new Date().toISOString(),
          path: `/play/${slug}`,
          scenes: Object.fromEntries(locales.map(locale => [locale, state.draft.locales[locale].scenes[0]]))
        };
        state.published = { info, project: structuredClone(state.draft) };
        return info;
      });
    }
    if (action === 'GET /api/discover') {
      return store.read().published?.info ?? null;
    }
    if (action === 'POST /api/sessions') {
      const input = await jsonBody(request);
      if (!locales.includes(input?.locale) || !['preview', 'play'].includes(input?.mode)) {
        throw new ApiError(400, '请选择有效的语言和运行模式。');
      }
      const project = input.mode === 'play' ? store.read().published?.project : validateDraft(input.draft);
      if (!project) throw new ApiError(404, '这个作品还没有发布。');
      const translation = project.locales[input.locale];
      const scene = input.mode === 'play' ? 'station' : input.scene ?? 'station';
      if (!translation.scenes.some(item => item.id === scene)) throw new ApiError(400, '找不到此场景。');
      const messages = scene === 'station' ? [{ role: 'assistant', text: translation.greeting }] : [];
      const session = {
        id: randomUUID(), project, locale: input.locale, mode: input.mode, scene, trust: 30,
        clue: scene === 'airlock', turn: 0, messages, trace: [], lastTurnId: null
      };
      return store.update(state => {
        const ids = Object.keys(state.sessions);
        if (ids.length >= 60) {
          const expired = ids.find(id => !running.has(id));
          if (!expired) throw new ApiError(429, '当前试玩会话较多，请稍后重试。');
          delete state.sessions[expired];
        }
        state.sessions[session.id] = session;
        return sessionView(session);
      });
    }

    const match = /^\/api\/sessions\/([\da-f-]+)\/turns$/.exec(path);
    if (request.method === 'POST' && match && uuid.test(match[1])) {
      const input = await jsonBody(request);
      const id = match[1];
      const existing = store.read().sessions[id];
      if (!existing) throw new ApiError(404, '试玩会话已过期，请重新开始。');
      if (typeof input?.turnId !== 'string' || !uuid.test(input.turnId)) throw new ApiError(400, '回合标识无效。');
      if (existing.lastTurnId === input.turnId) return sessionView(existing);
      if (existing.turn !== input.turn || running.has(id)) throw new ApiError(409, '当前回合已更新或正在执行。');
      if (existing.turn >= 40) throw new ApiError(409, '当前会话已达 40 轮，请重新开始。');

      const scene = existing.project.locales[existing.locale].scenes.find(item => item.id === existing.scene);
      if (input.choice !== undefined && ![0, 1].includes(input.choice)) throw new ApiError(400, '无效的建议行动。');
      const message = input.choice === undefined ? input.text : scene.choices[input.choice];
      if (typeof message !== 'string' || !message.trim() || message.length > 500) {
        throw new ApiError(400, '消息需要包含 1 到 500 个字符。');
      }
      running.add(id);
      try {
        const session = await runTurn(structuredClone(existing), message.trim(), input.choice);
        session.lastTurnId = input.turnId;
        return await store.update(state => {
          state.sessions[id] = session;
          return sessionView(session);
        });
      } finally {
        running.delete(id);
      }
    }

    throw new ApiError(404, '找不到请求的资源。');
  }

  return createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://localhost');
      if (pathname.startsWith('/api/')) return send(response, 200, await api(request, pathname));
      if (request.method === 'GET' && pathname === '/favicon.ico') {
        response.writeHead(204);
        return response.end();
      }
      if (request.method === 'GET' && Object.hasOwn(staticFiles, pathname)) {
        const [file, type] = staticFiles[pathname];
        const content = await readFile(resolve(publicPath, file));
        response.writeHead(200, { 'content-type': type });
        return response.end(content);
      }
      throw new ApiError(404, '找不到请求的资源。');
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error);
      send(response, error instanceof ApiError ? error.status : 500, { error: error instanceof ApiError ? error.message : '服务器暂时无法完成请求。' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  const dataFile = resolve(process.env.DATA_FILE || fileURLToPath(new URL('../.data/studio.json', import.meta.url)));
  const app = await createApp(dataFile);
  app.listen(port, '127.0.0.1', () => {
    console.log(`Echo Studio · http://127.0.0.1:${app.address().port} · ${engine}`);
  });
}
