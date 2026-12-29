import type { DefaultModelRef } from '@shared/defaultModel';
import type { DuskRosterConfig } from '@shared/duskRoster';
import { parseHTML } from 'linkedom';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { flushElectronPersist } from '@/stores/settings/storage';
import { DuskRosterPage } from './DuskRosterPage';

const settings = {
  duskRoster: undefined as DuskRosterConfig | undefined,
  defaultModel: null as DefaultModelRef | null,
  imageGenerationModel: { providerId: 'images', modelId: 'paint' },
  disabledBuiltinTools: [] as string[],
  setDuskRoster: vi.fn((value: DuskRosterConfig) => {
    settings.duskRoster = value;
  }),
};
const artWrite = vi.hoisted(() => vi.fn());
vi.mock('./duskRosterStorage', () => ({
  saveRosterArt: artWrite,
  deleteRosterArt: vi.fn(),
}));
vi.mock('@/stores/settings', () => ({
  useSettingsStore: Object.assign(
    (select: (state: typeof settings) => unknown) => select(settings),
    {
      getState: () => settings,
    }
  ),
}));
vi.mock('@/stores/settings/storage', () => ({ flushElectronPersist: vi.fn() }));
vi.mock('@/stores/modelDirectory/useProviders', () => ({
  useUsableProviders: () => [
    {
      id: 'fixture',
      name: '测试提供商',
      apiKey: 'never-forward-provider-secret',
      models: [
        { id: 'workspace-model', label: '工作区测试模型' },
        { id: 'role-model', label: '角色测试模型' },
      ],
    },
  ],
}));
vi.mock('./WindowChrome', () => ({ WindowControls: () => null }));
vi.mock('./DuskRosterArt', async () => {
  const { duskOriginalArt } = await import('@shared/duskRosterCatalog');
  return {
    DuskStamp: () => null,
    duskArtwork: ({ id }: { id: string }) => duskOriginalArt(id) && { portrait: 'fixture.png' },
    useDuskArtLibrary: () => ({}),
  };
});
vi.mock('@/components/ui/dialog', () => {
  const Wrap = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  return {
    Dialog: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
    DialogPopup: Wrap,
    DialogDescription: Wrap,
    DialogFooter: Wrap,
    DialogHeader: Wrap,
    DialogPanel: Wrap,
    DialogTitle: Wrap,
    DialogClose: Wrap,
  };
});

let dispose: (() => Promise<void>) | undefined;
afterEach(async () => {
  await dispose?.();
  dispose = undefined;
  settings.duskRoster = undefined;
  settings.defaultModel = null;
  settings.setDuskRoster.mockClear();
  settings.disabledBuiltinTools = [];
  artWrite.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderRoster() {
  const { window } = parseHTML('<html><body><div id="root"></div></body></html>');
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = window.document.getElementById('root')! as unknown as HTMLElement;
  const root = createRoot(container);
  dispose = async () => {
    await act(async () => root.unmount());
  };
  const onBack = vi.fn();
  await act(async () => root.render(<DuskRosterPage chromeKind="mac" onBack={onBack} />));
  return { container, window, onBack };
}

async function clickButton(scope: ParentNode, text: string) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.startsWith(text)
  );
  if (!button) throw new Error(`找不到按钮：${text}`);
  await act(async () => button.click());
}

