import type { Request, Response, NextFunction } from 'express';

/** Token được Identity Server xác minh; cookie/user do browser gửi không cấp quyền in. */
export function requirePrinterAuthorization(authority: string) {
  const userInfoUrl = new URL('connect/userinfo', authority.endsWith('/') ? authority : `${authority}/`).href;
  return async (req: Request, res: Response, next: NextFunction) => {
    const authorization = req.headers.authorization;
    if (!authorization || !/^Bearer \S+$/i.test(authorization)) {
      res.status(401).json({ success: false, code: 401, message: 'A valid access token is required.' });
      return;
    }

    try {
      const response = await fetch(userInfoUrl, {
        headers: { Authorization: authorization, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
        redirect: 'error',
      });
      if (response.status === 401 || response.status === 403) {
        res.status(401).json({ success: false, code: 401, message: 'The access token is invalid or expired.' });
        return;
      }
      if (!response.ok) throw new Error('Identity Server rejected the verification request.');
      const profile: unknown = await response.json();
      if (
        !profile ||
        typeof profile !== 'object' ||
        !('sub' in profile) ||
        typeof profile.sub !== 'string' ||
        !profile.sub.trim()
      ) {
        throw new Error('Identity Server returned no subject.');
      }
      next();
    } catch (error) {
      console.warn(
        'requirePrinterAuthorization: Không xác minh được token máy in qua Identity Server.',
        error instanceof Error ? error.name : 'UnknownError',
      );
      res
        .status(503)
        .json({ success: false, code: 503, message: 'Authentication service is unavailable. Please try again.' });
    }
  };
}
