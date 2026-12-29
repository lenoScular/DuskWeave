// 仅用于画板：空 member 表示集群共享，均使用示例 ID，不依赖真实名册或存储。
export type Scope = { project: string; provider: string; cluster: string; member: string };
export type Card = Scope & {
  id: string; source: string; text: string; kind: string; draft: boolean; suggestion?: string;
};
type Action =
  | { op: 'organize'; ids: string[] }
  | { op: 'publish'; id: string; source: string; kind: string; text: string }
  | { op: 'forget'; id: string };

export function cardsFor(items: Card[], scope: Scope) {
  return items.filter(i => i.project === scope.project && i.provider === scope.provider &&
    i.cluster === scope.cluster && i.member === scope.member);
}

const suggestions: Record<string, string> = {
  retry: '连接失败后保留已填配置，允许在原位置重试。',
  privacy: '错误提示只写原因与下一步，不展示密钥或响应原文。',
  weilan: '重试成功后回到失败前的输入位置。',
  ferry: '冬季末班船固定在 21:40 离开东堤。',
  chapters: '第七章和第八章均不揭晓寄信人的身份。',
  autumn: '写到冬季渡船时，先核对第三章的时刻表。',
};

export function revise(items: Card[], scope: Scope, action: Action): Card[] {
  const visible = cardsFor(items, scope);
  if (action.op === 'organize') {
    return items.map(i => visible.includes(i) && i.draft && !i.suggestion && action.ids.includes(i.id)
      ? { ...i, suggestion: suggestions[i.id] ?? i.text.trim() } : i);
  }
  const old = visible.find(i => i.id === action.id);
  if (action.op === 'forget') return items.filter(i => i !== old);
  const text = action.text.trim();
  if (!text || action.text.length > 400 || (!old && items.some(i => i.id === action.id))) return items;
  const rest = items.filter(i => i !== old);
  if (visible.some(i => i !== old && !i.draft && i.text === text)) return rest;
  return [{ ...scope, id: action.id, source: old?.source ?? action.source, kind: action.kind, text, draft: false }, ...rest];
}

export const writingScope = { project: 'harbor', provider: 'daily', cluster: 'writers', member: '' };
const design = { project: 'dusk', provider: 'daily', cluster: 'design', member: '' };
export const initialCards: Card[] = [
  { ...design, id: 'retry', kind: '交付', text: '连接失败时，保留配置与模型选择，在原处提供重试。', source: 'bridge', draft: true },
  { ...design, id: 'privacy', kind: '经验', text: '错误提示要有原因和下一步，不要把原始响应全部展开。', source: 'field', draft: true },
  { ...design, id: 'weilan', member: 'weilan', kind: '交付', text: '微澜复核了重试后的光标位置，要能继续输入。', source: 'bridge', draft: true },
  { ...design, id: 'labels', kind: '约定与纠正', text: '区分网络、鉴权和额度三类错误。', source: 'field', draft: false },
  { ...writingScope, id: 'letter', kind: '约定与纠正', text: '信封没有署名，暂不揭开寄信人的身份。', source: 'notes', draft: false },
  { ...writingScope, id: 'ferry', kind: '交付', text: '第三章冬季时刻表已核对，末班船 21:40 从东堤出发。', source: 'calendar', draft: true },
];
export const acceptedCards: Card[] = [
  { ...writingScope, id: 'chapters', kind: '交付', text: '复核通过：第七、八章都保留了寄信人的悬念。', source: 'batch', draft: true },
  { ...writingScope, id: 'autumn', member: 'writer', kind: '经验', text: '冬季末班船的时间改过一次，以第三章时刻表为准。', source: 'batch', draft: true },
];

const phases = {
  writing: ['后台分章', '已提交', '处理中', '等待前置'],
  merging: ['统稿中', '已提交', '已提交', '处理中'],
  review: ['代表验收中', '已提交', '已提交', '已提交'],
  lead: ['主控复核中', '已提交', '已提交', '已提交'],
  accepted: ['主控复核通过', '已提交', '已提交', '已提交'],
  stopped: ['已中断', '已提交', '已中断', '已中断'],
  mismatch: ['需修订', '已提交', '未核实', '前置阻塞'],
};
export type Stage = keyof typeof phases;
export type Step = 'next' | 'stop' | 'mismatch' | 'reset';
const next: Partial<Record<Stage, Stage>> = { writing: 'merging', merging: 'review', review: 'lead', lead: 'accepted' };
export function batchView(stage: Stage) {
  const [title, ...labels] = phases[stage];
  return { title, labels, accepted: stage === 'accepted', ended: !next[stage] };
}
export function advance(stage: Stage, step: Step): Stage {
  if (step === 'reset') return 'writing';
  if (step === 'next') return next[stage] ?? stage;
  if (stage !== 'writing') return stage;
  return step === 'stop' ? 'stopped' : 'mismatch';
}