it('打开独立成员角色卡时隐藏名册，编辑和返回保留当前视图及筛选', async () => {
  const { container, window } = await renderRoster();
  const design = [
    ...container.querySelectorAll<HTMLButtonElement>('[aria-label="集群列表"] button'),
  ].find((b) => b.textContent?.startsWith('设计集群'));
  expect(design).toBeDefined();
  await act(async () => design?.click());
  expect([...container.querySelectorAll('th[scope="col"]')].map((th) => th.textContent)).toEqual([
    '角色档案',
    '岗位与专长',
    '职责',
    '操作',
  ]);
  const groups = [
    ...container.querySelectorAll<HTMLButtonElement>('[aria-label="工作分组"] button'),
  ];
  expect(groups.map((button) => button.textContent)).toEqual([
    '全部 9',
    '设计统筹 1',
    '交互 4',
    '视觉 4',
  ]);
  await act(async () => groups[2].click());
  expect(container.querySelectorAll('tbody tr')).toHaveLength(4);
  expect(container.querySelector('tbody')?.textContent).toContain(
    '从入口到完成画出能独立试用的主流程。'
  );
  const search = container.querySelector<HTMLInputElement>('[aria-label="搜索集群成员"]')!;
  search.setAttribute('type', 'text');
  Object.assign(search, { attachEvent: vi.fn(), detachEvent: vi.fn() });
  await act(async () => {
    // react-dom 在无 window 时加载，需走 focusin/keyup 的输入值变更检测。
    search.dispatchEvent(new window.Event('focusin', { bubbles: true }));
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(search), 'value')?.set?.call(
      search,
      '拾径'
    );
    search.dispatchEvent(new window.Event('keyup', { bubbles: true }));
    search.dispatchEvent(new window.Event('focusout', { bubbles: true }));
  });
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
  const role = container.querySelector<HTMLButtonElement>('[aria-label="查看拾径角色卡"]');
  expect(role).toBeDefined();
  await act(async () => role?.click());
  const profile = container.querySelector('[aria-label="成员角色卡"]');
  expect(profile?.querySelector('h1')?.textContent).toBe('拾径');
  expect(container.querySelector('.dusk-roster > header[hidden]')).not.toBeNull();
  expect(container.querySelector('.dusk-roster-content[hidden]')).not.toBeNull();
  const breadcrumb = profile!.querySelector('[aria-label="角色卡位置"]');
  expect([...breadcrumb!.querySelectorAll('button')].map((item) => item.textContent)).toEqual([
    '智能体名册',
    '设计集群',
  ]);
  expect(breadcrumb?.querySelector('[aria-current="page"]')?.textContent).toBe('角色卡');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(profile?.querySelector('[aria-label="工作卡内容"]')?.textContent).toContain('交接约定');
  expect(profile?.querySelector('figure img')?.getAttribute('src')).toBe('fixture.png');
  const person = [...profile!.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === '人物档案'
  );
  await act(async () => person?.click());
  expect(profile?.querySelector('[aria-label="人物档案内容"]')?.textContent).toContain('林间爱好');
  expect(profile?.querySelector('[aria-label="工作卡内容"]')).toBeNull();
  await clickButton(profile!, '编辑角色卡');
  const editor = container.querySelector('[role="dialog"]')!;
  expect(editor.textContent).toContain('编辑普通角色');
  expect(editor.querySelector('input')?.value).toBe('拾径');
  await clickButton(editor, '取消');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(container.querySelector('[aria-label="成员角色卡"]')).toBe(profile);
  expect(person?.getAttribute('aria-pressed')).toBe('true');
  const back = [...profile!.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent === '返回设计集群'
  );
  await act(async () => back?.click());
  expect(container.querySelector('[aria-label="成员角色卡"]')).toBeNull();
  expect(container.querySelector('.dusk-roster > [hidden]')).toBeNull();
  expect(groups[2].getAttribute('aria-pressed')).toBe('true');
  expect(search.value).toBe('拾径');
  expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
});

it('传奇将说明、模型与默认主控放在简介照左侧，编辑后仍可返回会话', async () => {
  const { container, onBack } = await renderRoster();
  await clickButton(container.querySelector('[aria-label="名册类型"]')!, '传奇');
  const detail = container.querySelector('[aria-label="智能体详情"]')!;
  expect(detail.querySelector('h2')?.textContent).toBe('云深');
  const column = [...detail.querySelectorAll('h3')].find(
    (heading) => heading.textContent === '角色设定'
  )?.parentElement;
  const portrait = detail.querySelector('img[alt="云深的简介照"]');
  expect(column?.textContent).toContain('总想看看桥的另一端');
  expect(column?.textContent).toContain('接手未点名的指令');
  expect(column?.textContent).toContain('角色用模：工作区默认（待配置）');
  expect(column?.textContent).toContain('已设为新会话默认主控');
  expect(column?.querySelector('button')?.textContent).toBe('取消默认');
  expect(portrait?.getAttribute('src')).toBe('fixture.png');
  expect(portrait?.closest('figure')?.parentElement).toBe(column?.parentElement);
  expect(detail.textContent).toContain('内置传奇不可从名册删除');
  expect(detail.textContent).not.toContain('删除传奇');

  await clickButton(detail, '编辑档案');
  const editor = container.querySelector('[role="dialog"]')!;
  expect(editor.textContent).toContain('编辑传奇');
  expect(editor.querySelector('input')?.value).toBe('云深');
  await clickButton(editor, '取消');
  expect(container.querySelector('[role="dialog"]')).toBeNull();
  expect(detail.querySelector('h2')?.textContent).toBe('云深');
  await clickButton(container.querySelector('[aria-label="传奇列表"]')!, '返回会话');
  expect(onBack).toHaveBeenCalledOnce();
});

