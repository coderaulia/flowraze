import { api, type ApiResponse } from '@/lib/api';
import type { MoveInput, SendResult } from '@/lib/deal-board';
import type { BoardDeal } from '@/types/crm-views';

/** Like the lib/api helpers, but keeps the HTTP status. */
export async function request<T>(
  method: 'get' | 'post' | 'put',
  url: string,
  data?: unknown
): Promise<{ data?: T; error?: string; status?: number }> {
  try {
    const response = await api.request<ApiResponse<T>>({ method, url, data });
    if (!response.data.success) return { error: response.data.error || 'Request failed', status: response.status };
    return { data: response.data.data, status: response.status };
  } catch (error: unknown) {
    const err = error as { response?: { status: number; data?: { error?: string } }; message?: string };
    return {
      error: err.response?.data?.error || err.message || 'An error occurred',
      status: err.response?.status,
    };
  }
}

export async function sendMove({ dealId, fromStageId, toStageId, value }: MoveInput): Promise<SendResult> {
  const response = await request<BoardDeal>('put', `/deals/${dealId}`, {
    pipelineStageId: toStageId,
    expectedStageId: fromStageId,
    ...(value === undefined ? {} : { value }),
  });
  return response.data
    ? { ok: true, deal: response.data }
    : { ok: false, error: response.error || 'Unable to move', status: response.status };
}
