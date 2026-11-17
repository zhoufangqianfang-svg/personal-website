import type { Derivative, WordEntry } from '../types';

/**
 * 原型阶段的离线词典（示例数据）。
 * 第二阶段会替换为完整的词库文件，接口保持 lookup() 不变。
 */
export const DICTIONARY: Record<string, WordEntry> = {
  a: {
    word: 'a',
    us: 'ə',
    uk: 'ə',
    senses: [{ pos: 'art.', zh: '一个；一（不定冠词）' }],
  },
  and: {
    word: 'and',
    us: 'ænd',
    uk: 'ænd',
    senses: [{ pos: 'conj.', zh: '和；然后；而且' }],
  },
  at: {
    word: 'at',
    us: 'æt',
    uk: 'æt',
    senses: [{ pos: 'prep.', zh: '在（某处、某时）；以（某种方式）' }],
  },
  be: {
    word: 'be',
    us: 'biː',
    uk: 'biː',
    senses: [{ pos: 'v.', zh: '是；存在；成为' }],
    forms: ['am', 'is', 'are', 'was', 'were', 'been', 'being'],
    collocations: [
      { en: 'be about to', zh: '正要…' },
      { en: 'be used to', zh: '习惯于' },
    ],
  },
  first: {
    word: 'first',
    us: 'fɜːrst',
    uk: 'fɜːst',
    senses: [
      { pos: 'adj.', zh: '第一的；最初的' },
      { pos: 'adv.', zh: '首先；第一次' },
    ],
    example: 'First, let us read the title together.',
    exampleZh: '首先，我们一起读一下标题。',
    collocations: [
      { en: 'at first', zh: '起初' },
      { en: 'first of all', zh: '首先' },
    ],
  },
  have: {
    word: 'have',
    us: 'hæv',
    uk: 'hæv',
    senses: [
      { pos: 'v.', zh: '有；拥有' },
      { pos: 'aux.', zh: '已经（构成完成时）' },
    ],
    forms: ['has', 'had', 'having'],
  },
  in: {
    word: 'in',
    us: 'ɪn',
    uk: 'ɪn',
    senses: [{ pos: 'prep.', zh: '在…里；在…期间；用（某种语言）' }],
  },
  language: {
    word: 'language',
    us: 'ˈlæŋɡwɪdʒ',
    uk: 'ˈlæŋɡwɪdʒ',
    senses: [{ pos: 'n.', zh: '语言；措辞' }],
    example: 'English is a language spoken in many countries.',
    exampleZh: '英语是许多国家使用的语言。',
    collocations: [
      { en: 'foreign language', zh: '外语' },
      { en: 'body language', zh: '肢体语言' },
      { en: 'language barrier', zh: '语言障碍' },
    ],
    forms: ['languages'],
  },
  learn: {
    word: 'learn',
    us: 'lɜːrn',
    uk: 'lɜːn',
    senses: [
      { pos: 'v.', zh: '学习；学会' },
      { pos: 'v.', zh: '得知，了解到' },
    ],
    example: 'Children learn new words faster than adults.',
    exampleZh: '孩子学新词比成年人更快。',
    collocations: [
      { en: 'learn by heart', zh: '背熟，记住' },
      { en: 'learn from', zh: '向…学习' },
      { en: 'learn to do sth.', zh: '学会做某事' },
    ],
    forms: ['learns', 'learned', 'learnt', 'learning'],
  },
  letter: {
    word: 'letter',
    us: 'ˈletər',
    uk: 'ˈletə',
    senses: [
      { pos: 'n.', zh: '字母' },
      { pos: 'n.', zh: '信；信件' },
    ],
    example: 'The word begins with the letter B.',
    exampleZh: '这个单词以字母 B 开头。',
    collocations: [
      { en: 'capital letter', zh: '大写字母' },
      { en: 'letter by letter', zh: '一个字母一个字母地' },
    ],
    forms: ['letters'],
  },
  like: {
    word: 'like',
    us: 'laɪk',
    uk: 'laɪk',
    senses: [
      { pos: 'prep.', zh: '像，如同' },
      { pos: 'v.', zh: '喜欢' },
    ],
    example: 'The cloud looks like a ship.',
    exampleZh: '那朵云看起来像一艘船。',
    collocations: [
      { en: 'look like', zh: '看起来像' },
      { en: 'feel like', zh: '感觉像；想要' },
    ],
  },
  look: {
    word: 'look',
    us: 'lʊk',
    uk: 'lʊk',
    senses: [
      { pos: 'v.', zh: '看；看起来，显得' },
      { pos: 'n.', zh: '看；外表' },
    ],
    example: 'It looks like rain.',
    exampleZh: '看上去要下雨了。',
    collocations: [
      { en: 'look at', zh: '看…' },
      { en: 'look for', zh: '寻找' },
      { en: 'look after', zh: '照顾' },
    ],
    forms: ['looks', 'looked', 'looking'],
  },
  make: {
    word: 'make',
    us: 'meɪk',
    uk: 'meɪk',
    senses: [
      { pos: 'v.', zh: '使；让；制作' },
      { pos: 'v.', zh: '做出（决定、选择等）' },
    ],
    example: 'The news made her happy.',
    exampleZh: '这个消息让她很高兴。',
    collocations: [
      { en: 'make sense', zh: '讲得通；有意义' },
      { en: 'make sure', zh: '确保' },
      { en: 'make friends', zh: '交朋友' },
    ],
    forms: ['makes', 'made', 'making'],
  },
  memory: {
    word: 'memory',
    us: 'ˈmeməri',
    uk: 'ˈmeməri',
    senses: [
      { pos: 'n.', zh: '记忆；记忆力' },
      { pos: 'n.', zh: '回忆；纪念' },
    ],
    example: 'She has a good memory for names.',
    exampleZh: '她很擅长记名字。',
    collocations: [
      { en: 'in memory of', zh: '为纪念…' },
      { en: 'from memory', zh: '凭记忆' },
    ],
    forms: ['memories'],
  },
  morning: {
    word: 'morning',
    us: 'ˈmɔːrnɪŋ',
    uk: 'ˈmɔːnɪŋ',
    senses: [{ pos: 'n.', zh: '早晨，上午' }],
    example: 'I go running every morning.',
    exampleZh: '我每天早晨去跑步。',
    collocations: [
      { en: 'in the morning', zh: '在早上' },
      { en: 'good morning', zh: '早上好' },
    ],
    forms: ['mornings'],
  },
  never: {
    word: 'never',
    us: 'ˈnevər',
    uk: 'ˈnevə',
    senses: [{ pos: 'adv.', zh: '从不，从来没有' }],
    example: 'I have never been to that city.',
    exampleZh: '我从没去过那座城市。',
    collocations: [
      { en: 'never mind', zh: '没关系' },
      { en: 'never again', zh: '再也不' },
    ],
  },
  on: {
    word: 'on',
    us: 'ɑːn',
    uk: 'ɒn',
    senses: [{ pos: 'prep.', zh: '在…上；关于；在（某一天）' }],
  },
  one: {
    word: 'one',
    us: 'wʌn',
    uk: 'wʌn',
    senses: [
      { pos: 'num.', zh: '一；一个' },
      { pos: 'pron.', zh: '一个人；某一个' },
    ],
  },
  open: {
    word: 'open',
    us: 'ˈoʊpən',
    uk: 'ˈəʊpən',
    senses: [
      { pos: 'v.', zh: '打开；开启；开始' },
      { pos: 'adj.', zh: '开着的；开放的' },
    ],
    example: 'She opened the window to let in some air.',
    exampleZh: '她打开窗户，好让空气进来。',
    collocations: [
      { en: 'open up', zh: '打开；敞开心扉' },
      { en: 'open the door', zh: '开门' },
    ],
    forms: ['opens', 'opened', 'opening'],
  },
  quietly: {
    word: 'quietly',
    us: 'ˈkwaɪətli',
    uk: 'ˈkwaɪətli',
    senses: [{ pos: 'adv.', zh: '安静地；悄悄地' }],
    example: 'She closed the door quietly behind her.',
    exampleZh: '她随手轻轻把门带上。',
    collocations: [{ en: 'speak quietly', zh: '轻声说话' }],
  },
  refuse: {
    word: 'refuse',
    us: 'rɪˈfjuːz',
    uk: 'rɪˈfjuːz',
    senses: [{ pos: 'v.', zh: '拒绝；不愿' }],
    example: 'He refused to answer the question.',
    exampleZh: '他拒绝回答这个问题。',
    collocations: [
      { en: 'refuse to do sth.', zh: '拒绝做某事' },
      { en: 'flatly refuse', zh: '断然拒绝' },
    ],
    forms: ['refuses', 'refused', 'refusing'],
  },
  see: {
    word: 'see',
    us: 'siː',
    uk: 'siː',
    senses: [
      { pos: 'v.', zh: '看见' },
      { pos: 'v.', zh: '明白，理解' },
    ],
    example: 'I see what you mean.',
    exampleZh: '我明白你的意思。',
    collocations: [
      { en: 'see a doctor', zh: '去看医生' },
      { en: 'I see.', zh: '我明白了。' },
    ],
    forms: ['sees', 'saw', 'seen', 'seeing'],
  },
  sense: {
    word: 'sense',
    us: 'sens',
    uk: 'sens',
    senses: [
      { pos: 'n.', zh: '意义；道理' },
      { pos: 'n.', zh: '感觉，感官' },
    ],
    example: 'What you say makes sense.',
    exampleZh: '你说的有道理。',
    collocations: [
      { en: 'make sense', zh: '讲得通；有意义' },
      { en: 'a sense of humor', zh: '幽默感' },
    ],
    forms: ['senses'],
  },
  sentence: {
    word: 'sentence',
    us: 'ˈsentəns',
    uk: 'ˈsentəns',
    senses: [
      { pos: 'n.', zh: '句子' },
      { pos: 'v.', zh: '判决，宣判' },
    ],
    example: 'Read the sentence aloud.',
    exampleZh: '把这个句子大声读出来。',
    collocations: [
      { en: 'make a sentence', zh: '造句' },
      { en: 'topic sentence', zh: '主题句' },
    ],
    forms: ['sentences'],
  },
  sound: {
    word: 'sound',
    us: 'saʊnd',
    uk: 'saʊnd',
    senses: [
      { pos: 'n.', zh: '声音，响声' },
      { pos: 'v.', zh: '听起来' },
    ],
    example: 'That sounds like a good idea.',
    exampleZh: '那听起来是个好主意。',
    collocations: [
      { en: 'sound like', zh: '听起来像' },
      { en: 'safe and sound', zh: '安然无恙' },
    ],
    forms: ['sounds', 'sounded', 'sounding'],
  },
  stay: {
    word: 'stay',
    us: 'steɪ',
    uk: 'steɪ',
    senses: [
      { pos: 'v.', zh: '停留；保持' },
      { pos: 'n.', zh: '逗留，暂住' },
    ],
    example: 'Please stay here until I come back.',
    exampleZh: '请待在这儿，直到我回来。',
    collocations: [
      { en: 'stay up', zh: '熬夜' },
      { en: 'stay at home', zh: '待在家里' },
    ],
    forms: ['stays', 'stayed', 'staying'],
  },
  strange: {
    word: 'strange',
    us: 'streɪndʒ',
    uk: 'streɪndʒ',
    senses: [
      { pos: 'adj.', zh: '奇怪的，不寻常的' },
      { pos: 'adj.', zh: '陌生的' },
    ],
    example: 'I heard a strange noise last night.',
    exampleZh: '昨晚我听到一个奇怪的声音。',
    collocations: [
      { en: 'strange to say', zh: '说来奇怪' },
      { en: 'feel strange', zh: '感觉不自在' },
    ],
  },
  the: {
    word: 'the',
    us: 'ðə',
    uk: 'ðə',
    senses: [{ pos: 'art.', zh: '这个；那个（定冠词，指已知或特定的人或物）' }],
  },
  then: {
    word: 'then',
    us: 'ðen',
    uk: 'ðen',
    senses: [
      { pos: 'adv.', zh: '然后；那时' },
      { pos: 'adj.', zh: '当时的' },
    ],
  },
  to: {
    word: 'to',
    us: 'tuː',
    uk: 'tuː',
    senses: [
      { pos: 'prep.', zh: '到，向，朝' },
      { pos: 'part.', zh: '（不定式符号，后接动词原形）' },
    ],
  },
  window: {
    word: 'window',
    us: 'ˈwɪndoʊ',
    uk: 'ˈwɪndəʊ',
    senses: [
      { pos: 'n.', zh: '窗户' },
      { pos: 'n.', zh: '（电脑的）窗口' },
    ],
    example: 'He sat by the window and watched the rain.',
    exampleZh: '他坐在窗边看雨。',
    collocations: [
      { en: 'window seat', zh: '靠窗座位' },
      { en: 'out of the window', zh: '往窗外' },
    ],
    forms: ['windows'],
  },
  world: {
    word: 'world',
    us: 'wɜːrld',
    uk: 'wɜːld',
    senses: [
      { pos: 'n.', zh: '世界；世人' },
      { pos: 'n.', zh: '领域，界' },
    ],
    example: 'She has travelled around the world.',
    exampleZh: '她走遍了世界各地。',
    collocations: [
      { en: 'around the world', zh: '全世界' },
      { en: 'the real world', zh: '现实世界' },
    ],
    forms: ['worlds'],
  },
  you: {
    word: 'you',
    us: 'juː',
    uk: 'juː',
    senses: [{ pos: 'pron.', zh: '你；你们' }],
  },
  your: {
    word: 'your',
    us: 'jʊr',
    uk: 'jɔː',
    senses: [{ pos: 'det.', zh: '你的；你们的' }],
  },
};