it('传奇区分工作区默认与指定模型，且无简介照或说明读取失败时仍可切换查看', async () => {
  settings.defaultModel = { providerId: 'fixture', modelId: 'workspace-model' };
  settings.duskRoster = {
    defaultLegendId: null,
    entries: [
      {
        id: 'a17a7aed-4125-4b85-958b-e80c1d3555a0',
        name: '巡林人',
        kind: 'legend',
        role: '记录林间变化',
        note: '',
        members: [],
        model: { providerId: 'fixture', modelId: 'role-model' },
        promptId: 'a17a7aed-4125-4b85-958b-e80c1d3555a1',
      },
    ],
  };
  const { container } = await renderRoster();
  const pending = Promise.withResolvers<{ ok: boolean; content: string }>();
  vi.stubGlobal('electronAPI', {
    presets: {
      readSystemPrompt: vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
        ok: true,
        content: '查看记录。\n标记变化。',
      }),
    },
  });
  await clickButton(container.querySelector('[aria-label="名册类型"]')!, '传奇');
  const detail = container.querySelector('[aria-label="智能体详情"]')!;
  const list = container.querySelector('[aria-label="传奇列表"]')!;
  expect(detail.textContent).toContain('角色用模：工作区默认 · 工作区测试模型');
  await clickButton(list, '巡林人');
  expect(detail.textContent).toContain('以自己的身份参与会话。');
  expect(detail.textContent).toContain('角色用模：角色测试模型');
  expect(detail.querySelector('figure')).toBeNull();
  expect(detail.textContent).toContain('正在读取行为说明…');
  await act(async () => pending.resolve({ ok: false, content: '' }));
  expect(detail.querySelector('[role="alert"]')?.textContent).toBe('行为说明无法读取。');
  await clickButton(list, '云深');
  expect(detail.querySelector('[role="alert"]')).toBeNull();
  await clickButton(list, '巡林人');
  expect(detail.textContent).toContain('查看记录。\n标记变化。');
});

const suggestion = {
  name: '拾叶',
  role: '资料核对',
  note: '核对资料和出处。',
  instruction: '遇到不确定的地方请标出来。',
};
const sample = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jhFUAAAAASUVORK5CYII=',
    'base64'
  )
);
const generated = { ok: true, bytes: sample, mimeType: 'image/png' };

