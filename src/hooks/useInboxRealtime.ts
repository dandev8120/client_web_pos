import { useEffect } from 'react';
import { HubConnectionBuilder, HubConnectionState, HttpTransportType } from '@microsoft/signalr';
import { API_CONFIG } from '@/api/config';
import { INBOX_HUB_PATH } from '@/api/groups/inboxApi';
import { inboxChanged } from '@/services/inboxService';
import { TOKEN_STORAGE_KEY } from '@/utils/authStorage';
import { trimTrailingSlashes } from '@/utils/text';

export function useInboxRealtime(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const host = trimTrailingSlashes(API_CONFIG.posPortalHost || '');
    const direct = /^https?:\/\//i.test(host) && new URL(host).origin !== window.location.origin;
    const connection = new HubConnectionBuilder()
      .withUrl(host + INBOX_HUB_PATH, {
        transport: direct ? HttpTransportType.WebSockets | HttpTransportType.LongPolling : HttpTransportType.LongPolling,
        accessTokenFactory: () => localStorage.getItem(TOKEN_STORAGE_KEY) ?? '',
        withCredentials: false,
      })
      .withAutomaticReconnect()
      .build();
    let disposed = false;
    let retry: number | undefined;
    let starting: Promise<void> | undefined;
    function start() {
      if (disposed || connection.state !== HubConnectionState.Disconnected) return;
      if (!localStorage.getItem(TOKEN_STORAGE_KEY)) {
        retry = window.setTimeout(start, 15000);
        return;
      }
      starting = connection.start().then(() => {
        if (!disposed) inboxChanged();
      }).catch(() => {
        if (!disposed) retry = window.setTimeout(start, 15000);
      });
    }
    connection.on('InboxChanged', () => { if (!disposed) inboxChanged(); });
    connection.onreconnected(() => { if (!disposed) inboxChanged(); });
    connection.onclose(() => { if (!disposed) retry = window.setTimeout(start, 15000); });
    retry = window.setTimeout(start, 0);
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      if (starting) void starting.then(() => connection.stop());
    };
  }, [enabled]);
}