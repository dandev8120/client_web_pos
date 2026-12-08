import React, { useEffect, useMemo, useState } from 'react';
import { hasFunctionPermission } from '@/utils/accessControlSelectors';
import { logAction } from '@/services/auditLogger';
import { message } from '@/components/feedback/toastMessage';

/**
 * Deep-UI permission gate keyed by FUNCTION CODE.
 *
 * Answers "may this user see / click UI section, widget, action Y" for both
 * deep jsonb config nodes (CARD / WIDGET / ACTION leaves
 * of the functionTree).
 *
 * Runtime semantics:
 *   - Đọc quyền BE đã cấp trong memory của phiên hiện tại, không tin localStorage.
 *   - Mặc định ẩn phần tử thiếu quyền; allowDisabledState giữ phần tử bị khóa.
 *   - Kiểm tra lại khi click. BE vẫn kiểm soát quyền thực thi của mỗi request.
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
    const sync = () => setAclRevision((prev) => prev + 1);
    window.addEventListener('access-control-update', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('access-control-update', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return useMemo(() => {
    return hasFunctionPermission(functionCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aclRevision dùng để tính lại quyền khi ACL thay đổi
  }, [functionCode, aclRevision]);
};

export const useFunctionAccessSet = (functionCodes: string[]): Record<string, boolean> => {
  const [aclRevision, setAclRevision] = useState(0);

  useEffect(() => {
    const sync = () => setAclRevision((prev) => prev + 1);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- codesKey/aclRevision: tính lại quyền khi ACL hoặc danh sách mã đổi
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
          logAction('SECURITY_VIOLATION', {
            element: functionCode,
            text: `Cố gắng kích hoạt chức năng bị khóa qua DevTools: ${functionCode}`,
          });
        },
      });
    }
    // Strict default: Zero DOM footprint — removed from the render tree.
    return <>{fallback}</>;
  }

  // Quyền có thể thay đổi từ lúc render đến lúc click.
  if (React.isValidElement(children)) {
    const originalOnClick = (children.props as any).onClick;
    return React.cloneElement(children as React.ReactElement<any>, {
      'data-function-code': functionCode,
      onClick: (e: React.MouseEvent) => {
        if (!hasFunctionPermission(functionCode)) {
          e.preventDefault();
          e.stopPropagation();
          message.error('Thao tác đã bị ngăn chặn. Bạn không có quyền thực hiện!');
          logAction('SECURITY_VIOLATION', {
            element: functionCode,
            text: `Phát hiện can thiệp DOM / JS synthetic click cho [${functionCode}]`,
          });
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
