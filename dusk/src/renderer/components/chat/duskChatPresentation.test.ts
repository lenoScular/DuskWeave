import {
  DUSK_BUZHI_ID,
  DUSK_DESIGN_ID,
  DUSK_DEVELOPMENT_ID,
  DUSK_DEVELOPMENT_SECOND_ID,
  DUSK_YUNSHEN_ID,
  resolveDuskRoster,
} from '@shared/duskRoster';
import { describe, expect, it } from 'vitest';
import {
  duskProfileForAuthor,
  duskReplyAuthorAt,
  duskRosterAuthor,
  showDuskConversationCover,
} from './duskChatPresentation';

const parties = resolveDuskRoster(undefined).parties;
const yun = { id: DUSK_YUNSHEN_ID, name: '云深' };
const bu = { id: DUSK_BUZHI_ID, name: '不知' };

describe('暮色主聊展示', () => {
  it('空会话显示封面，发出首条消息或重读历史后不再显示', () => {
    expect(showDuskConversationCover(undefined)).toBe(true);
    expect(showDuskConversationCover({ messages: [{ role: 'system' }] })).toBe(true);
    expect(showDuskConversationCover({ messages: [{ role: 'user' }] })).toBe(false);
    expect(showDuskConversationCover({ messages: [], sessionFile: 'old.jsonl' })).toBe(false);
  });

  it('更换主控后，已有回复使用消息当时的作者', () => {
    const history = [
      { at: 10, speaker: yun },
      { at: 25, speaker: bu },
    ];
    expect(duskReplyAuthorAt(history, 20)).toEqual(yun);
    expect(duskReplyAuthorAt(history, 27)).toEqual(bu);
    expect(duskReplyAuthorAt(history, 5)).toBeUndefined();
  });

  it('头像按稳定标识打开传奇或集群成员档案，不将旧署名误连到其他人', () => {
    const design = parties.find((party) => party.id === DUSK_DESIGN_ID)!;
    const member = design.members[1];
    expect(duskProfileForAuthor(parties, yun.id)?.card.name).toBe('云深');
    expect(duskProfileForAuthor(parties, member.id)).toEqual({ card: member, cluster: design });
    expect(duskProfileForAuthor(parties, 'removed')).toBeUndefined();
    expect(duskProfileForAuthor(parties, undefined)).toBeUndefined();
  });

  it('优先按真实的成员 ID 匹配；旧版记录按集群和名字回退', () => {
    const design = parties.find((party) => party.id === DUSK_DESIGN_ID)!;
    const dev = parties.find((party) => party.id === DUSK_DEVELOPMENT_ID)!;
    const member = design.members[1];
    expect(duskRosterAuthor(parties, { id: member.id, name: '旧昵称' })).toEqual({
      id: member.id,
      name: '旧昵称',
    });
    expect(duskRosterAuthor(parties, { name: member.name, cluster: design.name }).id).toBe(
      member.id
    );
    expect(duskRosterAuthor(parties, { name: member.name, cluster: dev.name }).id).toBeUndefined();
    const split = parties.find((party) => party.id === DUSK_DEVELOPMENT_SECOND_ID)!;
    const moved = split.members.find((entry) => entry.name === '尺岚')!;
    expect(duskRosterAuthor(parties, { name: '尺岚', cluster: '开发集群' })).toEqual({
      id: moved.id,
      name: '尺岚',
    });
  });
});