async function editLegend(fresh = false, bridge = true) {
  settings.defaultModel = { providerId: 'fixture', modelId: 'workspace-model' };
  const { window, container } = await renderRoster();
  const prompt = vi.fn().mockResolvedValue({ ok: true, text: JSON.stringify(suggestion) });
  const abort = vi.fn().mockResolvedValue({ ok: true });
  const generateImage = vi.fn().mockResolvedValue(generated);
  const writeSystemPrompt = vi.fn().mockResolvedValue({ ok: true });
  const readSystemPrompt = vi.fn().mockResolvedValue({ ok: true, content: suggestion.instruction });
  vi.stubGlobal('electronAPI', {
    btw: { prompt, abort },
    presets: { writeSystemPrompt, readSystemPrompt },
    duskRoster: bridge ? { generateImage } : undefined,
  });
  await clickButton(container.querySelector('[aria-label="名册类型"]')!, '传奇');
  await clickButton(container, fresh ? '新建传奇' : '编辑档案');
  const editor = container.querySelector<HTMLElement>('[role="dialog"]')!;
  const name = editor.querySelector('input')!;
  const button = (text: string) =>
    [...editor.querySelectorAll('button')].find((b) => b.textContent === text);
  const click = (text: string) => clickButton(editor, text);
  const save = () =>
    act(async () => {
      editor
        .querySelector('form')!
        .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
  async function type(field: HTMLTextAreaElement | HTMLInputElement, value: string) {
    if (field.tagName === 'INPUT') field.setAttribute('type', 'text');
    Object.assign(field, { attachEvent: vi.fn(), detachEvent: vi.fn() });
    await act(async () => {
      field.dispatchEvent(new window.Event('focusin', { bubbles: true }));
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(
        field,
        value
      );
      field.dispatchEvent(new window.Event('keyup', { bubbles: true }));
      field.dispatchEvent(new window.Event('focusout', { bubbles: true }));
    });
  }
  async function upload(title: string, bytes: Uint8Array<ArrayBuffer> = sample) {
    const field = editor.querySelector<HTMLInputElement>(`[aria-label="上传${title}"]`);
    expect(field).not.toBeNull();
    const file = new File([bytes], 'test.png', { type: 'image/png' });
    Object.defineProperty(field, 'files', { value: [file], configurable: true });
    await act(async () => {
      field!.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
  }
  const image = (title: string) =>
    editor.querySelector(`img[alt="${title}预览"]`)?.getAttribute('src');
  let imageIndex = 0;
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 1, height: 1, close: vi.fn() }))
  );
  const canvas = window.document.createElement('canvas');
  vi.spyOn(Object.getPrototypeOf(canvas), 'getContext').mockReturnValue({ drawImage: vi.fn() });
  vi.spyOn(Object.getPrototypeOf(canvas), 'toDataURL').mockImplementation(
    () => `data:image/webp;base64,${btoa(`image-${++imageIndex}`)}`
  );
  artWrite.mockImplementation(async (_id, _patch, persist) => persist());
  return {
    editor,
    name,
    button,
    click,
    save,
    type,
    upload,
    image,
    prompt,
    abort,
    generateImage,
    writeSystemPrompt,
  };
}

it('从一句话生成，采用前保留手填名称，采用只补空白，另按保存才写档案及行为说明', async () => {
  const ui = await editLegend(true);
  const brief = ui.editor.querySelector<HTMLTextAreaElement>('[aria-label="一句话设定"]');
  expect(brief).not.toBeNull();
  await ui.type(brief!, '拾叶，核对资料。');
  await ui.type(ui.name, '问松');
  await ui.click('生成角色配置');
  expect(ui.prompt).toHaveBeenCalledOnce();
  const request = ui.prompt.mock.calls[0][0];
  expect(request.sessionModel).toEqual(settings.defaultModel);
  expect(request.userText).toContain('拾叶，核对资料。');
  expect(JSON.stringify(request)).not.toContain('never-forward-provider-secret');
  expect(ui.editor.querySelector('[aria-label="配置草稿"]')?.textContent).toContain(
    suggestion.instruction
  );
  const role = ui.editor.querySelectorAll('input')[1];
  expect(role.value).toBe('');
  await ui.click('采用草稿');
  expect(ui.name.value).toBe('问松');
  expect(role.value).toBe(suggestion.role);
  expect(settings.setDuskRoster).not.toHaveBeenCalled();
  expect(ui.writeSystemPrompt).not.toHaveBeenCalled();
  await ui.save();
  expect(settings.duskRoster?.entries[0]).toMatchObject({
    name: '问松',
    note: suggestion.note,
    role: suggestion.role,
  });
  expect(JSON.stringify(settings.duskRoster)).not.toContain(suggestion.instruction);
  expect(ui.writeSystemPrompt).toHaveBeenCalledWith(
    settings.duskRoster?.entries[0].promptId,
    suggestion.instruction
  );
});

