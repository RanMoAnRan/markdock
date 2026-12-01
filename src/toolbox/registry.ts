import { lazy } from 'react';
import { ArrowLeftRight, Braces, KeyRound, Send } from 'lucide-react';
import type { ToolboxToolDefinition } from '../types/toolbox';
import { ApiPostTool } from './tools/ApiPostTool';
import { JsonFormatterTool } from './tools/JsonFormatterTool';
import { TotpTool } from './tools/TotpTool';

const ConvertersTool = lazy(() => import('./tools/ConvertersTool'));

export const DEFAULT_TOOL_ID = 'json';

export const TOOLBOX_TOOLS: ToolboxToolDefinition[] = [
  {
    id: 'json',
    name: 'JSON 格式化',
    shortName: 'JSON',
    description: '实时校验与行列报错、美化压缩、Key 排序、转义及树形路径复制',
    icon: Braces,
    component: JsonFormatterTool,
  },
  {
    id: 'totp',
    name: '2FA 解析',
    shortName: '2FA',
    description: 'Base32 / otpauth:// 实时解析与纯本地动态验证码验证器',
    icon: KeyRound,
    component: TotpTool,
  },
  {
    id: 'apipost',
    name: 'ApiPost 调试',
    shortName: 'ApiPost',
    description: 'HTTP 接口调试、环境变量、cURL 与本地请求历史',
    icon: Send,
    component: ApiPostTool,
  },
  {
    id: 'converters',
    name: '轻量转换',
    shortName: '转换',
    description: '时间戳、URL 编解码与 Base64，按需本地转换',
    icon: ArrowLeftRight,
    component: ConvertersTool,
    keepAlive: false,
  },
];

export function isValidToolboxToolId(id?: string | null): id is string {
  if (!id) return false;
  return TOOLBOX_TOOLS.some((t) => t.id === id);
}

export function getToolboxToolById(id?: string | null): ToolboxToolDefinition {
  return (
    TOOLBOX_TOOLS.find((t) => t.id === id) ??
    TOOLBOX_TOOLS[0]
  );
}
