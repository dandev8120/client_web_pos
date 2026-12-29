import { ShellUtilities } from '@/layouts/ShellUtilities';
import { WorkspaceContext, useWorkspaceSelection } from '@/layouts/WorkspaceContext';
import { useMobileInputViewport } from '@/hooks/useMobileInputViewport';
import {
  AppstoreOutlined,
  BellOutlined,
  BookOutlined,
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  DesktopOutlined,
  DollarOutlined,
  EditOutlined,
  ExportOutlined,
  EyeOutlined,
  FileTextOutlined,
  FilterOutlined,
  FormatPainterOutlined,
  GiftOutlined,
  HistoryOutlined,
  HomeOutlined,
  IdcardOutlined,
  KeyOutlined,
  LayoutOutlined,
  LogoutOutlined,
  MailOutlined,
  MoreOutlined,
  MessageOutlined,
  MoonOutlined,
  PieChartOutlined,
  PlusOutlined,
  PrinterOutlined,
  RiseOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
  SearchOutlined,
  SettingOutlined,
  ShoppingCartOutlined,
  SunOutlined,
  SyncOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  AutoComplete,
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  FloatButton,
  Input,
  Layout,
  Menu,
  Modal,
  Popover,
  Radio,
  Select,
  Space,
  Tag,
  Typography,
  theme,
} from 'antd';
import { Command, PanelLeftClose, PanelLeftOpen, PanelRight, Store } from 'lucide-react';
import { siteService, TENANT_BRANCHES_STORAGE_KEY, TENANT_BRANCHES_UPDATED_EVENT } from '@/services/siteService';
import { SESSION_CACHE_RESET_EVENT } from '@/utils/authStorage';
import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { oidcAuthority } from '@/utils/oidcConfig';
import { trimTrailingSlashes } from '@/utils/text';

import appMetadata from '../../metadata.json';
import DataSectionSkeleton from '@/components/feedback/DataSectionSkeleton';
import ErrorBoundary from '@/components/common/ErrorBoundary';
import { PrinterConfigModal } from '@/features/printing/components/PrinterConfigModal';
import TopLoadingBar from '@/components/feedback/TopLoadingBar';
import {
  DEFAULT_ICON, ICON_NAMES, LAYOUT_USER, OVERVIEW,
  COMMUNICATION, COMMUNICATION_MESSAGE, COMMUNICATION_MESSAGE_PATH,
  COMMUNICATION_NOTIFICATION, COMMUNICATION_NOTIFICATION_INBOX, COMMUNICATION_NOTIFICATION_OPEN, COMMUNICATION_NOTIFICATION_PATH,
} from '@/constants/functionCodes';
import { FunctionNodeDto } from '@/types/accessControlContracts';
import { InboxMessageDto, InboxNotificationDto } from '@/types/inboxContracts';
import { APP_VERSION } from '@/generated/version';
import { errorPath } from '@/utils/errorRoutes';
import { accessControlService } from '@/services/accessControlService';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { goToNotification } from '@/utils/notificationNavigation';
import { inboxService, subscribeInbox } from '@/services/inboxService';
import { useInboxRealtime } from '@/hooks/useInboxRealtime';
import { message } from '@/components/feedback/toastMessage';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { loadPrinterConfig, loadPrinterStatuses } from '@/services/printerService';
import { getLocalizedFunctionTitle } from '@/utils/accessControlSelectors';


const { Header, Content, Sider, Footer } = Layout;
const { Title, Text } = Typography;

interface OverviewLayoutProps {
  user: { name: string; role?: string; [key: string]: any };
  onLogout: () => void;
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  layout: 'sidebar' | 'top';
  setLayout: (layout: 'sidebar' | 'top') => void;
  setLanguage: (language: 'vi' | 'en') => void;
}

function safeJsonParse(value: string | null) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function readOidcProfile() {
  try {
    // userStore đã chuyển sang sessionStorage (oidcConfig) — đọc session trước,
    // fallback localStorage cho session cũ chưa migrate.
    const pickFrom = (storage: Storage | undefined) => {
      if (!storage) return null;
      const oidcKey = Object.keys(storage).find((key) => key.startsWith('oidc.user:'));
      return safeJsonParse(oidcKey ? storage.getItem(oidcKey) : null);
    };
    const fromSession = pickFrom(typeof sessionStorage !== 'undefined' ? sessionStorage : undefined);
    if (fromSession?.profile) return fromSession.profile;
    const fromLocal = pickFrom(typeof localStorage !== 'undefined' ? localStorage : undefined);
    return fromLocal?.profile || {};
  } catch {
    return {};
  }
}

function firstText(...values: any[]) {
  const found = values.find((value) => value !== undefined && value !== null && String(value).trim() !== '');
  return found !== undefined ? String(found).trim() : '';
}

/**
 * Maps the icon *name* string stored in functionTree.json to an Ant Design icon.
 * The registry of valid names lives in ICON_NAMES (constants); this JSX map is
 * the only place that can hold React elements. Keep the two in sync — the
 * compile-time `satisfies Record<...>` below is intentionally loose (icon names
 * are data, not a TS union) but DEFAULT_ICON guarantees a stable fallback.
 */
const MENU_ICON_MAP: Record<string, React.ReactNode> = {
  home: <HomeOutlined />,
  dashboard: <PieChartOutlined />,
  overview: <PieChartOutlined />,
  rise: <RiseOutlined />,
  'shopping-cart': <ShoppingCartOutlined />,
  appstore: <AppstoreOutlined />,
  team: <TeamOutlined />,
  gift: <GiftOutlined />,
  desktop: <DesktopOutlined />,
  book: <BookOutlined />,
  safety: <SafetyCertificateOutlined />,
  setting: <SettingOutlined />,
  history: <HistoryOutlined />,
  layout: <LayoutOutlined />,
  message: <MessageOutlined />,
  bell: <BellOutlined />,
  eye: <EyeOutlined />,
  filter: <FilterOutlined />,
  export: <ExportOutlined />,
  dollar: <DollarOutlined />,
  edit: <EditOutlined />,
  delete: <DeleteOutlined />,
  printer: <PrinterOutlined />,
  save: <SaveOutlined />,
  sync: <SyncOutlined />,
  check: <CheckOutlined />,
  close: <CloseOutlined />,
  plus: <PlusOutlined />,
  search: <SearchOutlined />,
  FileTextOutlined: <FileTextOutlined />,
};

function resolveMenuIcon(icon?: string) {
  const key = String(icon || '').trim();
  // ICON_NAMES is the authoritative registry; an unregistered name falls back
  // to DEFAULT_ICON so a typo in the jsonb still renders something stable.
  const resolvedKey = ICON_NAMES.has(key) ? key : DEFAULT_ICON;
  return MENU_ICON_MAP[resolvedKey] || MENU_ICON_MAP[DEFAULT_ICON];
}

