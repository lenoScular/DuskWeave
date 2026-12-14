import { Buffer } from 'node:buffer';

/** 无原文时保留字符估算。 */

export function charsToTokens(chars: number): number {
  if (chars <= 0) return 0;
  return Math.ceil(chars / 4);
}

/** 固定输入按 UTF-8 字节粗估，ASCII 不变，中文不再按四个汉字一个 token 计。不是计费值。 */
export function estimatePromptTokens(...texts: string[]): number {
  return Math.ceil(texts.reduce((sum, text) => sum + Buffer.byteLength(text), 0) / 4);
}

export interface OccupancySkill {
  name: string;
  disableModelInvocation?: boolean;
  description?: string;
  content?: string;
}

export interface OccupancyTool {
  name: string;
  description?: string;
  parameters?: unknown;
}

export function skillOccupancyText(skill: OccupancySkill): string {
  return `${skill.name} ${skill.description ?? ''} ${skill.content ?? ''}`;
}

export function toolOccupancyText(tool: OccupancyTool): string {
  const params = tool.parameters == null ? '' : JSON.stringify(tool.parameters);
  return `${tool.name} ${tool.description ?? ''} ${params}`;
}

export function estimateSkillTokens(skill: OccupancySkill): number {
  return estimatePromptTokens(skillOccupancyText(skill));
}

export function estimateToolTokens(tool: OccupancyTool): number {
  return estimatePromptTokens(toolOccupancyText(tool));
}

export function estimateInstructionTokens(content: string): number {
  return estimatePromptTokens(content);
}

export function estimateToolsTotal(tools: readonly OccupancyTool[]): number {
  return estimatePromptTokens(...tools.map(toolOccupancyText));
}
