import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

export type TotpAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-512';

export interface TotpAccount {
  id: string;
  issuer: string;
  account: string;
  secret: string; // Normalized Base32 (uppercase, no spaces)
  note?: string;
  digits: 6 | 8;
  period: number; // Default 30
  algorithm: TotpAlgorithm;
  createdAt: number;
}

export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export type FormFieldType = 'text' | 'file';

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  fieldType?: FormFieldType;
}

export type ApiAuthConfig =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'basic'; username: string; password: string };

export type ApiBodyType =
  | 'none'
  | 'formdata'
  | 'urlencoded'
  | 'json'
  | 'raw'
  | 'binary';

export interface ApiRequestDraft {
  method: HttpMethod;
  url: string;
  params: KeyValueRow[];
  headers: KeyValueRow[];
  auth: ApiAuthConfig;
  bodyType: ApiBodyType;
  bodyText: string;
  bodyForm: KeyValueRow[];
  rawContentType: string;
  binaryFileName?: string;
  binaryContentType?: string;
  includeCredentials: boolean;
}

export interface ApiRuntimeFiles {
  formFiles?: Record<string, File[]>;
  binaryFile?: File | null;
}

export interface SavedApiRequest {
  id: string;
  name: string;
  folder?: string;
  request: ApiRequestDraft;
  updatedAt: number;
}

export type ApiEnvironmentId = 'local' | 'test' | 'production';

export interface ApiEnvironmentVariable {
  name: string;
  value: string;
  secret: boolean;
}

export type ApiEnvironments = Record<ApiEnvironmentId, ApiEnvironmentVariable[]>;

export interface ApiHistoryEntry {
  id: string;
  timestamp: number;
  request: ApiRequestDraft;
  status?: number;
  statusText?: string;
  durationMs?: number;
  error?: string;
  environmentId?: ApiEnvironmentId;
}

export interface ToolComponentProps {
  isVisible: boolean;
  onNotify: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export interface ToolboxToolDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  icon: LucideIcon;
  component: ComponentType<ToolComponentProps>;
  keepAlive?: boolean;
}
