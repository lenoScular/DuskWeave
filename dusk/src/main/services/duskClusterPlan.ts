import { type DuskWriting, parseDuskWriting } from '@shared/duskWriting';

export interface DuskAssignment {
  memberId: string;
  task: string;
  after?: string[];
  optional?: true;
  draft?: true;
}

/** 兼容老主控明确给出的“安排五位主笔各写一章，另设一位统稿”。不能仅凭“写五章”猜人数。 */
function chapterInstruction(task: string) {
  const text = task.split('<mentioned-file ', 1)[0];
  if (
    /(?:不(?:要|必|需要|允许)|不得|禁止|无需)[^。；，\n]{0,16}(?:主笔|统稿|审校|校对|分工)|(?:仅讨论|只讨论|假如|举例|同一(?:个|份)?文件|单一文件|合写|续写|从第|接着第|接续)/u.test(
      text
    )
  )
    return;
  const match =
    /(?:^|[。；;：:，,\n])\s*(?:\d+[.、]\s*)?(?:请)?(?:安排|分配|指定|由)?\s*([0-9]{1,2}|[一二两三四五六七八九十])\s*(?:位|名|个)主笔\s*(?:各写|每人写|各负责|各撰写)\s*[一1]章(?:[，,。；;\s]|$)/u.exec(
      text
    );
  if (!match) return;
  const writers =
    Number(match[1]) || '零一二三四五六七八九十'.indexOf(match[1].replace('两', '二'));
  const review =
    /(?:另设|再设|另派|再派|另安排|另由|另加|加|另请|另)?\s*[一1]\s*(?:位|名|个)(?:统稿|审校|校对|总编)/u.test(
      text
    );
  return { writers, review };
}

/** 显式分工先核人数和身份，再一次性构造依赖；不会在部分开工后补派。 */
export function writingPlan(
  task: string,
  order: DuskWriting | undefined,
  available: string[],
  limit: number
): { assignments: DuskAssignment[] } | { error: string } | undefined {
  const explicit = chapterInstruction(task);
  if (!order && !explicit) return;
  const parsed = order ? parseDuskWriting(order) : undefined;
  if (order && !parsed) return { error: '分章工单为空、重复、超长或人数不合法' };
  if (
    parsed &&
    explicit &&
    (parsed.chapters.length !== explicit.writers || (explicit.review && !parsed.review))
  )
    return { error: '工单人数与委托指定的主笔或统稿人数不一致' };
  const count = parsed?.chapters.length ?? explicit?.writers ?? 0;
  if (parsed && count > 1) {
    if (
      /(?:写入|写到|保存到|合写|在)同一(?:个|份)?文件/u.test(task.split('<mentioned-file ', 1)[0])
    )
      return { error: '多个主笔不能同时写同一文件，请分开交稿' };
    const numbers = new Set<number>();
    for (const chapter of parsed.chapters) {
      const number = /^第\s*(\d+|[一二两三四五六七八九十])\s*章/u.exec(chapter)?.[1];
      if (!number) continue;
      const n = /^\d+$/u.test(number)
        ? Number(number)
        : '零一二三四五六七八九十'.indexOf(number.replace('两', '二'));
      if (numbers.has(n)) return { error: `第 ${n} 章重复分派，请为每章指定一位主笔` };
      numbers.add(n);
    }
  }
  const review =
    parsed?.review ??
    (explicit?.review
      ? '对照原要求，统一专名、时间线、人物设定和文风，逐章列出冲突与必要修改。'
      : undefined);
  const total = count + (review ? 1 : 0);
  if (count < 1 || total > limit)
    return {
      error: `需要 ${total} 位成员（主笔 ${count} 位${review ? '，统稿 1 位' : ''}），可用 ${limit} 位`,
    };
  const ids = parsed?.memberIds ?? available.slice(0, total);
  if (
    ids.length !== total ||
    ids.some((id) => !available.includes(id)) ||
    new Set(ids).size !== total
  )
    return { error: '指定成员不属于受邀集群、是代表或重复' };
  const writers = ids.slice(0, count);
  const assignments: DuskAssignment[] = writers.map((memberId, i) => ({
    memberId,
    draft: true,
    task: `主笔 ${i + 1}/${count}：${parsed?.chapters[i] ?? `只写第${i + 1}章，按委托中对应章节细纲执行。`}\n遵守统一设定与衔接，只交自己的章节，不改共享文件或其他章节。未要求写文件时直接回传正文。`,
  }));
  if (review)
    assignments.push({
      memberId: ids[count],
      task: `统稿审校：${review}\n只回报逐章校对依据和局部建议，不另写全文，不直接覆盖原稿。`,
      after: writers,
    });
  return { assignments };
}

