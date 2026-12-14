import {
  getPackageDir,
  type InlineExtension,
  type ToolInfo,
} from '@earendil-works/pi-coding-agent';
import { oneLine } from './mcpNames';

export type CatalogTool = Pick<ToolInfo, 'name' | 'description' | 'namespace'>;
export interface CatalogSkill {
  name: string;
  description: string;
  filePath: string;
  disableModelInvocation?: boolean;
}

const TOOL_LINE_MAX = 160;
const SKILL_DESCRIPTION_MAX = 160;
const CATALOG_MAX = 7600;
const BUILT_IN = 'built-in';

const CATALOG_INTRO =
  'Also available by source. Prefer purpose-built tools over approximations with bash, read or grep.';

function firstSentence(text: string): string {
  const line = oneLine(text, 1000);
  const end = line.search(/[.!?。！？](\s|$)/);
  return end < 0 ? line : line.slice(0, end + 1);
}

/** 未进 <tools> 的已激活工具，按 namespace 分组；排序稳定，避免无谓地改动缓存前缀。 */
export function renderToolCatalogSection(tools: readonly CatalogTool[]): string | undefined {
  if (tools.length === 0) return undefined;
  const groups = new Map<string, { summary?: string; tools: CatalogTool[] }>();
  for (const item of tools) {
    const key = item.namespace?.name ?? BUILT_IN;
    const group = groups.get(key) ?? { summary: item.namespace?.description, tools: [] };
    group.tools.push(item);
    groups.set(key, group);
  }
  const keys = [...groups.keys()].sort((a, b) =>
    a === BUILT_IN ? 1 : b === BUILT_IN ? -1 : a.localeCompare(b)
  );
  const lines = [CATALOG_INTRO];
  let size = CATALOG_INTRO.length;
  const skipped: string[] = [];
  for (const key of keys) {
    const group = groups.get(key)!;
    const summary = group.summary && group.summary !== key ? oneLine(group.summary, 120) : '';
    const header = `\n${key}${summary ? ` — ${summary}` : ''}`;
    // 内置系列的详细用法已在模型可见的 schema 中；保留完整工具名，不对 MCP 做前缀推断。
    const rows: { names: string[]; text: string }[] = [];
    const browser: string[] = [];
    const goals: string[] = [];
    for (const item of [...group.tools].sort((a, b) => a.name.localeCompare(b.name))) {
      if (!item.namespace && /^browser_[a-z_]+$/.test(item.name)) browser.push(item.name);
      else if (!item.namespace && /^goal_(complete|blocked|wait)$/.test(item.name))
        goals.push(item.name);
      else
        rows.push({
          names: [item.name],
          text: oneLine(`- ${item.name}: ${firstSentence(item.description)}`, TOOL_LINE_MAX),
        });
    }
    if (browser.length) rows.push({ names: browser, text: `- Web UI: ${browser.join(', ')}` });
    if (goals.length) rows.push({ names: goals, text: `- Active goal only: ${goals.join(', ')}` });
    let headed = false;
    for (const row of rows) {
      const cost = row.text.length + 1 + (headed ? 0 : header.length + 1);
      if (skipped.length > 0 || size + cost > CATALOG_MAX) {
        skipped.push(...row.names);
        continue;
      }
      if (!headed) lines.push(header);
      headed = true;
      lines.push(row.text);
      size += cost;
    }
  }
  if (skipped.length > 0) {
    lines.push(oneLine(`\n+${skipped.length} more: ${skipped.join(', ')}`, 300));
  }
  return lines.join('\n');
}

/** 只有能从名称逐字恢复真实路径的条目才能共享路径模板。 */
function skillPathTemplate(skill: CatalogSkill): string | undefined {
  if (!/^[\w-]{1,64}$/.test(skill.name)) return;
  const sep = skill.filePath.endsWith('\\SKILL.md') ? '\\' : '/';
  const suffix = `${sep}${skill.name}${sep}SKILL.md`;
  if (!skill.filePath.endsWith(suffix)) return;
  return `${skill.filePath.slice(0, -suffix.length)}${sep}{name}${sep}SKILL.md`;
}

/** 替换 pi 默认 skills 段：描述截短以减少稀释，并要求命中时先读 SKILL.md。 */
export function renderSkillsSection(
  skills: readonly CatalogSkill[],
  readTool: 'read' | 'bash' | 'skill_read' | undefined
): string | undefined {
  const visible = skills
    .filter((item) => !item.disableModelInvocation)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!readTool || visible.length === 0) return undefined;
  const byName = readTool === 'skill_read';
  const templates = new Map<string, number>();
  if (!byName) {
    for (const skill of visible) {
      const template = skillPathTemplate(skill);
      if (template) templates.set(template, (templates.get(template) ?? 0) + 1);
    }
  }
  const common = [...templates]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])[0]?.[0];
  return [
    `Before work, open and follow matching skills once per task via ${byName ? 'skill_read by name' : readTool}. Resolve relative paths from the skill directory.`,
    ...(common ? [`Unless [file] is given, substitute the skill name in ${common}`] : []),
    ...visible.map((item) => {
      const path =
        byName || (common && skillPathTemplate(item) === common) ? '' : ` [${item.filePath}]`;
      return `- ${oneLine(item.name, 64)}${path} — ${oneLine(item.description, SKILL_DESCRIPTION_MAX)}`;
    }),
  ].join('\n');
}

export const promptCatalogExtension = {
  name: 'prompt-catalog',
  hidden: true,
  factory: (pi) => {
    pi.on('before_agent_start', (event) => {
      const options = event.systemPromptOptions;
      // 用 Pi 的具名段覆盖默认长索引，避免替换整个提示词或影响工具准则。
      if (!options.customPrompt && options.forceSystemPrompt === undefined) {
        options.sections.docs ??= `Only for Pi harness questions or changes: read relevant docs and examples under ${getPackageDir()}.`;
      }
      const active = new Set(options.selectedTools);
      const extra = pi
        .getAllTools()
        .filter((item) => active.has(item.name) && !options.toolSnippets[item.name]);
      const catalog = renderToolCatalogSection(extra);
      if (catalog) options.sections.tool_catalog = catalog;
      // 秘书会话没有 read / bash，只有 skill_read：不认它整段 skills 会消失
      const readTool =
        (['read', 'bash'] as const).find((name) => active.has(name)) ??
        (active.has('skill_read') ? ('skill_read' as const) : undefined);
      const skills = renderSkillsSection(options.skills, readTool);
      if (skills) options.sections.skills = skills;
    });
  },
} satisfies InlineExtension;
