import { ApiError, toolNames } from './project.js';

const provider = {
  url: process.env.LLM_URL,
  key: process.env.LLM_API_KEY,
  model: process.env.LLM_MODEL
};
export const engine = provider.url && provider.model ? 'llm' : 'demo';

const copy = {
  'zh-CN': {
    scan: '我比对了三段波形。它每 17 秒重复，源头在下层气闸后。等等，这不是求救……是应答。',
    opened: '气压平衡了。跟紧我。看见那条发亮的电缆了吗？它还在把信号往更深的地方送。',
    closed: '先别碰开关。我们还不知道外面是什么。扫一遍信号，确认源头再开。',
    alreadyOpen: '我们已经穿过气闸了。门后那条电缆还通着电。',
    blocked: '我现在用不了这个工具。先从已经拿到的线索查起吧。',
    lower: '它伸向海床下面。等等，让我记下方向，我们还需要更多线索。',
    station: '我在听。窗外的风很大，但这段回声格外清楚。要从信号开始查吗？'
  },
  'en-US': {
    scan: 'I compared three waveforms. It repeats every 17 seconds, from beyond the lower airlock. Wait. It isn’t a distress call. It’s a reply.',
    opened: 'Pressure is equalized. Stay close. See that glowing cable? It’s sending the signal even deeper.',
    closed: 'Don’t touch the switch yet. We need to know what’s outside. Scan the signal before we open it.',
    alreadyOpen: 'We already made it through. The cable behind the airlock is still live.',
    blocked: 'I can’t use that tool right now. Let’s work from the clues we have.',
    lower: 'It goes beneath the seabed. Let me mark the direction. We’ll need more clues.',
    station: 'I’m listening. The wind is loud out there, but that echo is unusually clear. Shall we start with the signal?'
  }
};

function demoIntent(session, text, choice) {
  if (choice === 0) return 'scan_signal';
  if (choice === 1 && session.scene === 'station') return 'open_airlock';
  if (/气闸|airlock/i.test(text) && /打开|开启|开气闸|open|unlock/i.test(text)) return 'open_airlock';
  if (/扫描|比对|scan|waveform/i.test(text)) return 'scan_signal';
  return null;
}

function executeTool(project, session, tool) {
  if (!project.tools[tool]) return { status: 'denied', detail: 'tool_disabled', reply: 'blocked' };
  if (tool === 'scan_signal') {
    session.clue = true;
    return { status: 'ok', detail: 'interval_seconds=17', reply: 'scan' };
  }
  if (session.scene === 'airlock') return { status: 'ok', detail: 'already_open', reply: 'alreadyOpen' };
  if (!session.clue) return { status: 'denied', detail: 'signal_scan_required', reply: 'closed' };
  session.scene = 'airlock';
  session.trust = Math.min(100, session.trust + 15);
  return { status: 'ok', detail: 'scene=airlock; trust=+15', reply: 'opened' };
}

async function requestDecision(session, text, choice) {
  const content = session.project.locales[session.locale];
  const scene = content.scenes.find(item => item.id === session.scene);
  const response = await fetch(provider.url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(provider.key ? { authorization: `Bearer ${provider.key}` } : {})
    },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      model: provider.model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: [
          'You are an interactive fiction character. Return ONLY a JSON object with tool (string or null) and reply (short in-character text).',
          'Tools: scan_signal (inspect the repeating signal), open_airlock (try to open the lower airlock).',
          'Request at most one tool. The server checks permissions and writes story state. Do not claim a tool succeeded.',
          JSON.stringify({ locale: session.locale, character: content.name, role: content.role, persona: content.persona, scene, clue: session.clue, trust: session.trust, enabledTools: toolNames.filter(name => session.project.tools[name]) })
        ].join('\n') },
        ...session.messages.slice(-12).map(message => ({ role: message.role, content: message.text })),
        { role: 'user', content: choice === undefined ? text : `Selected story action: ${text}` }
      ]
    })
  });
  if (!response.ok) throw new Error('Model HTTP error');
  const body = await response.json();
  const decision = JSON.parse(body.choices[0].message.content);
  if ((decision.tool !== null && !toolNames.includes(decision.tool)) ||
      typeof decision.reply !== 'string' || (!decision.tool && !decision.reply.trim()) ||
      decision.reply.length > 500) {
    throw new Error('Invalid model output');
  }
  return decision;
}

export async function runTurn(session, text, choice) {
  const language = copy[session.locale];
  let decision;
  try {
    decision = engine === 'demo'
      ? { tool: demoIntent(session, text, choice), reply: language[session.scene === 'station' ? 'station' : 'lower'] }
      : await requestDecision(session, text, choice);
  } catch {
    throw new ApiError(502, '模型响应失败。本轮未写入，可以重试。');
  }

  const steps = [
    { phase: 'context', status: 'ok', detail: `${session.locale} · ${session.scene} · ${Math.min(12, session.messages.length)} messages` },
    { phase: 'decision', status: 'ok', detail: `${engine} · ${decision.tool ?? 'reply'}` }
  ];
  let reply = decision.reply;
  if (decision.tool) {
    const result = executeTool(session.project, session, decision.tool);
    steps.push({ phase: decision.tool, status: result.status, detail: result.detail });
    reply = language[result.reply];
  }
  session.messages.push({ role: 'user', text }, { role: 'assistant', text: reply });
  session.trace = [...steps, { phase: 'commit', status: 'ok', detail: `turn ${session.turn + 1}` }];
  session.turn += 1;
  return session;
}
