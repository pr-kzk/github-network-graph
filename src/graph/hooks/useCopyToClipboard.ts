import { useCallback } from 'react';
import { t } from '@/shared/i18n';
import { trackEvent, type CopyTarget } from '@/shared/telemetry';
import { copyToClipboard } from '../lib/clipboard';
import type { UseToastResult } from './useToast';

export function useCopyToClipboard(showToast: UseToastResult['showToast']) {
  return useCallback(
    async (text: string, target: CopyTarget) => {
      const copied = await copyToClipboard(text);
      trackEvent('copy', { target, result: copied ? 'ok' : 'failed' });
      if (copied) showToast('success', t('toast_copied'));
      else showToast('error', t('toast_copy_failed'));
    },
    [showToast],
  );
}
