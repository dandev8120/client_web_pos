import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';
import PageContainer from "@/components/common/PageContainer";
import { useFunctionAccessSet } from "@/features/access-control/components/FunctionGate";
import EmailServerPanel from "../components/EmailServerPanel";
import EmailTemplatePanel from "../components/EmailTemplatePanel";
import { EmailLogPanel } from "../components/EmailLogPanel";
import { errorPath } from "@/utils/errorRoutes";
import {
  SYSTEM_EMAIL_VIEW,
  SYSTEM_EMAIL_CREATE,
  SYSTEM_EMAIL_EDIT,
  SYSTEM_EMAIL_DELETE,
  SYSTEM_EMAIL_SEND_TEST,
} from "@/constants/functionCodes";

/**
 * Phải nạp ĐÚNG và ĐỦ mọi code mà trang + các panel con sẽ hỏi.
 * useFunctionAccessSet chỉ trả về key cho code truyền vào — code chưa nạp sẽ
 * là undefined, mà panel so `=== true` nên nút sẽ bị disable im lặng.
 */
const ALL_CODES = [
  SYSTEM_EMAIL_VIEW,
  SYSTEM_EMAIL_CREATE,
  SYSTEM_EMAIL_EDIT,
  SYSTEM_EMAIL_DELETE,
  SYSTEM_EMAIL_SEND_TEST,
];

/**
 * 3 tab, cố định theo thứ tự này. URL dùng chỉ số 1..3, nên việc một tab bị ẩn
 * do thiếu quyền KHÔNG làm lệch số của các tab còn lại.
 */
const TABS = [
  { key: 'server', labelKey: 'eml_tab_server' },
  { key: 'template', labelKey: 'eml_tab_template' },
  { key: 'log', labelKey: 'eml_tab_log' },
] as const;

/**
 * Trang Cấu hình Email (/system/email) — MODULE SYSTEM.
 *
 *   Tab 1 Cấu hình server — SMTP để gửi (Server, Port, Email, Password, Name)
 *   Tab 2 Mẫu email       — CÁI VỎ: tiêu đề + HTML + danh sách biến
 *   Tab 3 Lịch sử gửi    — từng lần gửi + gửi lại
 *
 * Người nhận, dữ liệu nội dung và tệp đính kèm KHÔNG cấu hình ở đây —
 * service BE truyền vào lúc gửi qua EmailSendCommand.
 *
 * Tab hiện tại nằm trong URL dạng ?tab=1..3 để F5 và share link đều giữ
 * đúng tab (giống AccessControlManagement dùng ?tab=1|2).
 */
export default function EmailConfigPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const access = useFunctionAccessSet(ALL_CODES);

  const canView = access[SYSTEM_EMAIL_VIEW];

  const requested = Number(searchParams.get('tab'));
  const index =
    Number.isInteger(requested) && requested >= 1 && requested <= TABS.length
      ? requested - 1
      : 0;

  const setTab = (key: string) => {
    const next = TABS.findIndex((x) => x.key === key) + 1;
    if (next < 1) return;
    setSearchParams({ tab: String(next) }, { replace: true });
  };

  // Nội dung tab lấy theo bảng TABS. Tabs không gated theo quyền riêng —
  // quyền chỉ quyết định nút bên trong panel có bấm được hay không.
  const panels: Record<string, ReactNode> = {
    server: <EmailServerPanel access={access} />,
    template: <EmailTemplatePanel access={access} />,
    log: <EmailLogPanel access={access} />,
  };

  const tabItems: { key: string; label: string; children: ReactNode }[] = useMemo(
    () =>
      TABS.map((x) => ({
        key: x.key,
        label: t(x.labelKey),
        children: panels[x.key],
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, access],
  );

  // Không có quyền VIEW → điều hướng 403 (đổi URL, giữ returnUrl).
  if (!canView) {
    return <Navigate to={errorPath(403)} replace />;
  }

  return (
    <PageContainer
      tabItems={tabItems}
      activeTab={TABS[index].key}
      onTabChange={setTab}
    />
  );
}
