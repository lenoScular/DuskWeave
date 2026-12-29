// 供画板复用的同一场虚构对话；只列演示所需的原文片段。
export const fmt = (value: number) => value.toLocaleString('zh-CN');
export const refId = (n: number) => `#${String(n).padStart(4, '0')}`;
export const taskGoal = '补齐模型连接失败时的提示和恢复路径';
export const constraint = '只出设计图，确认后再改功能。';
export const safeText = '错误提示不能出现密钥，服务地址也只保留域名。';
export const posts = [
  { id: 7, who: '我', time: '19:40', text: constraint, size: 22 },
  { id: 18, who: '我', time: '20:08', text: safeText + '网络断开时要能重试，密钥过期就引导我去设置。', size: 58 },
  {
    id: 19,
    who: '云深',
    time: '20:09',
    text: '把错误分成网络、鉴权和额度三类。网络错误保留当前输入，鉴权失败跳转到对应服务，不自动重试。',
    size: 96,
  },
  { id: 20, who: '我', time: '20:10', text: '可以，余额不足时也别反复请求，给一个查看用量的入口。', size: 42 },
  { id: 48, who: '云深', time: '20:38', text: '三类错误都已标注对应动作。以上是交互方案，还没有接入真实服务。', size: 52 },
  { id: 52, who: '我', time: '20:44', text: '没有可选模型时，保留手动输入。重新拉取也不要影响已选的模型。', size: 46 },
  { id: 64, who: '云深', time: '21:02', text: '空状态、筛选无结果和重新拉取的界面已核对，保留手动添加入口。', size: 55 },
  { id: 76, who: '我', time: '21:16', text: '再核对一下左右两栏的提示。之前对连接失败的要求，哪些还没覆盖？', size: 43 },
  {
    id: 77,
    who: '云深',
    time: '21:17',
    text: '三类错误都已区分。还差窄窗口下的提示，以及重试后保留已选模型的确认。',
    size: 63,
  },
  { id: 78, who: '我', time: '21:18', text: '先看窄窗口。把不显示密钥这条记下来。', size: 28 },
];
export const bands = [
  {
    title: '需求与边界',
    first: 1,
    last: 12,
    size: 3616,
    ref: 7,
    reason: '你已锁定这段要求，自动和手动压缩都会跳过。',
    fact: constraint,
  },
  {
    title: '连接失败的处理方式',
    first: 13,
    last: 48,
    size: 31600,
    ref: 18,
    reason: '三类错误的处理方式已经确认。中间的排查记录不再影响当前排版。',
    fact: '断网保留输入并允许重试；鉴权失败引导至服务设置；额度不足时停止请求。',
    proof: '已核对三类提示的文字与操作，尚未连接真实服务。',
  },
  {
    title: '空状态与恢复',
    first: 49,
    last: 64,
    size: 18200,
    ref: 52,
    reason: '空列表和无搜索结果的区别已确认，列表拉取规则不再变动。',
    fact: '可选区为空时保留手动添加。搜索无结果则提供清空筛选；重新拉取不改动已选项。',
    proof: '已核对桌面稿的三种状态。真实网络重试仍待验证。',
  },
  {
    title: '双栏布局校对',
    first: 65,
    last: 78,
    size: 20200,
    ref: 76,
    reason: '正在讨论窄窗口和重试操作。本轮结束前保留完整对话。',
    fact: '当前目标、待办和工作笔记单独维护，不会写进旧摘要。',
  },
];
export const digestSize = 1200;
export const reduction = (indices: number[]) => indices.reduce((n, i) => n + bands[i].size - digestSize, 0);
export const spanOf = (i: number) => `${refId(bands[i].first)} – ${refId(bands[i].last)}`;
