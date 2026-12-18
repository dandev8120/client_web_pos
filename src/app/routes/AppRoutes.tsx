import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import {
  Error401,
  Error403,
  Error404,
  Error500,
  Error503,
  ErrorRouteGate,
  Maintenance,
  Upgrading,
  ComingSoon,
} from '@/app/routes/ErrorPages';
import { errorPath } from '@/utils/errorRoutes';
import { COMMUNICATION_INBOX_PATH, COMMUNICATION_MESSAGE_PATH, COMMUNICATION_NOTIFICATION_PATH } from '@/constants/functionCodes';
import { type ErrorCode, type ForbiddenRecovery } from '@/utils/errorRoutes';
const OverviewLayout = React.lazy(() => import('@/layouts/OverviewLayout'));
import { withSkeleton } from '@/components/feedback/withSkeleton';
import {
  AuditLogsSkeleton,
  FormsSkeleton,
  IconsSkeleton,
  OrdersSkeleton,
  ProductsSkeleton,
  AccessControlSkeleton,
  VatConfigSkeleton,
  ReportsSkeleton,
  EmailConfigSkeleton,
} from '@/components/feedback/skeletons/PageSkeletons';
import { FullScreenLoading } from '@/components/feedback/FullScreenLoading';
import { RequireAuthenticatedLayout, SigninSilentCallback } from '@/app/guards/AuthenticationGuards';
import type { UserSession } from '@/utils/session';
import type { AppPreferencesContext } from '@/types/appPreferences';

const Home = React.lazy(() => import('@/features/home/pages/HomePage'));
const Orders = withSkeleton(
  React.lazy(() => import('@/features/orders/pages/OrdersPage')),
  OrdersSkeleton,
);
const Products = withSkeleton(
  React.lazy(() => import('@/features/products/pages/ProductsPage')),
  ProductsSkeleton,
);
const Overview = React.lazy(() => import('@/features/overview/pages/OverviewPage'));
const Customers = ComingSoon;
const Promotions = ComingSoon;
const Forms = import.meta.env.DEV
  ? withSkeleton(
      React.lazy(() => import('@/features/development/pages/FormsPage')),
      FormsSkeleton,
    )
  : Error404;
const Icons = import.meta.env.DEV
  ? withSkeleton(
      React.lazy(() => import('@/features/development/pages/IconsPage')),
      IconsSkeleton,
    )
  : Error404;
const AccessControlManagement = withSkeleton(
  React.lazy(() => import('@/features/access-control/pages/AccessControlPage')),
  AccessControlSkeleton,
);
const CommunicationMessages = React.lazy(() => import('@/features/communication/pages/CommunicationMessagesPage'));

function CommunicationRedirect({ to }: Readonly<{ to: string }>) {
  const { search } = useLocation();
  const [pathname, defaults] = to.split('?');
  const params = new URLSearchParams(search);
  new URLSearchParams(defaults).forEach((value, key) => params.set(key, value));
  return <Navigate to={{ pathname, search: params.toString() }} replace />;
}

const InboxNotifications = React.lazy(() => import('@/features/communication/pages/InboxNotificationsPage'));
const AuditLogs = withSkeleton(
  React.lazy(() => import('@/features/audit/pages/AuditLogsPage')),
  AuditLogsSkeleton,
);
const Login = React.lazy(() => import('@/features/authentication/pages/LoginPage'));
const SigninCallback = React.lazy(() => import('@/features/authentication/pages/SigninCallbackPage'));
const VatConfig = withSkeleton(
  React.lazy(() => import('@/features/vat/pages/VatConfigPage')),
  VatConfigSkeleton,
);
const Reports = withSkeleton(
  React.lazy(() => import('@/features/reports/pages/ReportsPage')),
  ReportsSkeleton,
);
const ReportSchedules = withSkeleton(
  React.lazy(() => import('@/features/reports/pages/ReportSchedulesPage')),
  ReportsSkeleton,
);
const EmailConfig = withSkeleton(
  React.lazy(() => import('@/features/email/pages/EmailConfigPage')),
  EmailConfigSkeleton,
);
const AppConfig = React.lazy(() => import('@/features/system/pages/AppConfigPage'));

function ErrorRedirect({ code }: Readonly<{ code: ErrorCode }>) {
  return <Navigate to={errorPath(code)} replace />;
}

interface AppRoutesProps extends Omit<AppPreferencesContext, 'applyPreferences'> {
  user: UserSession | null;
  onLogout: () => Promise<void>;
  authorizationError?: ErrorCode;
  forbiddenRecovery?: ForbiddenRecovery;
}