function preloadRoute(path: string) {
  const route = path.split('?')[0].replace(/\/$/, '').toLowerCase();
  if (route === '/sales/orders') void import('@/features/orders/pages/OrdersPage').catch(() => undefined);
  if (route === '/sales/products') void import('@/features/products/pages/ProductsPage').catch(() => undefined);
}

/* Route chunk đang tải dở (mạng yếu) mới hiện skeleton — chunk nhanh thì thôi, đỡ chớp */
function RouteSkeletonFallback() {
  return (
    <div style={{ padding: '24px 0' }}>
      <DataSectionSkeleton />
    </div>
  );
}

function buildMenuItemsFromNavTree(nodes: FunctionNodeDto[], language: string): any[] {
  return nodes.map((node) => {
    const label = getLocalizedFunctionTitle(node, language);
    const children = node.children?.length ? buildMenuItemsFromNavTree(node.children, language) : undefined;
    const url = String(node.url || '').trim();
    // Thẻ <a href> thường: browser nhận diện link (hover hiện url góc màn hình,
    // chuột phải có "Open link in new tab"). Left-click giữ navigation SPA (onClick).
    const labelNode = url ? (
      <a href={url} onMouseEnter={() => preloadRoute(url)} onFocus={() => preloadRoute(url)}>
        {label}
      </a>
    ) : (
      label
    );
    return {
      key: url || node.functionCode,
      icon: resolveMenuIcon(node.icon),
      label: labelNode,
      children: children?.length ? children : undefined,
    };
  });
}

const NON_ROUTABLE_BREADCRUMB_PATHS = new Set(['/sales', '/reports', '/communication', '/system', '/library', '/error']);

function collectFunctionUrlTitles(nodes: FunctionNodeDto[], lang: string, target = new Map<string, string>()): Map<string, string> {
  for (const node of nodes) {
    if (node.url) {
      const title = node.titleName?.[lang] || node.titleName?.vi || node.titleName?.en;
      if (title) target.set(node.url, title);
    }
    if (node.children?.length) collectFunctionUrlTitles(node.children, lang, target);
  }
  return target;
}

function buildBreadcrumbPathMap(t: (key: string) => string, language: string): Record<string, string> {
  return {
    home: t('home'),
    overview: getFunctionTitleByCode(OVERVIEW, t('overview'), language),
    dashboard: getFunctionTitleByCode(OVERVIEW, t('overview'), language),
    sales: getFunctionTitleByCode('SALES', t('sales'), language),
    orders: getFunctionTitleByCode('SALES_ORDERS', t('orders'), language),
    products: getFunctionTitleByCode('SALES_PRODUCTS', t('products'), language),
    customers: getFunctionTitleByCode('SALES_CUSTOMERS', t('customers'), language),
    promotions: getFunctionTitleByCode('SALES_PROMOTIONS', t('nav_promotions'), language),
    reports: getFunctionTitleByCode('REPORTS', t('nav_reports'), language),
    summary: getFunctionTitleByCode('REPORTS_SUMMARY', t('nav_reports_summary'), language),
    schedules: getFunctionTitleByCode('REPORTS_SCHEDULES', t('nav_reports_schedules'), language),
    communication: getFunctionTitleByCode(COMMUNICATION, t('nav_communication'), language),
    notification: getFunctionTitleByCode(COMMUNICATION_NOTIFICATION, t('notifications'), language),
    message: getFunctionTitleByCode(COMMUNICATION_MESSAGE, t('messages'), language),
    system: getFunctionTitleByCode('SYSTEM', t('nav_system'), language),
    'access-control': getFunctionTitleByCode('SYSTEM_ACCESS_CONTROL', t('nav_access_control'), language),
    'app-config': getFunctionTitleByCode('SYSTEM_APP_CONFIG', t('nav_app_config'), language),
    'vat-config': getFunctionTitleByCode('SYSTEM_VAT_CONFIG', t('nav_vat_config'), language),
    'audit-logs': getFunctionTitleByCode('SYSTEM_AUDIT_LOGS', t('audit_logs'), language),
    email: getFunctionTitleByCode('SYSTEM_EMAIL', t('nav_email_config'), language),
    documentation: t('documentation'),
    library: t('nav_library'),
    invoices: t('invoices'),
    forms: t('forms'),
    icons: t('icons'),
    inventory: t('inventory'),
    ui_elements: t('ui_elements'),
    components: t('nav_components'),
    detail: t('nav_detail'),
    error: t('nav_error'),
  };
}

function SidebarBrandName({ name }: { name: string }) {
  const viewportRef = React.useRef<HTMLSpanElement>(null);
  const textRef = React.useRef<HTMLSpanElement>(null);
  const [duration, setDuration] = useState(0);

  React.useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const text = textRef.current;
    if (!viewport || !text) return;
    const measure = () => {
      const width = text.getBoundingClientRect().width;
      // Each copy includes its trailing gap. Scroll at 16 CSS pixels per second.
      const stride = text.offsetWidth + 24;
      setDuration(width > viewport.getBoundingClientRect().width ? stride / 16 : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(text);
    return () => observer.disconnect();
  }, [name]);

  return (
    <span ref={viewportRef} className="pos-brand-viewport">
      <span className="pos-brand-track" data-scrolling={duration > 0} style={{ animationDuration: `${duration}s` }}>
        <span ref={textRef}>{name}</span>
        {duration > 0 && <span aria-hidden="true">{name}</span>}
      </span>
    </span>
  );
}