it('AI 润色仅提交当前角色正文，放弃不覆盖，重试采用也不能换模型、人物档案或权限', async () => {
  const ui = await editLegend();
  expect(ui.button('AI 润色现有设置')).toBeDefined();
  ui.prompt.mockResolvedValue({
    ok: true,
    text: JSON.stringify({
      ...suggestion,
      name: '云深',
      model: { providerId: 'bad', modelId: 'bad' },
      profile: { description: '伪造' },
      disabledBuiltinTools: [],
      approvalMode: 'full',
      apiKey: 'bad-secret',
    }),
  });
  const role = ui.editor.querySelectorAll('input')[1];
  await ui.type(role, '刚改过的职责');
  await ui.click('AI 润色现有设置');
  const request = ui.prompt.mock.calls[0][0];
  expect(request.userText).toContain('刚改过的职责');
  expect(request.userText).toContain('接手未点名的指令');
  expect(request.userText).not.toContain('members');
  expect(ui.editor.textContent).not.toContain('bad-secret');
  await ui.click('放弃草稿');
  expect(role.value).toBe('刚改过的职责');
  await ui.click('AI 润色现有设置');
  await ui.click('采用草稿');
  expect(role.value).toBe(suggestion.role);
  await ui.save();
  expect(settings.duskRoster?.entries[0].profile?.description).toContain('桥的另一端');
  expect(JSON.stringify(settings.duskRoster)).not.toMatch(
    /bad|伪造|approvalMode|disabledBuiltinTools/
  );
});

