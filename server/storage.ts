import fs from 'fs';
import path from 'path';
import type { AppSettings, DeepAnalysisReport, PushLogEntry } from '../src/types/market';
import { getNextBeijingSchedule, maskWebhookUrl } from '../src/lib/quantEngine';

interface StoredConfig {
  dingtalkWebhookUrl: string;
  dingtalkKeyword: string;
  includeImagesInPush: boolean;
  publicImageBaseUrl: string;
  autoScheduleEnabled: boolean;
  scheduleTimeCST: string;
  weekdaysOnly: boolean;
  lastScheduledRunDate: string | null;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const CONFIG_PATH = path.join(DATA_DIR, 'config.json');
const REPORTS_PATH = path.join(DATA_DIR, 'reports.json');
const LOGS_PATH = path.join(DATA_DIR, 'push_logs.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(filePath: string, data: unknown) {
  ensureDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export function loadStoredConfig(): StoredConfig {
  const saved = readJson<Partial<StoredConfig>>(CONFIG_PATH, {});
  return {
    dingtalkWebhookUrl: saved.dingtalkWebhookUrl ?? '',
    dingtalkKeyword: saved.dingtalkKeyword ?? '收评',
    includeImagesInPush: saved.includeImagesInPush ?? true,
    publicImageBaseUrl: saved.publicImageBaseUrl ?? '',
    autoScheduleEnabled: saved.autoScheduleEnabled ?? true,
    scheduleTimeCST: saved.scheduleTimeCST ?? '18:00',
    weekdaysOnly: saved.weekdaysOnly ?? true,
    lastScheduledRunDate: saved.lastScheduledRunDate ?? null,
  };
}

export function getEffectiveDingTalkCredentials(): {
  webhookUrl: string;
  keyword: string;
} {
  const cfg = loadStoredConfig();
  return {
    webhookUrl: cfg.dingtalkWebhookUrl || process.env.DINGTALK_WEBHOOK_URL?.trim() || '',
    keyword: cfg.dingtalkKeyword || '收评',
  };
}

export function updateStoredConfig(patch: Partial<StoredConfig>): StoredConfig {
  const current = loadStoredConfig();
  const next: StoredConfig = {
    dingtalkWebhookUrl:
      patch.dingtalkWebhookUrl !== undefined ? patch.dingtalkWebhookUrl.trim() : current.dingtalkWebhookUrl,
    dingtalkKeyword:
      patch.dingtalkKeyword !== undefined ? patch.dingtalkKeyword.trim() : current.dingtalkKeyword,
    includeImagesInPush:
      patch.includeImagesInPush !== undefined ? Boolean(patch.includeImagesInPush) : current.includeImagesInPush,
    publicImageBaseUrl:
      patch.publicImageBaseUrl !== undefined ? patch.publicImageBaseUrl.trim().replace(/\/+$/, '') : current.publicImageBaseUrl,
    autoScheduleEnabled:
      patch.autoScheduleEnabled !== undefined ? Boolean(patch.autoScheduleEnabled) : current.autoScheduleEnabled,
    scheduleTimeCST:
      patch.scheduleTimeCST !== undefined ? patch.scheduleTimeCST : current.scheduleTimeCST,
    weekdaysOnly:
      patch.weekdaysOnly !== undefined ? Boolean(patch.weekdaysOnly) : current.weekdaysOnly,
    lastScheduledRunDate:
      patch.lastScheduledRunDate !== undefined ? patch.lastScheduledRunDate : current.lastScheduledRunDate,
  };
  writeJson(CONFIG_PATH, next);
  return next;
}

export function getPublicSettings(): AppSettings {
  const cfg = loadStoredConfig();
  const creds = getEffectiveDingTalkCredentials();
  const [hStr, mStr] = (cfg.scheduleTimeCST || '18:00').split(':');
  const h = Number(hStr) || 18;
  const m = Number(mStr) || 0;
  const nextRun = getNextBeijingSchedule(h, m, cfg.weekdaysOnly);

  return {
    dingtalkWebhookConfigured: Boolean(creds.webhookUrl),
    dingtalkWebhookMasked: maskWebhookUrl(creds.webhookUrl),
    dingtalkKeyword: creds.keyword,
    includeImagesInPush: cfg.includeImagesInPush,
    publicImageBaseUrl: cfg.publicImageBaseUrl || process.env.APP_URL?.trim().replace(/\/+$/, '') || '',
    cronSecretConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    autoScheduleEnabled: cfg.autoScheduleEnabled,
    scheduleTimeCST: cfg.scheduleTimeCST,
    weekdaysOnly: cfg.weekdaysOnly,
    lastScheduledRunDate: cfg.lastScheduledRunDate,
    fuyaoConfigured: Boolean(process.env.FUYAO_API_KEY?.trim()),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    nextRunAtIso: nextRun.nextRunAtIso,
    nextRunLabel: nextRun.label,
  };
}

export function loadReports(): DeepAnalysisReport[] {
  return readJson<DeepAnalysisReport[]>(REPORTS_PATH, []);
}

export function saveReport(report: DeepAnalysisReport): DeepAnalysisReport[] {
  const existing = loadReports().filter((r) => r.id !== report.id);
  const next = [report, ...existing].slice(0, 30);
  writeJson(REPORTS_PATH, next);
  return next;
}

export function loadPushLogs(): PushLogEntry[] {
  return readJson<PushLogEntry[]>(LOGS_PATH, []);
}

export function appendPushLog(entry: PushLogEntry): PushLogEntry[] {
  const existing = loadPushLogs();
  const next = [entry, ...existing].slice(0, 50);
  writeJson(LOGS_PATH, next);
  return next;
}