const OverviewLayout: React.FC<OverviewLayoutProps> = ({
  user,
  onLogout,
  themeMode,
  setThemeMode,
  layout,
  setLayout,
  setLanguage,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [mobileMenuVisible, setMobileMenuVisible] = useState(false);
  const [documentationOpen, setDocumentationOpen] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [userInfoVisible, setUserInfoVisible] = useState(false);
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);
  React.useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [searchValue, setSearchValue] = useState('');
  const searchInputRef = React.useRef<React.ComponentRef<typeof AutoComplete>>(null);
  const drawerSearchRef = React.useRef<React.ComponentRef<typeof AutoComplete>>(null);
  const focusOnOpen = React.useRef(false);
  const isMobile = windowWidth < 768;
  const isTablet = windowWidth < 992;

  const openQuickSearch = React.useCallback(() => {
    if (isTablet || layout === 'top') {
      if (mobileMenuVisible) drawerSearchRef.current?.focus();
      else {
        focusOnOpen.current = true;
        setMobileMenuVisible(true);
      }
    } else {
      if (collapsed) {
        focusOnOpen.current = true;
        setCollapsed(false);
      } else searchInputRef.current?.focus();
    }
  }, [collapsed, isTablet, layout, mobileMenuVisible]);

  React.useLayoutEffect(() => {
    if (!collapsed && !isTablet && layout === 'sidebar' && focusOnOpen.current) {
      searchInputRef.current?.focus();
      focusOnOpen.current = false;
    }
  }, [collapsed, isTablet, layout]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openQuickSearch();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openQuickSearch]);

  React.useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const navigate = useNavigate();
  const location = useLocation();
  useMobileInputViewport(location.pathname);
  const { token } = theme.useToken();
  const { t, i18n } = useTranslation();
  const [tenantBranches, setTenantBranches] = useState(siteService.getTenantBranches);
  const workspace = useWorkspaceSelection(user, tenantBranches);
  const siteOptions = useMemo(() => tenantBranches.map(branch => ({
    value: branch.maSite,
    label: branch.tenSite ? `${branch.maSite} · ${branch.tenSite}` : branch.maSite,
  })), [tenantBranches]);
  const workspaceVisible = mobileMenuVisible || (layout === 'sidebar' && !isTablet && !collapsed);
  React.useEffect(() => {
    const sync = () => {
      const branches = siteService.getTenantBranches();
      setTenantBranches(branches);
    };
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === TENANT_BRANCHES_STORAGE_KEY) sync();
    };
    window.addEventListener(TENANT_BRANCHES_UPDATED_EVENT, sync);
    window.addEventListener(SESSION_CACHE_RESET_EVENT, sync);
    window.addEventListener('storage', onStorage);
    sync();
    if (workspaceVisible && !siteService.getTenantBranches().length) {
      void siteService.refreshTenantBranches().catch(() => {});
    }
    return () => {
      window.removeEventListener(TENANT_BRANCHES_UPDATED_EVENT, sync);
      window.removeEventListener(SESSION_CACHE_RESET_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [workspaceVisible]);

  const [notifications, setNotifications] = useState<InboxNotificationDto[]>([]);
  const [messages, setMessages] = useState<InboxMessageDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const inboxAccess = useFunctionAccessSet([COMMUNICATION_NOTIFICATION_INBOX, COMMUNICATION_NOTIFICATION_OPEN]);
  const inboxEnabled = inboxAccess[COMMUNICATION_NOTIFICATION_INBOX];
  useInboxRealtime(inboxEnabled);
  React.useEffect(() => {
    if (!inboxEnabled) return;
    let active = true;
    let generation = 0;
    const reload = () => {
      const current = ++generation;
      void Promise.all([inboxService.getNotifications(), inboxService.countUnread()]).then(([list, count]) => {
        if (!active || current !== generation) return;
        setNotifications(list.data);
        setUnreadCount(count);
      }).catch(() => {
        // A transient disconnect leaves the last loaded data available for the next refresh.
      });
    };
    const stop = subscribeInbox(reload);
    reload();
    return () => { active = false; stop(); };
  }, [inboxEnabled]);
  React.useEffect(() => {
    let active = true;
    void inboxService.getMessages().then((data) => {
      if (active) setMessages(data);
    }).catch(() => {
      if (active) setMessages([]);
    });
    return () => { active = false; };
  }, []);

  const handleLogout = () => {
    onLogout();
  };

  const openSsoAccountManagement = () => {
    const accountPath = import.meta.env.VITE_OIDC_ACCOUNT_MANAGEMENT_PATH || '/manage';
    window.location.assign(
      `${oidcAuthority}${accountPath.startsWith('/') ? accountPath : '/'.concat(accountPath, '')}`,
    );
  };

  const openSsoChangePassword = () => {
    const returnUrl = `${window.location.origin}${location.pathname}${location.search}${location.hash}`;
    const targetUrl = new URL('/manage/changepassword', `${oidcAuthority}/`);
    targetUrl.searchParams.set('returnUrl', returnUrl);
    window.location.assign(targetUrl.toString());
  };

  const changeLanguage = (lng: string) => {
    setLanguage(lng as 'vi' | 'en');
  };

  const [aclRevision, setAclRevision] = useState(0);

  // Browser tab title follows the backend-owned function tree. Match the
  // deepest route so detail pages inherit their parent page title.
  React.useEffect(() => {
    const pathname = trimTrailingSlashes(location.pathname).toLowerCase() || '/';
    const candidates: FunctionNodeDto[] = [];
    const visit = (nodes: FunctionNodeDto[]) =>
      nodes.forEach((node) => {
        const url = trimTrailingSlashes(String(node.url || '').split('?')[0]).toLowerCase() || '/';
        if (url !== '/' && (pathname === url || pathname.startsWith(`${url}/`))) candidates.push(node);
        if (node.children?.length) visit(node.children);
      });
    visit(accessControlService.getFunctionTree());
    const pageNode = candidates.toSorted((a, b) => String(b.url || '').length - String(a.url || '').length)[0];
    const pageTitle = pageNode ? getLocalizedFunctionTitle(pageNode, i18n.language) : '';
    document.title = pageTitle ? `${appMetadata.title} | ${pageTitle}` : appMetadata.title;
  }, [location.pathname, i18n.language, aclRevision]);

  // Live State for activeUserSession — bám theo user OIDC (memory), không đọc blob session nữa.
  const [activeUser, setActiveUser] = useState<any>(() => user);

  React.useEffect(() => {
    // 'access-control-update' bắn ra ngay SAU khi service đã lưu dữ liệu mới
    // (fetchMe/mutations) -> chỉ bump revision để đọc lại, KHÔNG invalidate
    // (invalidate ở đây sẽ xóa chính cache vừa nạp gây race phải load 2 lần).
    const syncUser = () => {
      setActiveUser(user);
      setAclRevision((prev) => prev + 1);
    };
    const unsubscribeStorage = accessControlService.subscribeAuthorizationStorage();
    window.addEventListener('access-control-update', syncUser);
    window.addEventListener('authChange', syncUser);
    // đồng bộ chéo-tab: tab khác đăng xuất/sửa quyền sẽ sửa localStorage -> nhận 'storage'
    window.addEventListener('storage', syncUser);

    return () => {
      unsubscribeStorage();
      window.removeEventListener('access-control-update', syncUser);
      window.removeEventListener('authChange', syncUser);
      window.removeEventListener('storage', syncUser);
    };
  }, [user]);

  //  Permission Filter for Menu
  const userRoles = useMemo(() => {
    return activeUser?.roles || [activeUser?.role || 'user'];
  }, [activeUser]);

  const displayUser = useMemo(() => {
    const profile = readOidcProfile();
    let roles: any;
    if (Array.isArray(user?.roles)) {
      roles = user.roles;
    } else if (Array.isArray(activeUser?.roles)) {
      roles = activeUser.roles;
    } else {
      roles = [];
    }
    const role = firstText(user?.role, activeUser?.role, profile.role, roles[0]);
    const code = firstText(
      profile.employeeCode,
      profile.employee_code,
      profile.employeeId,
      profile.employee_id,
      activeUser?.employeeCode,
      activeUser?.employeeId,
      user?.employeeCode,
      user?.employeeId,
      profile.sub,
      activeUser?.id,
      user?.id,
    );

    return {
      name: firstText(
        profile.name,
        profile.preferred_username,
        profile.nickname,
        user?.name,
        activeUser?.name,
        profile.email,
        'OIDC User',
      ),
      preferredUsername: firstText(
        profile.preferred_username,
        user?.preferred_username,
        activeUser?.preferred_username,
        user?.username,
        activeUser?.username,
      ),
      email: firstText(profile.email, user?.email, activeUser?.email),
      code,
      role,
    };
  }, [activeUser, user]);
  const displayUserMeta = firstText(displayUser.email, displayUser.code, displayUser.role);
  const userProfileRows = useMemo(
    () => [
      { key: 'name', label: t('layout_user_profile_name'), value: displayUser.name, icon: <UserOutlined /> },
      {
        key: 'preferred_username',
        label: t('layout_user_profile_employee_code'),
        value: displayUser.preferredUsername || t('layout_user_profile_empty'),
        icon: <IdcardOutlined />,
      },
      {
        key: 'email',
        label: t('layout_user_profile_email'),
        value: displayUser.email || t('layout_user_profile_empty'),
        icon: <MailOutlined />,
      },
    ],
    [displayUser.email, displayUser.name, displayUser.preferredUsername, t],
  );

  const filteredMenuItems = useMemo(() => {
    const navTree = accessControlService.getVisibleNavTree(userRoles).filter((node) => node.url !== '/library');
    const items = buildMenuItemsFromNavTree(navTree, i18n.language || 'vi');
    if (import.meta.env.DEV)
      items.push({
        key: '/library',
        label: t('library', 'Kho mẫu'),
        icon: <BookOutlined />,
        children: [
          { key: '/library/forms', label: <Link to="/library/forms">{t('forms')}</Link>, icon: <LayoutOutlined /> },
          { key: '/library/icons', label: <Link to="/library/icons">{t('icons')}</Link>, icon: <AppstoreOutlined /> },
        ],
      });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aclRevision cache-buster: tinh lai menu khi quyen/access-control doi (ke ca chéo tab)
  }, [userRoles, i18n.language, t, aclRevision]);

  /**
   * Tri-state route guard resolved from the live functionTree jsonb:
   *   notFound   -> the target function is disabled (Vô Hiệu Hóa) or lives under
   *                 a disabled parent: the UI is not allowed to exist -> 404.
   *   forbidden  -> the function is enabled but this role has no grant
   *                 (Không Cấp Quyền) -> 403.
   *   allowed    -> granted (or the URL is not ACL-managed).
   */
  const routeAccess = useMemo(() => {
    const pathname = location.pathname;
    if (/^\/error\/(401|403|404|500|503)$/.test(pathname)) return 'allowed';
    if (
      pathname === '/library' ||
      pathname.startsWith('/library/') ||
      pathname === '/system/forms' ||
      pathname === '/system/icons'
    ) {
      return import.meta.env.DEV ? 'allowed' : 'notFound';
    }
    return accessControlService.resolveRouteAccess(pathname, userRoles);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- aclRevision cache-buster: re-evaluate khi access-control doi (ke ca chéo tab)
  }, [location.pathname, userRoles, aclRevision]);

  // Flatten menu for search
  const searchableModules = useMemo(() => {
    const modules: { key: string; value: string; label: string; path: string }[] = [];
    const walk = (items: FunctionNodeDto[]) => {
      items.forEach((item) => {
        if (item.children?.length) {
          walk(item.children);
        } else if (item.url) {
          const title = getLocalizedFunctionTitle(item, i18n.language || 'vi');
          modules.push({
            key: item.url,
            value: item.url,
            label: title,
            path: item.url,
          });
        }
      });
    };
    walk(accessControlService.getVisibleNavTree(userRoles).filter((node) => node.url !== '/library'));
    if (import.meta.env.DEV)
      modules.push(
        { key: '/library/forms', value: '/library/forms', label: t('forms'), path: '/library/forms' },
        { key: '/library/icons', value: '/library/icons', label: t('icons'), path: '/library/icons' },
      );
    return modules;
  }, [userRoles, t, i18n.language]);

  const breadcrumbs = useMemo(() => {
    const pathSnippets = location.pathname.split('/').filter(Boolean);
    const lang = (i18n.language || 'vi').startsWith('en') ? 'en' : 'vi';
    const urlTitleMap = collectFunctionUrlTitles(accessControlService.getFunctionTree(), lang);
    const pathMap = buildBreadcrumbPathMap(t, i18n.language);
    const homeItem = { title: <Link to="/">{t('home')}</Link> };

    if (location.pathname === '/' || location.pathname === '') {
      return [homeItem];
    }

    const breadcrumbItems = pathSnippets.map((snippet, index) => {
      const url = `/${pathSnippets.slice(0, index + 1).join('/')}`;
      const label = urlTitleMap.get(url) || pathMap[snippet] || snippet.charAt(0).toUpperCase() + snippet.slice(1);
      const isLast = index === pathSnippets.length - 1;
      return {
        title: isLast || NON_ROUTABLE_BREADCRUMB_PATHS.has(url) ? label : <Link to={url}>{label}</Link>,
      };
    });

    return [homeItem, ...breadcrumbItems];
  }, [location.pathname, t, i18n.language]);

  const openNotification = (id: string) => {
    void inboxService.open(id).then((item) => {
      goToNotification(item.targetUrl, navigate);
    }).catch((error: Error) => message.error(error.message));
  };

  const currentLang = (i18n.language || 'vi').startsWith('en') ? 'en' : 'vi';

  const themeMenuItems = [
    { key: 'light', label: t('theme_light'), icon: <SunOutlined />, onClick: () => setThemeMode('light') },
    { key: 'dark', label: t('theme_dark'), icon: <MoonOutlined />, onClick: () => setThemeMode('dark') },
    { key: 'system', label: t('theme_system'), icon: <DesktopOutlined />, onClick: () => setThemeMode('system') },
  ];

  const langMenuItems = [
    {
      key: 'vi',
      label: (
        <Space>
          <img src="https://flagcdn.com/w20/vn.png" alt="VN" style={{ width: 18 }} /> Tiếng Việt
        </Space>
      ),
      onClick: () => changeLanguage('vi'),
    },
    {
      key: 'en',
      label: (
        <Space>
          <img src="https://flagcdn.com/w20/us.png" alt="US" style={{ width: 18 }} /> English
        </Space>
      ),
      onClick: () => changeLanguage('en'),
    },
  ];

  const notificationContent = (
    <div style={{ width: 'min(320px, calc(100vw - 32px))' }}>
      <div style={{ maxHeight: 'min(400px, 60dvh)', overflowY: 'auto' }}>
        {notifications.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('no_data')} />
        ) : (
          notifications.map((item) => (
            <button
              type="button"
              key={item.id}
              disabled={!inboxAccess[COMMUNICATION_NOTIFICATION_OPEN]}
              onClick={() => openNotification(item.id)}
              style={{
                padding: '12px 16px',
                cursor: 'pointer',
                borderBottom: `1px solid ${token.colorBorderSecondary}`,
                transition: 'all 0.2s',
                background: item.read ? 'transparent' : `${token.colorPrimaryBg}`,
              }}
              className="native-action notification-item"
            >
              <div style={{ display: 'flex', gap: 12 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: token.colorInfoBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <BellOutlined style={{ color: token.colorInfo }} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div style={{ fontSize: 13, fontWeight: item.read ? 500 : 700, lineHeight: '1.4' }}>
                      {item.title}
                    </div>
                    {!item.read && <Badge dot color={token.colorPrimary} />}
                  </div>
                  {item.preview && <div className="mt-1 line-clamp-2 text-xs">{item.preview}</div>}

                  <div style={{ fontSize: 11, color: token.colorTextDescription, marginTop: 8 }}>{new Date(item.time).toLocaleString(currentLang === 'vi' ? 'vi-VN' : 'en-US')}</div>
                </div>
              </div>
            </button>
          ))
        )}
      </div>
      <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}` }}>
        <Button type="link" block style={{ height: 44 }} onClick={() => navigate(COMMUNICATION_NOTIFICATION_PATH)}>
          {t('view_all_notifications')}
        </Button>
      </div>
    </div>
  );

  const messageContent = (
    <div style={{ width: 'min(300px, calc(100vw - 64px))' }}>
      <div
        style={{ padding: '12px 16px', fontWeight: 'bold', borderBottom: `1px solid ${token.colorBorderSecondary}` }}
      ></div>
      <div style={{ maxHeight: 'min(400px, 60dvh)', overflowY: 'auto' }}>
        {messages.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('no_data')} />
        ) : (
          messages.map((item, index) => (
            <div
              onFocus={(e) => (e.currentTarget.style.background = '#f5f5f5')}
              key={item.id}
              style={{
                padding: '12px 16px',
                cursor: 'pointer',
                display: 'flex',
                gap: 12,
                borderBottom: index === 0 ? `1px solid ${token.colorBorderSecondary}` : 'none',
                transition: 'background 0.3s',
              }}
              onMouseOver={(e) => (e.currentTarget.style.background = '#f5f5f5')}
              onMouseOut={(e) => (e.currentTarget.style.background = 'transparent')}
              onBlur={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <Avatar icon={<UserOutlined />} />
              <div style={{ flex: 1, overflow: 'hidden' }}>
                <div
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}
                >
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{item.user}</span>
                  <span style={{ fontSize: 11, color: '#999' }}>{item.time}</span>
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: token.colorTextSecondary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {item.msg}
                </div>
              </div>
            </div>
          ))
        )}
      </div>
      <Divider style={{ margin: 0 }} />
      <Button type="link" block onClick={() => navigate(COMMUNICATION_MESSAGE_PATH)}>
        {t('check_all_messages')}
      </Button>
    </div>
  );

  const userMenuItems: any[] = [
    {
      key: 'user-info',
      label: (
        <div className="py-1 px-1 border-b border-slate-100 dark:border-slate-800 max-w-[220px] cursor-pointer">
          <div className="font-bold text-slate-800 dark:text-slate-100 text-sm truncate">{displayUser.name}</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
            <span className="font-semibold text-blue-600 dark:text-blue-400">{displayUserMeta}</span>
          </div>
        </div>
      ),
    },
    {
      key: 'account-management',
      label: t('layout_user_menu_account'),
      icon: <UserOutlined />,
    },
    {
      key: 'change-password',
      label: t('layout_user_menu_change_password'),
      icon: <KeyOutlined />,
    },
    { type: 'divider' },
    { key: 'logout', label: t('logout'), icon: <LogoutOutlined />, danger: true },
  ];

  const handleUserMenuClick = ({ key }: { key: string }) => {
    if (key === 'user-info') {
      setUserInfoVisible(true);
      return;
    }
    if (key === 'account-management') {
      openSsoAccountManagement();
      return;
    }
    if (key === 'change-password') {
      openSsoChangePassword();
      return;
    }
    if (key === 'logout') {
      handleLogout();
    }
  };

  const sidebarBackground = token.colorBgContainer;
  const logoSection = (isCollapsed: boolean, isSidebar: boolean) => {
    const logoUrl = (appMetadata as any)?.logoUrl;
    const projectName = (appMetadata as any)?.shortName || 'POS CENTER';

    return (
      <button
        type="button"
        className="native-action"
        aria-label={projectName}
        title={projectName}
        onClick={() => void navigate('/')}
        style={{
          minHeight: isSidebar ? 40 : 64,
          width: isSidebar ? '100%' : 'auto',
          minWidth: 0,
          margin: isSidebar ? 0 : '0 24px 0 0',
          display: 'flex',
          gap: 8,
          alignItems: 'center',
          justifyContent: isCollapsed && isSidebar ? 'center' : 'flex-start',
          background: isSidebar ? sidebarBackground : 'transparent',
          borderRadius: 12,
          padding: isSidebar ? 0 : '0 16px',
          flexShrink: isSidebar ? 1 : 0,
          cursor: 'pointer',
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            background: logoUrl ? 'transparent' : token.colorPrimary,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              referrerPolicy="no-referrer"
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          ) : (
            <AppstoreOutlined style={{ color: '#fff', fontSize: 18 }} />
          )}
        </div>
        {!isCollapsed && (
          <Title
            level={4}
            style={{
              margin: 0,
              color: token.colorText,
              fontSize: 18,
              width: isSidebar ? '100%' : undefined,
              minWidth: 0,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
          >
            {isSidebar ? <SidebarBrandName name={projectName} /> : projectName}
          </Title>
        )}
      </button>
    );
  };

  React.useEffect(() => {
    setMobileMenuVisible(false);
  }, [location.pathname]);

  const selectedMenuPath = useMemo(() => {
    const paths: string[] = [];
    const walk = (items: typeof filteredMenuItems) => {
      items.forEach((item) => {
        if (!item) return;
        const key = String(item.key ?? '');
        if (key.startsWith('/') && (location.pathname === key || location.pathname.startsWith(`${key}/`)))
          paths.push(key);
        if ('children' in item && item.children) walk(item.children);
      });
    };
    walk(filteredMenuItems);
    paths.sort((left, right) => right.length - left.length);
    return paths[0] ?? location.pathname;
  }, [filteredMenuItems, location.pathname]);

  const mainMenu = (mode: 'horizontal' | 'inline') => (
    <Menu
      className={mode === 'inline' ? 'pos-sidebar-menu' : undefined}
      styles={mode === 'inline' && (!collapsed || isTablet) ? { subMenu: {
        item: { paddingInlineStart: 16 },
      } } : undefined}
      theme={isDark ? 'dark' : 'light'}
      selectedKeys={[selectedMenuPath]}
      mode={mode}

      items={filteredMenuItems}
      onClick={({ key, domEvent }) => {
        if (key === '/docs') {
          setMobileMenuVisible(false);
          return;
        }
        // Left-click trên <a>: chặn reload trang, giữ navigation SPA.
        // Chuột phải / Ctrl+click: browser tự handle (mở tab mới, copy link...).
        (domEvent as React.MouseEvent).preventDefault();
        if (String(key).startsWith('/')) {
          void navigate(key);
        }
        setMobileMenuVisible(false);
      }}
      style={{
        border: 'none',
        background: 'transparent',
        flex: mode === 'horizontal' ? 1 : 'none',
        minWidth: 0,
      }}
    />
  );

  const renderUtilities = (inSidebar = false, sidebarCollapsed = false) => (
    <ShellUtilities
      inSidebar={inSidebar}
      collapsed={sidebarCollapsed}
      themeMode={themeMode}
      currentLang={currentLang}
      themeMenuItems={themeMenuItems}
      langMenuItems={langMenuItems}
      userMenuItems={userMenuItems}
      hasPermission={(code) => accessControlService.hasGrantedFunctionCode(code, userRoles)}
      messageContent={messageContent}
      notificationContent={notificationContent}
      messageCount={messages.length}
      unreadCount={unreadCount}
      isTablet={isTablet}
      isMobile={isMobile}
      setSettingsVisible={setSettingsVisible}
      setMobileMenuVisible={setMobileMenuVisible}
      displayUser={displayUser}
      displayUserMeta={displayUserMeta}
      handleUserMenuClick={handleUserMenuClick}
      handleLogout={handleLogout}
    />
  );

  const getSidebarContent = (isDrawer: boolean = false) => {
    const isCollapsed = isDrawer ? false : collapsed;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, color: token.colorText }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexDirection: isCollapsed ? 'column' : 'row',
            padding: isCollapsed ? '14px 6px 0' : '12px',
            gap: isCollapsed ? 4 : 6,
          }}
        >
          {isCollapsed && logoSection(true, true)}
          <Button type="text"
            icon={isCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            aria-expanded={!isCollapsed}
            aria-label={t(isCollapsed ? 'sidebar_open' : 'sidebar_close')}
            title={t(isCollapsed ? 'sidebar_open' : 'sidebar_close')}
            onClick={() => isDrawer ? setMobileMenuVisible(false) : setCollapsed(value => !value)}
            style={isCollapsed ? { width: 40, height: 40, padding: 0 } : { flexShrink: 0 }}
          />
          {!isCollapsed && <div style={{ flex: 1, minWidth: 0 }}>{logoSection(false, true)}</div>}
        </div>
        {!isCollapsed && (
          <div style={{ padding: '0 12px 8px' }}>
            <Select
              prefix={<Store size={15} aria-hidden />}
              aria-label={t('sidebar_workspace')}
              placeholder={t('sidebar_workspace')}
              value={workspace.branch?.maSite}
              options={siteOptions}
              onChange={workspace.select}
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: '100%' }}
            />
          </div>
        )}
        {isCollapsed ? (
          <Button
            type="text"
            icon={<SearchOutlined style={{ fontSize: 18 }} />}
            aria-label={t('quick_search_placeholder')}
            aria-keyshortcuts="Control+k Meta+k"
            title={t('quick_search_placeholder')}
            onClick={openQuickSearch}
            style={{ alignSelf: 'center', width: 40, height: 40, padding: 0, marginTop: 4 }}
          />
        ) : (
          <div style={{ padding: '4px 12px', marginBottom: 8 }}>
            <AutoComplete
              ref={isDrawer ? drawerSearchRef : searchInputRef}
              options={searchableModules}
              value={searchValue}
              onChange={setSearchValue}
              style={{ width: '100%' }}
              onSelect={(_value, option) => {
                void navigate(option.path);
                setSearchValue('');
                if (isDrawer) setMobileMenuVisible(false);
              }}
              filterOption={(inputValue, option) =>
                Boolean(option?.label.toLocaleLowerCase().includes(inputValue.toLocaleLowerCase()))
              }
            >
              <Input
                placeholder={t('quick_search_placeholder')}
                aria-label={t('quick_search_placeholder')}
                aria-keyshortcuts="Control+k Meta+k"
                prefix={<SearchOutlined style={{ color: token.colorTextSecondary }} />}
                suffix={
                  <kbd style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: token.colorTextSecondary, whiteSpace: 'nowrap' }}>
                    <Command size={13} aria-hidden />
                    {/Mac|iPhone|iPad/i.test(navigator.platform) ? 'K' : 'Ctrl+K'}
                  </kbd>
                }
                variant="borderless"
                style={{
                  borderRadius: 8,
                  background: token.colorFillQuaternary,
                  fontSize: 12,
                }}
              />
            </AutoComplete>
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 16 }} className="custom-scrollbar">
          {mainMenu('inline')}
        </div>

        <div style={{
          borderTop: `1px solid ${token.colorBorderSecondary}`,
          padding: isCollapsed ? '8px 4px max(8px, env(safe-area-inset-bottom))' : '8px 14px max(8px, env(safe-area-inset-bottom))',
          flexShrink: 0,
          background: token.colorBgContainer,
          display: 'flex',
          flexDirection: isCollapsed ? 'column-reverse' : 'row',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'flex-start' : 'space-between',
          gap: 8,
        }}>
          {accessControlService.hasGrantedFunctionCode(LAYOUT_USER, userRoles) && (
            <Dropdown
              menu={{ items: userMenuItems, onClick: handleUserMenuClick }}
              trigger={['click']}
              placement={isCollapsed ? 'rightTop' : 'topLeft'}
            >
              <Button
                type="text"
                aria-label={displayUser.name}
                title={isCollapsed ? displayUser.name : undefined}
                style={{
                  width: isCollapsed ? 40 : '100%',
                  flex: isCollapsed ? 'none' : '1 1 0',
                  minWidth: 0,
                  height: 'auto',
                  marginTop: 0,
                  padding: isCollapsed ? 4 : '4px 0',
                  justifyContent: isCollapsed ? 'center' : 'flex-start',
                  textAlign: 'left',
                }}
              >
                <Avatar src={user.picture || user.avatarUrl} icon={<UserOutlined />} style={{ flexShrink: 0 }} />
                {!isCollapsed && (
                  <span style={{ display: 'block', minWidth: 0 }}>
                    <Typography.Text strong ellipsis style={{ display: 'block' }}>{displayUser.name}</Typography.Text>
                    <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 11 }}>{displayUserMeta}</Typography.Text>
                  </span>
                )}
              </Button>
            </Dropdown>
          )}
          <Popover
            trigger="click"
            placement={isCollapsed ? 'rightTop' : 'topRight'}
            content={<div style={{ width: 220, maxWidth: 'calc(80vw - 32px)' }}>{renderUtilities(true)}</div>}
          >
            <Button
              type="text"
              icon={<MoreOutlined />}
              aria-label={t('sidebar_more_options')}
              title={t('sidebar_more_options')}
              style={{ width: 40, height: 40, flexShrink: 0, justifyContent: 'center' }}
            />
          </Popover>
        </div>
      </div>
    );
  };

  const renderHeaderNavigation = () => {
    if (isTablet) {
      return (
        <Button
          type="text"
          icon={<PanelLeftOpen size={18} />}
          aria-label={t('sidebar_open')}
          aria-expanded={mobileMenuVisible}
          onClick={() => setMobileMenuVisible((prev) => !prev)}
          style={{
            fontSize: '18px',
            width: 40,
            height: 40,
            flexShrink: 0,
          }}
        />
      );
    }
    if (layout === 'sidebar') return null;
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          flex: 1,
        }}
      >
        {logoSection(false, false)}
        <div
          style={{
            minWidth: 0,
            flex: 1,
          }}
        >
          {mainMenu('horizontal')}
        </div>
      </div>
    );
  };

  const renderHeader = () => (
    <Header
      style={{
        padding: isMobile ? '0 12px' : '0 24px',
        background: isDark ? 'var(--dark-surface)' : token.colorBgContainer,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        position: 'sticky',
        top: 0,
        zIndex: 99,
        width: '100%',
        boxShadow: '0 1px 4px rgba(0,21,41,.08)',
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          gap: isMobile ? 8 : 16,
        }}
      >
        {renderHeaderNavigation()}

        {/* Breadcrumbs moved into Header */}
        <div
          style={{
            minWidth: 0,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            flexShrink: 1,
          }}
        >
          <Breadcrumb
            separator=">"
            items={breadcrumbs}
            style={{
              fontSize: isMobile ? 12 : 13,
            }}
          />
        </div>
      </div>
      <Button
        type="text"
        icon={<PanelRight size={18} />}
        aria-label={t('documentation')}
        title={t('documentation')}
        onClick={() => setDocumentationOpen(true)}
        style={{ flexShrink: 0, marginInlineStart: 8 }}
      />
      {layout === 'top' && !isTablet && renderUtilities()}
    </Header>
  );

  return (
    <WorkspaceContext.Provider value={workspace}>
    <Layout style={{ minHeight: '100vh' }}>
      {layout === 'sidebar' && !isTablet && (
        <Sider
          collapsible
          trigger={null}
          collapsed={collapsed}
          onCollapse={(value) => setCollapsed(value)}
          theme={isDark ? 'dark' : 'light'}
          width={260}
          style={{
            boxShadow: isDark ? 'none' : '2px 0 8px 0 rgba(29,35,41,.05)',
            zIndex: 100,
            position: 'sticky',
            top: 0,
            height: '100vh',
            borderRight: isDark ? `1px solid ${token.colorBorderSecondary}` : 'none',
          }}
        >
          {getSidebarContent(false)}
        </Sider>
      )}

      <FloatButton.BackTop
        showProgress
        visibilityHeight={300}
        tooltip={isTablet ? undefined : { title: t('back_to_top') }}
        aria-label={t('back_to_top')}
        style={{ insetInlineEnd: isMobile ? 16 : 24, insetBlockEnd: 24 }}
      />

      <Drawer
        placement="left"
        afterOpenChange={open => {
          if (open && focusOnOpen.current) drawerSearchRef.current?.focus();
          focusOnOpen.current = false;
        }}
        onClose={() => setMobileMenuVisible(false)}
        open={mobileMenuVisible}
        size="min(88vw, 360px)"
        styles={{
          root: { height: '100dvh' },
          body: { padding: 0, background: token.colorBgContainer },
          section: { background: token.colorBgContainer },
        }}
        closable={false}
      >
        <div style={{ height: '100%', minHeight: 0, background: token.colorBgContainer }}>
          {getSidebarContent(true)}
        </div>
      </Drawer>
      <Drawer
        placement="right"
        open={documentationOpen}
        onClose={() => setDocumentationOpen(false)}
        size={isMobile ? '100%' : '80vw'}
        styles={{ body: { padding: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' } }}
      >
        <div style={{ width: 320, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {t('docs_drawer_heading')}
          </Typography.Text>
          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('docs_drawer_item')}
            title={t('docs_drawer_item')}
            style={{
              display: 'flex',
              width: '100%',
              alignItems: 'center',
              gap: 14,
              padding: 16,
              color: token.colorText,
              background: token.colorFillAlter,
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusLG,
              textDecoration: 'none',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                width: 56,
                height: 56,
                flexShrink: 0,
                alignItems: 'center',
                justifyContent: 'center',
                color: token.colorPrimary,
                background: token.colorPrimaryBg,
                borderRadius: token.borderRadiusLG,
              }}
            >
              <FileTextOutlined style={{ fontSize: 24 }} />
            </span>
            <span style={{ fontSize: 18, fontWeight: 600 }}>{t('docs_drawer_item')}</span>
          </a>
          <Typography.Text type="secondary" style={{ marginTop: 4, fontSize: 12, lineHeight: 1.5 }}>
            {t('docs_drawer_hint')}
          </Typography.Text>
        </div>
      </Drawer>
      <Layout>
        {renderHeader()}
        <TopLoadingBar />
        <Content style={{ margin: isMobile ? '12px 12px 0' : '16px 20px 0', overflow: 'initial' }}>
          <div key={location.pathname} style={{ minHeight: 'calc(100vh - 160px)', minWidth: 0 }}>
            <ErrorBoundary>
              {routeAccess === 'notFound' && <Navigate to={errorPath(404)} replace />}
              {routeAccess === 'forbidden' && (
                <Navigate to={errorPath(403, `${location.pathname}${location.search}${location.hash}`)} replace />
              )}
              {routeAccess === 'allowed' && (
                <React.Suspense fallback={<RouteSkeletonFallback />}>
                  <Outlet />
                </React.Suspense>
              )}
            </ErrorBoundary>
          </div>
        </Content>
        <Footer style={{ textAlign: 'center', color: token.colorTextSecondary, fontSize: 13 }}>
          <Space size={8} wrap style={{ justifyContent: 'center' }}>
            <span>
              {(appMetadata as any)?.footer ||
                "© 2026 Công ty TNHH Sản Xuất Hàng Tiêu Dùng Bình Tiên (Biti's). Bản quyền thuộc về POS CENTER."}
            </span>
            <Tag color="blue" variant="filled" style={{ marginInlineEnd: 0, fontFamily: 'monospace' }}>
              {APP_VERSION.fullDisplay}
            </Tag>
          </Space>
        </Footer>
      </Layout>

      <Drawer
        title={t('theme_settings')}
        placement="right"
        onClose={() => setSettingsVisible(false)}
        open={settingsVisible}
        size={300}
      >
        <div style={{ marginBottom: 24 }}>
          <Text strong style={{ display: 'block', marginBottom: 12 }}>
            <FormatPainterOutlined /> {t('theme_mode')}
          </Text>
          <Radio.Group value={themeMode} onChange={(e) => setThemeMode(e.target.value)} buttonStyle="solid">
            <Radio.Button value="light">{t('theme_light')}</Radio.Button>
            <Radio.Button value="dark">{t('theme_dark')}</Radio.Button>
            <Radio.Button value="system">{t('theme_system')}</Radio.Button>
          </Radio.Group>
        </div>

        <div style={{ marginBottom: 24 }}>
          <Text strong style={{ display: 'block', marginBottom: 12 }}>
            <PrinterOutlined /> {t('printer_config')}
          </Text>
          <Button block icon={<PrinterOutlined />} onClick={() => setPrinterModalOpen(true)}>
            {t('printer_config')}
          </Button>
        </div>

        <div>
          <Text strong style={{ display: 'block', marginBottom: 12 }}>
            <LayoutOutlined /> {t('layout_style')}
          </Text>
          <div style={{ display: 'flex', gap: 12 }}>
            <button
              type="button"
              className="native-action"
              style={{
                cursor: 'pointer',
                border: `2px solid ${layout === 'sidebar' ? token.colorPrimary : 'transparent'}`,
                padding: 4,
                borderRadius: 8,
              }}
              onClick={() => setLayout('sidebar')}
            >
              <div
                style={{
                  width: 60,
                  height: 40,
                  background: '#f0f2f5',
                  display: 'flex',
                  borderRadius: 4,
                  overflow: 'hidden',
                }}
              >
                <div style={{ width: '30%', background: '#001529' }} />
                <div style={{ flex: 1, padding: 4 }}>
                  <div style={{ width: '100%', height: 4, background: '#fff' }} />
                </div>
              </div>
              <Text type="secondary" style={{ fontSize: 12, textAlign: 'center', display: 'block' }}>
                {t('sidebar')}
              </Text>
            </button>
            <button
              type="button"
              className="native-action"
              style={{
                cursor: 'pointer',
                border: `2px solid ${layout === 'top' ? token.colorPrimary : 'transparent'}`,
                padding: 4,
                borderRadius: 8,
              }}
              onClick={() => setLayout('top')}
            >
              <div style={{ width: 60, height: 40, background: '#f0f2f5', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: '20%', background: '#001529' }} />
                <div style={{ flex: 1, padding: 4 }}>
                  <div style={{ width: '100%', height: 4, background: '#fff' }} />
                </div>
              </div>
              <Text type="secondary" style={{ fontSize: 12, textAlign: 'center', display: 'block' }}>
                {t('top_nav')}
              </Text>
            </button>
          </div>
        </div>
      </Drawer>

      <PrinterConfigModal
        open={printerModalOpen}
        config={loadPrinterConfig()}
        statuses={loadPrinterStatuses()}
        onClose={() => setPrinterModalOpen(false)}
        onSave={(config, statuses) => {
          if (!config.devices.some((d) => statuses[d.id] !== 'online')) setPrinterModalOpen(false);
        }}
      />

      <Modal
        title={t('layout_user_info_title')}
        open={userInfoVisible}
        onCancel={() => setUserInfoVisible(false)}
        footer={null}
        width={430}
      >
        <div style={{ paddingTop: 4 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: 14,
              marginBottom: 16,
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: 8,
              background: token.colorFillAlter,
            }}
          >
            <Avatar
              size={44}
              style={{
                background: token.colorPrimary,
                fontWeight: 700,
              }}
            >
              {(displayUser.name.charAt(0) || 'U').toUpperCase()}
            </Avatar>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: token.colorText,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {displayUser.name}
              </div>
              <div
                style={{
                  marginTop: 2,
                  fontSize: 12,
                  fontWeight: 600,
                  color: token.colorPrimary,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {displayUser.preferredUsername || 'OIDC Profile'}
              </div>
            </div>
          </div>

          <div
            style={{
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: 8,
              overflow: 'hidden',
              background: token.colorBgContainer,
            }}
          >
            {userProfileRows.map((item) => (
              <div
                key={item.key}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '150px minmax(0, 1fr)',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  borderBottom:
                    item.key === userProfileRows.at(-1)?.key ? 'none' : `1px solid ${token.colorBorderSecondary}`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minWidth: 0,
                    color: token.colorTextSecondary,
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  <span style={{ color: token.colorPrimary, lineHeight: 1 }}>{item.icon}</span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.label}
                  </span>
                </div>
                <div
                  style={{
                    minWidth: 0,
                    color: token.colorText,
                    fontSize: 13,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          <Button type="primary" block style={{ marginTop: 16 }} onClick={() => setUserInfoVisible(false)}>
            {t('close')}
          </Button>
        </div>
      </Modal>
    </Layout>
    </WorkspaceContext.Provider>
  );
};

export default OverviewLayout;
