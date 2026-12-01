// Player feedback (bug reports, ideas) — POST /api/feedback. No email or contact details are collected.
import { apiRequest, type ApiResult } from './client';

export type FeedbackCategory = 'bug' | 'idea' | 'balance' | 'other';
export const FEEDBACK_MAX = 1000;

export interface FeedbackReq {
  category: FeedbackCategory;
  /** 1–1000 chars */
  message: string;
  /** where it was sent from (each field ≤ 200 chars) */
  context?: { mode: string; era?: 'old' | 'new'; arena?: string; ticks?: number; matchId?: string };
}

export function sendFeedback(req: FeedbackReq): Promise<ApiResult<{ ok: true }>> {
  return apiRequest<{ ok: true }>('POST', '/feedback', { ...req, message: req.message.trim().slice(0, FEEDBACK_MAX) }, 'optional');
}
