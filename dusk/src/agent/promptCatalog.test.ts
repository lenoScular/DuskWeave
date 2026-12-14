import type { ToolInfo } from '@earendil-works/pi-coding-agent';
import { describe, expect, it } from 'vitest';
import {
  type CatalogSkill,
  type CatalogTool,
  promptCatalogExtension,
  renderSkillsSection,
  renderToolCatalogSection,
} from './promptCatalog';

const tool = (name: string, description: string, namespace?: string): CatalogTool => ({
  name,
  description,
  ...(namespace ? { namespace: { name: namespace, description: `${namespace} server` } } : {}),
});

const skill = (name: string, description: string, extra: Partial<CatalogSkill> = {}) => ({
  name,
  description,
  filePath: `/skills/${name}/SKILL.md`,
  ...extra,
});

describe('renderToolCatalogSection', () => {
  it('内置浏览器只列已选工具名，不复述 schema；同名的第三方描述仍保留', () => {
    const tools = [
      tool('browser_navigate', 'Navigate using the built-in browser.'),
      tool('browser_snapshot', 'Read a long snapshot.'),
      tool('browser_click', 'Custom action.', 'external'),
      tool('goal_wait', 'Pause the active session goal to WAIT for an external event.'),
    ];
    const text = renderToolCatalogSection(tools) ?? '';
    expect(text).toBe(renderToolCatalogSection(tools.reverse()));
    expect(text).toContain('browser_navigate');
    expect(text).toContain('browser_snapshot');
    expect(text).toContain('browser_click: Custom action.');
    expect(text).toContain('goal_wait');
    expect(text).not.toMatch(/browser_fill|goal_complete|long snapshot|Pause the active/);
  });

  it('没有额外工具时不出段', () => {
    expect(renderToolCatalogSection([])).toBeUndefined();
  });

  it('按来源分组，只保留描述首句，顺序与输入无关', () => {
    const tools = [
      tool('web_search', 'Search the web. Returns a summary and URLs.'),
      tool('mcp__docs__search', 'Find docs pages. Extra detail here.', 'mcp__docs'),
      tool('mcp__docs__get', 'Fetch one page.', 'mcp__docs'),
    ];
    const section = renderToolCatalogSection(tools) ?? '';
    expect(section).toBe(renderToolCatalogSection([...tools].reverse()));
    expect(section).toContain('mcp__docs — mcp__docs server');
    expect(section).toContain('- mcp__docs__search: Find docs pages.');
    expect(section).not.toContain('Extra detail');
    expect(section).toContain('- web_search: Search the web.');
    expect(section.indexOf('mcp__docs__get')).toBeLessThan(section.indexOf('mcp__docs__search'));
  });

  it('超长描述截断，总量超预算时汇总剩余工具名', () => {
    const long = renderToolCatalogSection([tool('t', 'x'.repeat(500))]) ?? '';
    const line = long.split('\n').find((row) => row.startsWith('- t:')) ?? '';
    expect(line.length).toBeLessThanOrEqual(170);
    const many = Array.from({ length: 200 }, (_, i) =>
      tool(`tool_${String(i).padStart(3, '0')}`, 'y'.repeat(150))
    );
    const section = renderToolCatalogSection(many) ?? '';
    expect(section.length).toBeLessThanOrEqual(8000);
    expect(section).toMatch(/\+\d+ more/);
  });
});

