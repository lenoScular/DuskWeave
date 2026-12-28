export interface DuskAssignment {
  memberId: string;
  task: string;
  after?: string[];
  optional?: true;
  draft?: true;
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
