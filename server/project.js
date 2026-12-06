export const slug = 'echo-zero';
export const locales = ['zh-CN', 'en-US'];
export const toolNames = ['scan_signal', 'open_airlock'];

export const seed = {
  title: '零号回声',
  version: 1,
  locales: {
    'zh-CN': {
      name: '林遥',
      role: '离岸信号站值守员',
      persona: '林遥在废弃海岸的信号站独自值守了三年。她克制、敏锐，习惯用简短的话掩饰关心。她认得潮声里每一种干扰，却从未听过来自深海的这一种。',
      greeting: '等等。你也听到了，对吗？那个声音不是从海面传来的。',
      scenes: [
        { id: 'station', title: '潮汐信号站', setting: '暴风雨中的凌晨，终端捕捉到一段每隔 17 秒重复的信号。', choices: ['扫描这段信号', '试着打开气闸'] },
        { id: 'airlock', title: '下层气闸', setting: '气闸后，蓝色的应急灯照着一段仍在运作的深海电缆。', choices: ['再扫描一次信号', '那段电缆通向哪里？'] }
      ]
    },
    'en-US': {
      name: 'Lin Yao',
      role: 'Offshore signal station operator',
      persona: 'Lin Yao has worked alone at a derelict coastal station for three years. She is reserved and observant, and hides her concern behind short sentences. She knows every kind of interference in the surf except the one coming from the deep.',
      greeting: 'Wait. You heard that too, right? That sound didn’t come from the surface.',
      scenes: [
        { id: 'station', title: 'Tidal Signal Station', setting: 'In the early hours of a storm, the terminal picks up a signal that repeats every 17 seconds.', choices: ['Scan the signal', 'Try opening the airlock'] },
        { id: 'airlock', title: 'Lower Airlock', setting: 'Beyond the airlock, blue emergency lights fall across a deep-sea cable that is still running.', choices: ['Scan the signal again', 'Where does the cable go?'] }
      ]
    }
  },
  tools: { scan_signal: true, open_airlock: true }
};

function field(value, name, max) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new ApiError(400, `${name}须填写，且最多 ${max} 字符。`);
  }
  return value.trim();
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validateDraft(input) {
  const translations = Object.fromEntries(locales.map(locale => {
    const content = input?.locales?.[locale];
    return [locale, {
      name: field(content?.name, '角色名称', 50),
      role: field(content?.role, '身份', 80),
      persona: field(content?.persona, '角色设定', 1200),
      greeting: field(content?.greeting, '开场白', 500),
      scenes: seed.locales[locale].scenes.map(({ id }, index) => ({
        id,
        title: field(content?.scenes?.[index]?.title, '场景名称', 60),
        setting: field(content?.scenes?.[index]?.setting, '场景描述', 500),
        choices: [0, 1].map(choice => field(content?.scenes?.[index]?.choices?.[choice], '建议行动', 80))
      }))
    }];
  }));
  return {
    title: field(input?.title, '作品名称', 60),
    locales: translations,
    tools: Object.fromEntries(toolNames.map(name => [name, input?.tools?.[name] === true]))
  };
}