/**
 * 词性变化（派生词）：只列真正由这个词派生出来的常用词；没有就不列。
 * 展示在词卡的「词性变化」里，和 forms（时态/复数变形，仅用于查词）区分开。
 */
const DERIVATIVES: Record<string, Derivative[]> = {
  be: [{ pos: 'n.', word: 'being', zh: '存在；生命体' }],
  first: [{ pos: 'adv.', word: 'firstly', zh: '首先（用于列举）' }],
  language: [{ pos: 'adj.', word: 'linguistic', zh: '语言的；语言学的' }],
  learn: [
    { pos: 'n.', word: 'learning', zh: '学习；学问' },
    { pos: 'n.', word: 'learner', zh: '学习者' },
    { pos: 'adj.', word: 'learned', zh: '有学问的' },
  ],
  like: [
    { pos: 'n.', word: 'liking', zh: '喜爱' },
    { pos: 'n.', word: 'likeness', zh: '相似；肖像' },
    { pos: 'adj.', word: 'likely', zh: '可能的' },
  ],
  look: [{ pos: 'n.', word: 'lookout', zh: '瞭望；守望' }],
  make: [
    { pos: 'n.', word: 'maker', zh: '制造者' },
    { pos: 'n.', word: 'making', zh: '制作；形成' },
  ],
  memory: [
    { pos: 'v.', word: 'memorize', zh: '记住；背下' },
    { pos: 'adj.', word: 'memorable', zh: '难忘的' },
    { pos: 'adj.', word: 'memorial', zh: '纪念的' },
  ],
  open: [
    { pos: 'n.', word: 'opening', zh: '开口；开幕' },
    { pos: 'n.', word: 'opener', zh: '开瓶器；开启者' },
    { pos: 'adv.', word: 'openly', zh: '公开地；坦率地' },
  ],
  quietly: [
    { pos: 'adj.', word: 'quiet', zh: '安静的' },
    { pos: 'n.', word: 'quietness', zh: '安静' },
  ],
  refuse: [{ pos: 'n.', word: 'refusal', zh: '拒绝' }],
  sense: [
    { pos: 'adj.', word: 'sensible', zh: '明智的；合理的' },
    { pos: 'adj.', word: 'sensitive', zh: '敏感的' },
    { pos: 'adj.', word: 'senseless', zh: '无意义的；失去知觉的' },
    { pos: 'n.', word: 'sensation', zh: '感觉；轰动' },
  ],
  sound: [
    { pos: 'adv.', word: 'soundly', zh: '酣畅地；彻底地' },
    { pos: 'n.', word: 'soundness', zh: '健全；合理性' },
  ],
  strange: [
    { pos: 'n.', word: 'stranger', zh: '陌生人' },
    { pos: 'adv.', word: 'strangely', zh: '奇怪地' },
  ],
  world: [{ pos: 'adj.', word: 'worldly', zh: '世俗的；尘世的' }],
};

