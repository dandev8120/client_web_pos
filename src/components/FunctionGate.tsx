import React, { useEffect, useMemo, useState } from 'react';
import { hasFunctionPermission } from '../utils/accessControlPresets';
import { logAction } from '../utils/auditLogger';
import { message } from '../services/toastMessage';

/**
 * Deep-UI permission gate keyed by FUNCTION CODE.
 *
 * Answers "may this user see / click UI section, widget, action Y" for both
 * deep jsonb config nodes (CARD / WIDGET / ACTION leaves
 * of the functionTree).
 *
 * Runtime semantics:
 *   - Check thẳng USER_PERMISSION_LIST (không cần roles — service tự suy ra
 *     khi list trống). Re-sync on 'access-control-update' / 'storage'.
 *   - Strict default removes the element from the DOM entirely (zero DevTools
 *     footprint); allowDisabledState keeps it visible but inert + tamper-guarded.
 *   - Re-verifies permission at click time to defeat synthetic clicks.
 */

interface FunctionGateProps {
  /** functionCode from the functionTree jsonb (CARD/WIDGET/ACTION leaf node). */
  functionCode: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
  /**
   * If true, renders children in a disabled state instead of removing them
   * from the DOM. Default false (strict zero-DOM-footprint removal).
   */
  allowDisabledState?: boolean;
}

export const useFunctionAccess = (functionCode: string): boolean => {
  const [aclRevision, setAclRevision] = useState(0);

  useEffect(() => {
    const sync = () => setAclRevision(prev => prev + 1);
    window.addEventListener('access-control-update', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('access-control-update', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return useMemo(() => {
    return hasFunctionPermission(functionCode);
  }, [functionCode, aclRevision]);
};

export const useFunctionAccessSet = (functionCodes: string[]): Record<string, boolean> => {
  const [aclRevision, setAclRevision] = useState(0);

  useEffect(() => {
    const sync = () => setAclRevision(prev => prev + 1);
    window.addEventListener('access-control-update', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('access-control-update', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const codesKey = functionCodes.join(',');

  return useMemo(() => {
    const result: Record<string, boolean> = {};
    for (const code of functionCodes) {
      result[code] = hasFunctionPermission(code);
    }
    return result;
  }, [codesKey, aclRevision]);
};

export const FunctionGate: React.FC<FunctionGateProps> = ({
  functionCode,
  fallback = null,
  children,
  allowDisabledState = false,
}) => {
  const isAllowed = useFunctionAccess(functionCode);

  if (!isAllowed) {
    if (allowDisabledState && React.isValidElement(children)) {
      return React.cloneElement(children as React.ReactElement<any>, {
        disabled: true,
        onClick: (e: React.MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
          message.error('Bạn không có quyền thực hiện thao tác này!');
          logAction('SECURITY_VIOLATION', { element: functionCode, text: `Cố gắng kích hoạt chức năng bị khóa qua DevTools: ${functionCode}` });
        },
      });
    }
    // Strict default: Zero DOM footprint — removed from the render tree.
    return <>{fallback}</>;
  }

  // Re-verify at execution time to defeat synthetic/tampered clicks.
  if (React.isValidElement(children)) {
    const originalOnClick = (children.props as any).onClick;
    return React.cloneElement(children as React.ReactElement<any>, {
      onClick: (e: React.MouseEvent) => {
        if (!hasFunctionPermission(functionCode)) {
          e.preventDefault();
          e.stopPropagation();
          message.error('Thao tác đã bị ngăn chặn. Bạn không có quyền thực hiện!');
          logAction('SECURITY_VIOLATION', { element: functionCode, text: `Phát hiện can thiệp DOM / JS synthetic click cho [${functionCode}]` });
          return;
        }
        if (originalOnClick) {
          originalOnClick(e);
        }
      },
    });
  }

  return <>{children}</>;
};

export default FunctionGate;