it('敏感内容不送模型，异常、坏响应、敏感草稿不回显，允许原地恢复', async () => {
  const ui = await editLegend();
  const brief = ui.editor.querySelector<HTMLTextAreaElement>('[aria-label="一句话设定"]');
  expect(brief).not.toBeNull();
  const secret = 'sk-abcdefghijklmnopqrstuvwxyz';
  await ui.type(ui.editor.querySelectorAll('input')[1], '');
  await ui.type(brief!, `请使用 ${secret}`);
  expect(ui.button('生成角色配置')?.disabled).toBe(false);
  await ui.click('生成角色配置');
  expect(ui.prompt).not.toHaveBeenCalled();
  expect(ui.editor.querySelector('[role="alert"]')?.textContent).toContain('密钥');
  await ui.type(brief!, '核对资料');
  ui.prompt
    .mockRejectedValueOnce(new Error(secret))
    .mockResolvedValueOnce({ ok: true, text: '非 JSON' })
    .mockResolvedValueOnce({ ok: true, text: JSON.stringify({ ...suggestion, note: secret }) });
  for (let n = 0; n < 3; n++) {
    await ui.click('AI 润色现有设置');
    expect(ui.editor.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(ui.editor.textContent).not.toContain(secret);
    expect(ui.name.value).toBe('云深');
    expect(ui.button('采用草稿')).toBeUndefined();
  }
  await ui.click('AI 润色现有设置');
  expect(ui.button('采用草稿')).toBeDefined();
  expect(settings.setDuskRoster).not.toHaveBeenCalled();
});

it('取消在途草稿时中断本次补全，迟到结果不复活', async () => {
  const ui = await editLegend();
  expect(ui.button('AI 润色现有设置')).toBeDefined();
  const pending = Promise.withResolvers<unknown>();
  ui.prompt.mockReturnValueOnce(pending.promise);
  await ui.click('AI 润色现有设置');
  expect(ui.button('保存档案')?.disabled).toBe(true);
  await ui.click('停止生成');
  expect(ui.abort).toHaveBeenCalledWith({ requestId: ui.prompt.mock.calls[0][0].requestId });
  await act(async () => pending.resolve({ ok: true, text: JSON.stringify(suggestion) }));
  expect(ui.button('采用草稿')).toBeUndefined();
  expect(ui.name.value).toBe('云深');
});

it('头像、简介照独立上传和替换；坏图不覆盖，保存时图片不进 settings', async () => {
  const ui = await editLegend();
  await ui.upload('头像');
  const avatar = ui.image('头像');
  expect(avatar).toMatch(/^data:image\/webp;/);
  await ui.upload('简介照');
  const portrait = ui.image('简介照');
  expect(portrait).not.toBe(avatar);
  await ui.upload('头像', new Uint8Array([1, 2, 3]));
  expect(ui.editor.querySelector('[role="alert"]')).not.toBeNull();
  expect(ui.image('头像')).toBe(avatar);
  await ui.upload('头像');
  expect(ui.image('头像')).not.toBe(avatar);
  expect(ui.image('简介照')).toBe(portrait);
  await ui.upload('简介照');
  expect(ui.image('简介照')).not.toBe(portrait);
  const patch = { avatar: ui.image('头像'), portrait: ui.image('简介照') };
  expect(artWrite).not.toHaveBeenCalled();
  await ui.save();
  expect(artWrite.mock.calls[0].slice(0, 2)).toEqual([settings.duskRoster?.entries[0].id, patch]);
  expect(JSON.stringify(settings.duskRoster)).not.toMatch(/base64|avatar|data:image/);
  expect(ui.generateImage).not.toHaveBeenCalled();
});

it.each([
  ['头像', 'avatar'],
  ['简介照', 'portrait'],
])('%s先确认生图再选用，失败与放弃不替换已有图片', async (title, slot) => {
  const ui = await editLegend();
  await ui.upload(title);
  const original = ui.image(title);
  ui.generateImage.mockRejectedValueOnce(new Error('fixture-secret'));
  for (let attempt = 0; attempt < 3; attempt++) {
    await ui.click(`生成${title}`);
    expect(ui.generateImage).toHaveBeenCalledTimes(attempt);
    await ui.click('确认生成');
    expect(ui.generateImage.mock.calls[attempt][0]).toEqual({
      slot,
      ...settings.imageGenerationModel,
      description: expect.any(String),
      confirmed: true,
    });
    expect(ui.image(title)).toBe(original);
    if (attempt === 0) {
      expect(ui.editor.querySelector('[role="alert"]')).not.toBeNull();
      expect(ui.editor.textContent).not.toContain('fixture-secret');
    } else if (attempt === 1) await ui.click('放弃图片');
    else await ui.click(`选用${title}`);
  }
  expect(ui.image(title)).not.toBe(original);
  await ui.click('取消');
  expect(artWrite).not.toHaveBeenCalled();
  expect(settings.setDuskRoster).not.toHaveBeenCalled();
});

it('无专用生图入口时禁用生成，上传仍可用；存储失败留在编辑器重试，不提前提交设置', async () => {
  const ui = await editLegend(false, false);
  expect(ui.button('生成头像')?.disabled).toBe(true);
  await ui.upload('头像');
  const avatar = ui.image('头像');
  artWrite.mockRejectedValueOnce(new Error('private-storage-secret'));
  await ui.save();
  expect(settings.setDuskRoster).not.toHaveBeenCalled();
  expect(ui.image('头像')).toBe(avatar);
  expect(ui.editor.textContent).not.toContain('private-storage-secret');
  await ui.save();
  expect(settings.setDuskRoster).toHaveBeenCalledOnce();
});

it('全局关闭生图时两处入口均不可用，不更改工具权限；本机上传与移除仍可用', async () => {
  settings.disabledBuiltinTools = ['image_generation'];
  const ui = await editLegend();
  expect(ui.button('生成头像')?.disabled).toBe(true);
  expect(ui.button('生成简介照')?.disabled).toBe(true);
  await ui.upload('简介照');
  await ui.click('移除');
  expect(ui.image('简介照')).toBe('fixture.png');
  await ui.save();
  expect(settings.disabledBuiltinTools).toEqual(['image_generation']);
  expect(ui.generateImage).not.toHaveBeenCalled();
});

it('保存行为说明失败不替换旧配置，保留已采用的编辑内容供重试', async () => {
  const ui = await editLegend();
  await ui.click('AI 润色现有设置');
  await ui.click('采用草稿');
  ui.writeSystemPrompt.mockResolvedValueOnce({ ok: false, error: 'private-error' });
  await ui.save();
  expect(settings.setDuskRoster).not.toHaveBeenCalled();
  expect(ui.editor.textContent).not.toContain('private-error');
  expect(ui.editor.querySelectorAll('input')[1].value).toBe(suggestion.role);
  await ui.save();
  expect(settings.duskRoster?.entries[0].note).toBe(suggestion.note);
});

it('设置写入拒绝时还原上一份名册，不把错误内容暴露在界面上，原草稿可再次保存', async () => {
  const previous = { entries: [], defaultLegendId: null };
  settings.duskRoster = previous;
  const ui = await editLegend();
  await ui.type(ui.name, '松影');
  vi.mocked(flushElectronPersist).mockRejectedValueOnce(new Error('fixture-private-error'));
  await ui.save();
  expect(settings.duskRoster).toEqual(previous);
  expect(ui.name.value).toBe('松影');
  expect(ui.editor.querySelector('[role="alert"]')?.textContent).not.toContain(
    'fixture-private-error'
  );
  await ui.save();
  expect(settings.duskRoster?.entries[0].name).toBe('松影');
});