export function AppRoutes({
  user,
  onLogout,
  authorizationError,
  forbiddenRecovery,
  themeMode,
  setThemeMode,
  layout,
  setLayout,
  setLanguage,
}: Readonly<AppRoutesProps>) {
  return (
    <Router>
      <React.Suspense fallback={<FullScreenLoading />}>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          <Route path="/signin-oidc" element={<SigninCallback />} />
          <Route path="/signin-silent-oidc" element={<SigninSilentCallback />} />
          <Route path="/signout-callback-oidc" element={<Navigate to="/login" replace />} />

          <Route path="/401" element={<Navigate to={errorPath(401)} replace />} />
          <Route path="/403" element={<Navigate to={errorPath(403)} replace />} />
          <Route path="/404" element={<Navigate to={errorPath(404)} replace />} />
          <Route path="/500" element={<Navigate to={errorPath(500)} replace />} />
          <Route path="/503" element={<Navigate to={errorPath(503)} replace />} />
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/upgrading" element={<Upgrading />} />

          <Route
            path="/"
            element={
              <RequireAuthenticatedLayout user={user}>
                <ErrorRouteGate bootstrapError={authorizationError}>
                  <OverviewLayout
                    user={user!}
                    onLogout={onLogout}
                    themeMode={themeMode}
                    setThemeMode={setThemeMode}
                    layout={layout}
                    setLayout={setLayout}
                    setLanguage={setLanguage}
                  />
                </ErrorRouteGate>
              </RequireAuthenticatedLayout>
            }
          >
            <Route index element={<Home />} />
            <Route path="home" element={<Home />} />
            <Route path="overview" element={<Overview />} />
            <Route path="dashboard" element={<Navigate to="/overview" replace />} />
            <Route path="reports">
              <Route index element={<Navigate to="/reports/summary" replace />} />
              <Route path="summary" element={<Reports />} />
              <Route path="schedules" element={<ReportSchedules />} />
            </Route>
            <Route path="sales">
              <Route path="orders" element={<Orders />} />
              <Route path="orders/detail/:site/:receipt" element={<Orders />} />
              <Route path="orders/detail/:site" element={<Orders />} />
              <Route path="orders/detail/*" element={<Orders />} />
              <Route path="products" element={<Products />} />
              <Route path="customers" element={<Customers />} />
              <Route path="promotions" element={<Promotions />} />
              <Route path="reports" element={<Navigate to="/reports/summary" replace />} />
            </Route>
            <Route path="communication">
              <Route index element={<Navigate to={COMMUNICATION_NOTIFICATION_PATH} replace />} />
              <Route path={COMMUNICATION_NOTIFICATION_PATH} element={<InboxNotifications />} />

              <Route path={COMMUNICATION_MESSAGE_PATH} element={<CommunicationMessages />} />
            </Route>
            <Route path="communication/inbox" element={<CommunicationRedirect to={COMMUNICATION_INBOX_PATH} />} />
            <Route path="notifications" element={<CommunicationRedirect to={COMMUNICATION_INBOX_PATH} />} />
            <Route path="notification-center" element={<CommunicationRedirect to={COMMUNICATION_NOTIFICATION_PATH} />} />
            <Route path="overview/notifications" element={<CommunicationRedirect to={COMMUNICATION_NOTIFICATION_PATH} />} />
            <Route path="system">
              <Route path="access-control" element={<AccessControlManagement />} />
              <Route path="app-config" element={<AppConfig />} />
              <Route path="vat-config" element={<VatConfig />} />
              <Route path="audit-logs" element={<AuditLogs />} />
              <Route path="email" element={<EmailConfig />} />
              {import.meta.env.DEV && <Route path="forms" element={<Navigate to="/library/forms" replace />} />}
              {import.meta.env.DEV && <Route path="icons" element={<Navigate to="/library/icons" replace />} />}
            </Route>
            {import.meta.env.DEV && (
              <Route path="library">
                <Route index element={<Navigate to="forms" replace />} />
                <Route path="forms" element={<Forms />} />
                <Route path="icons" element={<Icons />} />
              </Route>
            )}
            {/* Trang lỗi nằm trong layout để giữ sidebar + header. */}
            <Route path="error">
              <Route path="401" element={<Error401 />} />
              <Route path="403" element={<Error403 recovery={forbiddenRecovery} userRoles={user?.roles} />} />
              <Route path="404" element={<Error404 />} />
              <Route path="500" element={<Error500 />} />
              <Route path="503" element={<Error503 />} />
            </Route>
            <Route path="*" element={<ErrorRedirect code={404} />} />
          </Route>
        </Routes>
      </React.Suspense>
    </Router>
  );
}

export function CallbackRoutes() {
  return (
    <Router>
      <React.Suspense fallback={<FullScreenLoading />}>
        <Routes>
          <Route path="/signin-oidc" element={<SigninCallback />} />
          <Route path="/signin-silent-oidc" element={<SigninSilentCallback />} />
          <Route path="/signout-callback-oidc" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<SigninCallback />} />
        </Routes>
      </React.Suspense>
    </Router>
  );
}
