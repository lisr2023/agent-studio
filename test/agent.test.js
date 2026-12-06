import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seed } from '../server/project.js';

delete process.env.LLM_URL;
delete process.env.LLM_MODEL;
const { runTurn } = await import('../server/agent.js');

function newSession(locale = 'zh-CN') {
  return {
    project: structuredClone(seed), locale, scene: 'station', clue: false,
    trust: 30, turn: 0, messages: [{ role: 'assistant', text: seed.locales[locale].greeting }]
  };
}

test('the airlock requires a clue and grants trust once', async () => {
  const session = newSession();
  await runTurn(session, '试着打开气闸', 1);
  assert.equal(session.trace[2].detail, 'signal_scan_required');
  assert.equal(session.scene, 'station');
  assert.equal(session.trust, 30);

  await runTurn(session, '扫描这段信号', 0);
  assert.equal(session.clue, true);
  await runTurn(session, '打开气闸');
  assert.equal(session.scene, 'airlock');
  assert.equal(session.trust, 45);

  await runTurn(session, '再打开气闸');
  assert.equal(session.trace[2].detail, 'already_open');
  assert.equal(session.trust, 45);
});

test('a disabled tool leaves story state untouched and replies in the session language', async () => {
  const session = newSession('en-US');
  session.project.tools.scan_signal = false;
  await runTurn(session, 'Scan the signal', 0);
  assert.equal(session.clue, false);
  assert.equal(session.trace[2].detail, 'tool_disabled');
  assert.match(session.messages.at(-1).text, /can’t use that tool/);
  assert.equal(session.turn, 1);
});

test('invalid model output fails without committing an action or a message', async context => {
  process.env.LLM_URL = 'https://model.example.invalid/chat/completions';
  process.env.LLM_MODEL = 'test-model';
  const { runTurn: runModelTurn } = await import('../server/agent.js?model-test');
  delete process.env.LLM_URL;
  delete process.env.LLM_MODEL;

  const modelTool = tool => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ tool, reply: '' }) } }]
  }));
  const request = context.mock.method(globalThis, 'fetch', async () => modelTool('unknown_tool'));
  const session = newSession();
  const initial = structuredClone(session);
  await assert.rejects(runModelTurn(session, '扫描'), { status: 502 });
  assert.deepEqual(session, initial);
  const options = request.mock.calls[0].arguments[1];
  const messages = JSON.parse(options.body).messages;
  assert.match(messages[0].content, /林遥在废弃海岸/);

  request.mock.mockImplementation(async () => modelTool('scan_signal'));
  await runModelTurn(session, '扫描');
  assert.equal(session.clue, true);
  assert.equal(session.turn, 1);
});