for (const [word, list] of Object.entries(DERIVATIVES)) {
  const entry = DICTIONARY[word];
  if (entry) entry.derivatives = list;
}

const formIndex = new Map<string, string>();
for (const entry of Object.values(DICTIONARY)) {
  formIndex.set(entry.word.toLowerCase(), entry.word);
  for (const form of entry.forms ?? []) {
    formIndex.set(form.toLowerCase(), entry.word);
  }
}

const SUFFIX_RULES: [RegExp, (stem: string) => string][] = [
  [/ies$/, (s) => `${s.slice(0, -3)}y`],
  [/ied$/, (s) => `${s.slice(0, -3)}y`],
  [/ing$/, (s) => s.slice(0, -3)],
  [/ing$/, (s) => `${s.slice(0, -3)}e`],
  [/ed$/, (s) => s.slice(0, -2)],
  [/ed$/, (s) => `${s.slice(0, -2)}e`],
  [/es$/, (s) => s.slice(0, -2)],
  [/s$/, (s) => s.slice(0, -1)],
  [/ly$/, (s) => s.slice(0, -2)],
  [/er$/, (s) => s.slice(0, -2)],
  [/est$/, (s) => s.slice(0, -3)],
];

/** 把句子切成「单词 / 非单词」片段，并记录字符位置（用于朗读高亮定位）。 */
export function lookup(word: string): WordEntry | null {
  const lower = word.toLowerCase().replace(/[’']/g, "'");
  const direct = formIndex.get(lower) ?? formIndex.get(lower.replace(/'s$/, ''));
  if (direct) return DICTIONARY[direct];

  const candidates = new Set<string>();
  for (const [pattern, reduce] of SUFFIX_RULES) {
    if (pattern.test(lower)) {
      const stem = reduce(lower);
      candidates.add(stem);
      // 双写辅音：stopped -> stop
      if (/([b-df-hj-np-tv-z])\1$/.test(stem)) candidates.add(stem.slice(0, -1));
      candidates.add(`${stem}e`);
    }
  }
  for (const candidate of candidates) {
    const hit = formIndex.get(candidate);
    if (hit) return DICTIONARY[hit];
  }
  return null;
}
