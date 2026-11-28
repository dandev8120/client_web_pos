/**
 * Dọn state login OIDC hỏng — GIỮ oidc.user:* (phiên đang dùng, đa tab).
 * Dùng chung cho Login / SigninCallback / watchdog kẹt provider.
 */
export function purgeOidcLoginState() {
  try {
    for (const storage of [sessionStorage, localStorage]) {
      const dead: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key && key.startsWith('oidc.') && !key.startsWith('oidc.user:')) dead.push(key);
      }
      dead.forEach((k) => storage.removeItem(k));
    }
  } catch {
    /* storage bị chặn -> vẫn tiếp tục flow */
  }
}

const BUSY_RELOAD_KEY = '@@WEB_POS_OIDC_BUSY_RELOAD';
const FAIL_LOG_KEY = '@@WEB_POS_OIDC_FAIL_LOG';

/**
 * Ghi 1 lần fail callback/redirect. Trả về true nếu lỗi dồn dập
 * (>=3 lần trong windowMs) -> nên đỗ lại chậm hơn thay vì redirect dồn.
 */
export function recordOidcFailure(windowMs = 60_000): boolean {
  try {
    const now = Date.now();
    const raw = sessionStorage.getItem(FAIL_LOG_KEY);
    const prev: number[] = raw ? (JSON.parse(raw) as number[]) : [];
    const recent = prev.filter((t) => now - t < windowMs);
    recent.push(now);
    sessionStorage.setItem(FAIL_LOG_KEY, JSON.stringify(recent.slice(-10)));
    return recent.length >= 3;
  } catch {
    return false;
  }
}

/**
 * Trần reload tự động khi provider kẹt (tránh vòng reload vô hạn nếu
 * nguyên nhân là config sai persistent). Trả về true nếu được reload.
 */
export function claimBusyReload(max = 2, windowMs = 5 * 60_000): boolean {
  try {
    const raw = sessionStorage.getItem(BUSY_RELOAD_KEY);
    const parsed = raw ? (JSON.parse(raw) as { n: number; t: number }) : null;
    const count = parsed && Date.now() - parsed.t < windowMs ? parsed.n : 0;
    if (count >= max) return false;
    sessionStorage.setItem(BUSY_RELOAD_KEY, JSON.stringify({ n: count + 1, t: Date.now() }));
    return true;
  } catch {
    return true;
  }
}