/** 只公开稳定错误类别，不回显网关返回的正文、路径或密钥。 */
export function clusterFailure(error: unknown) {
  const e = error instanceof Error ? error.message : '';
  if (/\b(?:401|403)\b|unauthorized|invalid[ _-]?(?:api[ _-]?)?key|forbidden/i.test(e))
    return { reason: '模型鉴权失败，请检查模型配置', retry: false };
  if (/\b429\b|rate.limit/i.test(e)) return { reason: '模型服务限流，请稍后再试', retry: false };
  if (/quota|insufficient|balance|额度|余额/i.test(e))
    return { reason: '模型额度不可用', retry: false };
  if (/timed? ?out|timeout/i.test(e)) return { reason: '模型响应超时', retry: true };
  if (/empty completion|empty response|length limit/i.test(e))
    return { reason: '模型未返回正文，可能已用尽输出预算', retry: true };
  if (/fetch failed|network|ECONN|\b50[0234]\b/i.test(e))
    return { reason: '模型服务暂不可用', retry: true };
  if (/context.length|context window/i.test(e))
    return { reason: '模型上下文不足，请缩短任务', retry: false };
  return { reason: '未收到可用的模型响应，请检查模型和连接', retry: false };
}

export function parseDuskClusterPlan(
  text: string,
  memberIds: ReadonlySet<string>,
  limit: number
): DuskAssignment[] | null {
  if (text.length > 24_000) return null;
  try {
    const json = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    const parsed: unknown = JSON.parse(json);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('assignments' in parsed) ||
      Object.keys(parsed).length !== 1 ||
      !Array.isArray(parsed.assignments) ||
      parsed.assignments.length > limit
    )
      return null;
    const seen = new Set<string>();
    const required = new Set<string>();
    const assignments: DuskAssignment[] = [];
    for (const row of parsed.assignments as unknown[]) {
      if (
        !row ||
        typeof row !== 'object' ||
        !('memberId' in row) ||
        !('task' in row) ||
        Object.keys(row).some(
          (k) => !['memberId', 'task', 'after', 'optional', 'draft'].includes(k)
        ) ||
        typeof row.memberId !== 'string' ||
        typeof row.task !== 'string'
      )
        return null;
      const task = row.task.trim();
      if (!task || task.length > 3_000 || !memberIds.has(row.memberId) || seen.has(row.memberId))
        return null;
      const after = 'after' in row ? row.after : undefined;
      if (
        after !== undefined &&
        (!Array.isArray(after) ||
          !after.length ||
          after.length > required.size ||
          new Set(after).size !== after.length ||
          !after.every((id) => required.has(id)))
      )
        return null;
      if (
        ('optional' in row && typeof row.optional !== 'boolean') ||
        ('draft' in row && typeof row.draft !== 'boolean')
      )
        return null;
      const optional = 'optional' in row && row.optional === true;
      const draft = 'draft' in row && row.draft === true;
      if (optional && (draft || after)) return null;
      seen.add(row.memberId);
      if (!optional) required.add(row.memberId);
      assignments.push({
        memberId: row.memberId,
        task,
        ...(after ? { after } : {}),
        ...(optional ? { optional: true } : {}),
        ...(draft ? { draft: true } : {}),
      });
    }
    return seen.size && !required.size ? null : assignments;
  } catch {
    return null;
  }
}

/** 只允许原委托中独立、明确的非必需文本建议。不能让模型自己声明的 optional 跳过验收。 */
export function explicitSuggestion(task: string, part: string) {
  return (
    task
      .split('<mentioned-file ', 1)[0]
      .split(/[，,。；;！!\n]/u)
      .some((s) => s.trim() === part) &&
    /^(?:可选[：:]|有余力再|有空再|如果方便再|optional:\s*)\S/iu.test(part) &&
    !/(?:必须|务必|核对|审校|查证|执行|改写|文件|生成图片|命令|提交|保存|写入|\b(?:file|run|write|verify)\b)/iu.test(
      part
    )
  );
}

export function mayAnswerDirectly(task: string) {
  return (
    task.length <= 900 &&
    /(?:润色|翻译|改写|一句|短句|短文|文案|标题|取名|起名|概括|缩写|标语|措辞|口语化|rephrase|translate|paraphrase|tagline)/iu.test(
      task
    ) &&
    !/(?:文件|写入|保存|落盘|目录|附件|工具|命令|运行|执行|脚本|代码|读取|查阅|检索|联网|搜索|打开|修改|出图|绘制|图片|生图|审校|校对|评审|核实|确认|核对|检查|验证|分工|协作|并行|多[人位]|独立|成员|\.\w+\b|[/\\]|\b(?:run|save|write|edit|file|open|review|verify|search|team|tool|image|check)\b)/iu.test(
      task
    )
  );
}

export function parseDirectAnswer(raw: string) {
  if (raw.length > 12000) return;
  try {
    const value: unknown = JSON.parse(
      raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1')
    );
    if (
      value &&
      typeof value === 'object' &&
      Object.keys(value).length === 2 &&
      'answer' in value &&
      typeof value.answer === 'string' &&
      value.answer.trim() &&
      value.answer.length <= 8000 &&
      'check' in value &&
      typeof value.check === 'string' &&
      value.check.trim() &&
      value.check.length <= 600
    )
      return { answer: value.answer.trim(), check: value.check.trim() };
  } catch {
    return;
  }
}