describe('renderSkillsSection', () => {
  it('同根标准路径只写一次，目录可还原，触发条件仍可见；异形文件保留完整路径', () => {
    const root = '/Users/test/Projects/project with spaces/.agents/skills';
    const skills = ['a', 'b', 'c'].map((name) =>
      skill(name, `Use for ${name}. ${'x'.repeat(500)}`, { filePath: `${root}/${name}/SKILL.md` })
    );
    const text = renderSkillsSection(skills, 'read') ?? '';
    expect(text.split(root)).toHaveLength(2);
    expect(text).toContain(`${root}/{name}/SKILL.md`);
    for (const { name } of skills) expect(text).toContain(`Use for ${name}.`);
    expect(text.length).toBeLessThan(850);
    const mixed = renderSkillsSection(
      [...skills, skill('d', 'special', { filePath: '/opt/z.md' })],
      'read'
    );
    expect(mixed).toContain('/opt/z.md');
    expect(mixed).toContain(root);
  });

  it('没有可见 skill 或没有读文件工具时不出段', () => {
    expect(renderSkillsSection([], 'read')).toBeUndefined();
    expect(renderSkillsSection([skill('a', 'A')], undefined)).toBeUndefined();
    expect(
      renderSkillsSection([skill('a', 'A', { disableModelInvocation: true })], 'read')
    ).toBeUndefined();
  });

  it('列出名称、路径与截断后的描述，并要求先读后做', () => {
    const section =
      renderSkillsSection(
        [skill('zeta', 'Z skill'), skill('alpha', `Use when ${'w'.repeat(600)}`)],
        'read'
      ) ?? '';
    expect(section).toContain('/skills/alpha/SKILL.md');
    expect(section.indexOf('alpha')).toBeLessThan(section.indexOf('zeta'));
    const alpha = section.split('\n').find((row) => row.includes('/skills/alpha/')) ?? '';
    expect(alpha.length).toBeLessThanOrEqual(400);
    expect(section).toMatch(/\bread\b/);
    expect(renderSkillsSection([skill('a', 'A')], 'bash')).toMatch(/\bbash\b/);
  });

  it('只有 skill_read 时按名字读，且不暴露文件路径', () => {
    const section =
      renderSkillsSection([skill('deploy-check', '发布前跑一遍')], 'skill_read') ?? '';
    expect(section).toContain('skill_read');
    expect(section).toContain('deploy-check');
    expect(section).not.toContain('/skills/deploy-check/SKILL.md');
  });
});

describe('promptCatalogExtension', () => {
  type StartHandler = (event: { systemPromptOptions: Record<string, unknown> }) => unknown;

  function run(options: Record<string, unknown>, all: Partial<ToolInfo>[]) {
    let handler: StartHandler | undefined;
    const pi = {
      on: (name: string, fn: StartHandler) => {
        if (name === 'before_agent_start') handler = fn;
      },
      getAllTools: () => all,
    };
    promptCatalogExtension.factory(pi as never);
    const systemPromptOptions = { sections: {}, toolSnippets: {}, skills: [], ...options };
    handler?.({ systemPromptOptions });
    return systemPromptOptions.sections as Record<string, string>;
  }

  it('只为已激活且未进 <tools> 的工具建目录，并替换 skills 段', () => {
    const sections = run(
      {
        selectedTools: ['read', 'mcp__docs__search', 'web_search'],
        toolSnippets: { read: 'Read file contents' },
        skills: [skill('alpha', 'Alpha skill')],
      },
      [
        { name: 'read', description: 'Read a file.' },
        { name: 'mcp__docs__search', description: 'Find docs.', namespace: { name: 'mcp__docs' } },
        { name: 'web_search', description: 'Search the web.' },
        { name: 'browser_click', description: 'Click.' },
      ]
    );
    expect(sections.tool_catalog).toContain('mcp__docs__search');
    expect(sections.tool_catalog).toContain('web_search');
    expect(sections.tool_catalog).not.toContain('browser_click');
    expect(sections.tool_catalog).not.toContain('- read:');
    expect(sections.skills).toContain('/skills/alpha/SKILL.md');
  });

  it('无额外工具、无 skill 时只留短文档指引，尊重自定义人设和扩展已有的 docs', () => {
    const sections = run({ selectedTools: ['read'], toolSnippets: { read: 'x' } }, [
      { name: 'read', description: 'Read a file.' },
    ]);
    expect(Object.keys(sections)).toEqual(['docs']);
    expect(sections.docs).toMatch(/Pi.*docs/);
    expect(sections.docs.length).toBeLessThan(500);
    expect(run({ selectedTools: [], customPrompt: 'custom' }, [])).toEqual({});
    expect(run({ selectedTools: [], sections: { docs: 'mine' } }, [])).toEqual({ docs: 'mine' });
  });

  it('秘书会话没有 read / bash，靠 skill_read 出 skills 段', () => {
    const sections = run(
      {
        selectedTools: ['skill_read', 'session_list'],
        toolSnippets: { session_list: 'List sessions' },
        skills: [skill('deploy-check', '发布前跑一遍')],
      },
      [{ name: 'skill_read', description: 'Read a skill.' }]
    );
    expect(sections.skills).toContain('skill_read');
    expect(sections.skills).toContain('deploy-check');
  });
});
