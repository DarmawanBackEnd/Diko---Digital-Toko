// Client Service untuk Pengaturan, Tes Kirim, dan Riwayat Notifikasi WhatsApp Owner — Backoffice Diko

import { getSupabaseClient, DEFAULT_MERCHANT_UUID } from './supabaseClient';
import type {
  WhatsappEventType,
  WhatsappProvider,
  WhatsappProviderInfo,
  WhatsappSendStatus,
  ShiftCloseNotifyPayload,
  TxVoidNotifyPayload,
} from '../lib/whatsappOwner';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORAGE_KEY_WA_LOGS = 'diko_wa_logs_v1';

export interface OwnerWaLogItem {
  id: string;
  event_type: WhatsappEventType;
  target_phone: string;
  provider: WhatsappProvider;
  status: WhatsappSendStatus;
  message_preview: string;
  error_message: string | null;
  created_at: string;
}

export interface SendOwnerWaResponse {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  provider?: WhatsappProvider;
  status?: WhatsappSendStatus;
  targetPhone?: string;
  messagePreview?: string;
  logId?: string;
  createdAt?: string;
  error?: string;
}

function getLocalLogs(): OwnerWaLogItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_WA_LOGS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as OwnerWaLogItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalLogs(logs: OwnerWaLogItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_WA_LOGS, JSON.stringify(logs.slice(0, 15)));
  } catch {
    // ignore storage quota errors
  }
}

export const whatsappService = {
  async getProviderStatusAsync(): Promise<WhatsappProviderInfo> {
    try {
      const res = await fetch('/api/notifications/whatsapp/status', {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('status error');
      return (await res.json()) as WhatsappProviderInfo;
    } catch {
      return {
        provider: 'simulation',
        label: 'Mode Simulasi (Rp 0)',
        isLive: false,
        envHint: 'Tidak dapat membaca status server; default Mode Simulasi.',
      };
    }
  },

  async fetchLogsAsync(merchantId?: string): Promise<OwnerWaLogItem[]> {
    const local = getLocalLogs();
    const supabase = getSupabaseClient();
    const targetMerchantId =
      merchantId && UUID_REGEX.test(merchantId) ? merchantId : DEFAULT_MERCHANT_UUID;
    if (!supabase) return local;

    try {
      const { data, error } = await supabase
        .from('notifikasi_wa_log')
        .select(
          'id, event_type, target_phone, provider, status, message_preview, error_message, created_at'
        )
        .eq('merchant_id', targetMerchantId)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error || !data) return local;

      const mapped: OwnerWaLogItem[] = data.map((row) => ({
        id: String(row.id),
        event_type: (row.event_type === 'shift_close' || row.event_type === 'tx_void'
          ? row.event_type
          : 'test') as WhatsappEventType,
        target_phone: String(row.target_phone),
        provider: (row.provider === 'fonnte'
          ? 'fonnte'
          : 'simulation') as WhatsappProvider,
        status: (row.status === 'sent' || row.status === 'failed'
          ? row.status
          : 'simulated') as WhatsappSendStatus,
        message_preview: String(row.message_preview),
        error_message: row.error_message ? String(row.error_message) : null,
        created_at: String(row.created_at),
      }));

      saveLocalLogs(mapped);
      return mapped;
    } catch {
      return local;
    }
  },

  async sendOwnerNotificationAsync(input: {
    merchantId: string;
    eventType: WhatsappEventType;
    namaToko?: string;
    overridePhone?: string;
    isPreview?: boolean;
    shiftData?: ShiftCloseNotifyPayload;
    voidData?: TxVoidNotifyPayload;
  }): Promise<SendOwnerWaResponse> {
    try {
      const res = await fetch('/api/notifications/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as SendOwnerWaResponse;

      if (data.logId && data.targetPhone && data.messagePreview && data.provider && data.status) {
        const entry: OwnerWaLogItem = {
          id: data.logId,
          event_type: input.eventType,
          target_phone: data.targetPhone,
          provider: data.provider,
          status: data.status,
          message_preview: data.messagePreview,
          error_message: data.error || null,
          created_at: data.createdAt || new Date().toISOString(),
        };
        const existing = getLocalLogs().filter((item) => item.id !== entry.id);
        saveLocalLogs([entry, ...existing]);
      }

      return data;
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi endpoint notifikasi WhatsApp.',
      };
    }
  },

  async retryFailedLogAsync(
    merchantId: string,
    retryLogId: string
  ): Promise<SendOwnerWaResponse> {
    try {
      const res = await fetch('/api/notifications/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchantId, retryLogId }),
      });
      const data = (await res.json()) as SendOwnerWaResponse;

      if (data.logId && data.status && data.provider) {
        const existing = getLocalLogs();
        const updated = existing.map((item) =>
          item.id === data.logId
            ? {
                ...item,
                status: data.status!,
                provider: data.provider!,
                error_message: data.error || null,
                created_at: data.createdAt || item.created_at,
              }
            : item
        );
        saveLocalLogs(updated);
      }

      return data;
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi endpoint kirim ulang WhatsApp.',
      };
    }
  },
};
