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
MenuFoldOutlined,
MenuUnfoldOutlined,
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
import { AutoComplete,Avatar,Badge,Breadcrumb,Button,Divider,Drawer,Dropdown,FloatButton,Input,Layout,Menu,Modal,Popover,Radio,Space,Tag,Tooltip,Typography,theme } from 'antd';
import React,{ useMemo,useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link,Navigate,Outlet,useLocation,useNavigate } from 'react-router-dom';
import { oidcAuthority } from '../services/oidcConfig';
import { trimTrailingSlashes } from '../utils/text';

import appMetadata from '../../metadata.json';
import DataSectionSkeleton from '../components/DataSectionSkeleton';
import ErrorBoundary from '../components/ErrorBoundary';
import { PrinterConfigModal } from '../components/PrinterConfigModal';
import TopLoadingBar from '../components/TopLoadingBar';
import { DEFAULT_ICON,ICON_NAMES,LAYOUT_MESSAGE,LAYOUT_NOTIFICATION,LAYOUT_SETTING,LAYOUT_THEME,LAYOUT_USER } from '../constants/accessControl';
import { FunctionNodeDto } from '../dtos/AccessControlDto';
import { InboxMessageDto,InboxNotificationDto } from '../dtos/InboxDto';
import { APP_VERSION } from '../generated/version';
import { errorPath } from '../pages/error/ErrorPages';
import { accessControlService } from '../services/accessControlService';
import { inboxService } from '../services/inboxService';
import { loadPrinterConfig,loadPrinterStatuses } from '../services/printerService';
import { getFunctionTitleByCode,getLocalizedFunctionTitle } from '../utils/accessControlPresets';

const { Header, Content, Sider, Footer } = Layout;
const { Title, Text } = Typography;

interface DashboardLayoutProps {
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
      const oidcKey = Object.keys(storage).find(key => key.startsWith('oidc.user:'));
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
  const found = values.find(value => value !== undefined && value !== null && String(value).trim() !== '');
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
  if (route === '/sales/orders') void import('../pages/Orders').catch(() => undefined);
  if (route === '/sales/products') void import('../pages/Products').catch(() => undefined);
}

/* Route chunk đang tải dở (mạng yếu) mới hiện skeleton — chunk nhanh thì thôi, đỡ chớp */
function RouteSkeletonFallback() {
  return <div style={{ padding: '24px 0' }}><DataSectionSkeleton /></div>;
}

function buildMenuItemsFromNavTree(nodes: FunctionNodeDto[], language: string): any[] {
  return nodes.map(node => {
    const label = getLocalizedFunctionTitle(node, language);
    const children = node.children?.length ? buildMenuItemsFromNavTree(node.children, language) : undefined;
    const url = String(node.url || '').trim();
    // Thẻ <a href> thường: browser nhận diện link (hover hiện url góc màn hình,
    // chuột phải có "Open link in new tab"). Left-click giữ navigation SPA (onClick).
    const labelNode = url ? (
      <a href={url} onMouseEnter={() => preloadRoute(url)} onFocus={() => preloadRoute(url)}>{label}</a>
    ) : label;
    return {
      key: url || node.functionCode,
      icon: resolveMenuIcon(node.icon),
      label: labelNode,
      children: children?.length ? children : undefined,
    };
  });
}

function appearanceLabelKey(mode: string): string {
  if (mode === 'light') return 'theme_light';
  if (mode === 'dark') return 'theme_dark';
  return 'theme_system';
}

function AppearanceIcon({ mode }: Readonly<{ mode: string }>) {
  if (mode === 'light') return <SunOutlined />;
  if (mode === 'dark') return <MoonOutlined />;
  return <DesktopOutlined />;
}

const DashboardLayout: React.FC<DashboardLayoutProps> = ({ 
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
  const searchInputRef = React.useRef<any>(null);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (collapsed) {
          setCollapsed(false);
        }
        setTimeout(() => {
          if (searchInputRef.current) {
            searchInputRef.current.focus();
          }
        }, 100);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [collapsed]);

  React.useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = windowWidth < 768;
  const isTablet = windowWidth < 992;
  const navigate = useNavigate();
  const location = useLocation();
  const { token } = theme.useToken();
  const { t, i18n } = useTranslation();

  const [notifications, setNotifications] = useState<InboxNotificationDto[]>([]);
  const [messages, setMessages] = useState<InboxMessageDto[]>([]);

  React.useEffect(() => {
    let cancelled = false;
    inboxService.getNotifications()
      .then(data => { if (!cancelled) setNotifications(data); })
      .catch(() => { if (!cancelled) setNotifications([]); });
    inboxService.getMessages()
      .then(data => { if (!cancelled) setMessages(data); })
      .catch(() => { if (!cancelled) setMessages([]); });
    return () => { cancelled = true; };
  }, []);

  const handleLogout = () => {
    onLogout();
  };

  const openSsoAccountManagement = () => {
    const accountPath = import.meta.env.VITE_OIDC_ACCOUNT_MANAGEMENT_PATH || '/manage';
    window.location.assign(`${oidcAuthority}${accountPath.startsWith('/') ? accountPath : "/".concat(accountPath, "")}`);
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
    const visit = (nodes: FunctionNodeDto[]) => nodes.forEach(node => {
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
      setAclRevision(prev => prev + 1);
    };
    const unsubscribeStorage = accessControlService.subscribeAuthorizationStorage();
    window.addEventListener('access-control-update', syncUser);
    window.addEventListener('authChange', syncUser);

    return () => {
      unsubscribeStorage();
      window.removeEventListener('access-control-update', syncUser);
      window.removeEventListener('authChange', syncUser);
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
      user?.id
    );

    return {
      name: firstText(profile.name, profile.preferred_username, profile.nickname, user?.name, activeUser?.name, profile.email, 'OIDC User'),
      preferredUsername: firstText(profile.preferred_username, user?.preferred_username, activeUser?.preferred_username, user?.username, activeUser?.username),
      email: firstText(profile.email, user?.email, activeUser?.email),
      code,
      role,
    };
  }, [activeUser, user]);
  const displayUserMeta = firstText(displayUser.email, displayUser.code, displayUser.role);
  const userProfileRows = useMemo(() => [
    { key: 'name', label: t('layout_user_profile_name'), value: displayUser.name, icon: <UserOutlined /> },
    { key: 'preferred_username', label: t('layout_user_profile_employee_code'), value: displayUser.preferredUsername || t('layout_user_profile_empty'), icon: <IdcardOutlined /> },
    { key: 'email', label: t('layout_user_profile_email'), value: displayUser.email || t('layout_user_profile_empty'), icon: <MailOutlined /> },
  ], [displayUser, i18n.language]);

  const filteredMenuItems = useMemo(() => {
    const navTree = accessControlService.getVisibleNavTree(userRoles).filter(node => node.url !== '/library');
    const items = buildMenuItemsFromNavTree(navTree, i18n.language || 'vi');
    if (import.meta.env.DEV) items.push({
      key: '/library', label: t('library', 'Kho mẫu'), icon: <BookOutlined />,
      children: [
        { key: '/library/forms', label: <Link to="/library/forms">{t('forms')}</Link>, icon: <LayoutOutlined /> },
        { key: '/library/icons', label: <Link to="/library/icons">{t('icons')}</Link>, icon: <AppstoreOutlined /> },
      ],
    });
    return items;
  }, [userRoles, i18n.language, aclRevision]);

  /**
   * Tri-state route guard resolved from the live functionTree jsonb:
   *   notFound   -> the target function is disabled (Vô Hiệu Hóa) or lives under
   *                 a disabled parent: the UI is not allowed to exist -> 404.
   *   forbidden  -> the function is enabled but this role has no grant
   *                 (Không Cấp Quyền) -> 403.
   *   allowed    -> granted (or the URL is not ACL-managed).
   */
  const routeAccess = useMemo(() => {
    if (location.pathname === '/library' || location.pathname.startsWith('/library/')
      || location.pathname === '/system/forms' || location.pathname === '/system/icons') {
      return import.meta.env.DEV ? 'allowed' : 'notFound';
    }
    return accessControlService.resolveRouteAccess(location.pathname, userRoles);
  }, [location.pathname, userRoles, aclRevision]);

  // Flatten menu for search
  const searchableModules = useMemo(() => {
    const modules: { key: string; value: string; label: string; path: string }[] = [];
    const walk = (items: FunctionNodeDto[]) => {
      items.forEach(item => {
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
    walk(accessControlService.getVisibleNavTree(userRoles).filter(node => node.url !== '/library'));
    if (import.meta.env.DEV) modules.push(
      { key: '/library/forms', value: '/library/forms', label: t('forms'), path: '/library/forms' },
      { key: '/library/icons', value: '/library/icons', label: t('icons'), path: '/library/icons' },
    );
    return modules;
  }, [userRoles, aclRevision, i18n.language]);

  const breadcrumbs = useMemo(() => {
    const pathSnippets = location.pathname.split('/').filter(Boolean);

    const pathMap: Record<string, string> = {
      'home': t('home'),
      'dashboard': t('dashboard'),
      'orders': t('orders'),
      'products': t('products'),
      'customers': t('customers'),
      'invoices': t('invoices'),
      'forms': t('forms'),
      'icons': t('icons'),
      'sales': t('sales'),
      'system': 'System',
      'inventory': t('inventory'),
      'ui_elements': t('ui_elements'),
      'components': 'Components'
    };

    const homeItem = { title: <Link to="/">{t('home')}</Link> };

    if (location.pathname === '/' || location.pathname === '') {
      return [homeItem];
    }

    const breadcrumbItems = pathSnippets.map((_, index) => {
      const url = `/${pathSnippets.slice(0, index + 1).join('/')}`;
      const snippet = pathSnippets[index];
      const label = pathMap[snippet] || snippet.charAt(0).toUpperCase() + snippet.slice(1);

      const isLast = index === pathSnippets.length - 1;
      return {
        title: isLast ? label : <Link to={url}>{label}</Link>,
      };
    });

    return [homeItem, ...breadcrumbItems];
  }, [location.pathname, t]);



  const markAllAsRead = () => {
    setNotifications(notifications.map(n => ({ ...n, read: true })));
  };

  const markAsRead = (id: number) => {
    setNotifications(notifications.map(n => n.id === id ? { ...n, read: true } : n));
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  const currentLang = (i18n.language || 'vi').startsWith('en') ? 'en' : 'vi';

  const flagImages: Record<string, string> = {
    en: 'https://flagcdn.com/w20/us.png',
    vi: 'https://flagcdn.com/w20/vn.png',
  };

  const themeMenuItems = [
    { key: 'light', label: t('theme_light'), icon: <SunOutlined />, onClick: () => setThemeMode('light') },
    { key: 'dark', label: t('theme_dark'), icon: <MoonOutlined />, onClick: () => setThemeMode('dark') },
    { key: 'system', label: t('theme_system'), icon: <DesktopOutlined />, onClick: () => setThemeMode('system') },
  ];

  const langMenuItems = [
    { key: 'vi', label: <Space><img src="https://flagcdn.com/w20/vn.png" alt="VN" style={{ width: 18 }} /> Tiếng Việt</Space>, onClick: () => changeLanguage('vi') },
    { key: 'en', label: <Space><img src="https://flagcdn.com/w20/us.png" alt="US" style={{ width: 18 }} /> English</Space>, onClick: () => changeLanguage('en') },
  ];

  const notificationBackground = (category: string) => {
    if (category === 'order') {
      return token.colorInfoBg;
    }
    if (category === 'payment') {
      return token.colorSuccessBg;
    }
    return token.colorWarningBg;
  };

  const renderNotificationIcon = (category: string) => {
    if (category === 'order') {
      return (
        <ShoppingCartOutlined
          style={{
            color: token.colorInfo
          }}
        />
      );
    }
    if (category === 'payment') {
      return (
        <CheckOutlined
          style={{
            color: token.colorSuccess
          }}
        />
      );
    }
    return (
      <BellOutlined
        style={{
          color: token.colorWarning
        }}
      />
    );
  };

  const notificationContent = (
    <div style={{ width: 320 }}>
      <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
        {unreadCount > 0 && <Button type="link" size="small" onClick={markAllAsRead} style={{ padding: 0 }}>{t('mark_all_read')}</Button>}
      </div>
      <div style={{ maxHeight: 'min(400px, 60dvh)', overflowY: 'auto' }}>
        {notifications.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: token.colorTextSecondary }}>{t('no_notifications')}</div>
        ) : (
          notifications.map((item) => (
            <button type="button"    
              key={item.id} 
              onClick={() => markAsRead(item.id)}
              style={{ 
                padding: '12px 16px', 
                cursor: 'pointer', 
                borderBottom: `1px solid ${token.colorBorderSecondary}`,
                transition: 'all 0.2s',
                background: item.read ? 'transparent' : `${token.colorPrimaryBg}`
              }}
              className="native-action notification-item"
            >
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ 
                  width: 32, 
                  height: 32, 
                  borderRadius: '50%', 
                  background: notificationBackground(item.category),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {renderNotificationIcon(item.category)}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div style={{ fontSize: 13, fontWeight: item.read ? 500 : 700, lineHeight: '1.4' }}>{item.title}</div>
                    {!item.read && <Badge dot color={token.colorPrimary} />}
                  </div>
                  <div style={{ fontSize: 12, color: token.colorTextSecondary, marginTop: 2 }}>{item.desc}</div>
                  <div style={{ fontSize: 11, color: token.colorTextDescription, marginTop: 8 }}>{item.time}</div>
                </div>
              </div>
            </button>
          ))
        )}
      </div>
      <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}` }}>
        <Button type="link" block style={{ height: 44 }}>{t('view_all_notifications')}</Button>
      </div>
    </div>
  );

  const messageContent = (
    <div style={{ width: 'min(300px, calc(100vw - 64px))' }}>
      <div style={{ padding: '12px 16px', fontWeight: 'bold', borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
      </div>
      <div style={{ maxHeight: 'min(400px, 60dvh)', overflowY: 'auto' }}>
        {messages.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: token.colorTextSecondary }}>{t('no_notifications')}</div>
        ) : (
        messages.map((item, index) => (
          <div onFocus={(e) => (e.currentTarget.style.background = '#f5f5f5')} 
            key={item.id} 
            style={{ 
              padding: '12px 16px', 
              cursor: 'pointer', 
              display: 'flex',
              gap: 12,
              borderBottom: index === 0 ? `1px solid ${token.colorBorderSecondary}` : 'none',
              transition: 'background 0.3s'
            }}
            onMouseOver={(e) => (e.currentTarget.style.background = '#f5f5f5')}
            onMouseOut={(e) => (e.currentTarget.style.background = 'transparent')}
            onBlur={(e) => (e.currentTarget.style.background = 'transparent')}
          >
            <Avatar icon={<UserOutlined />} />
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 500 }}>{item.user}</span>
                <span style={{ fontSize: 11, color: '#999' }}>{item.time}</span>
              </div>
              <div style={{ fontSize: 12, color: token.colorTextSecondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {item.msg}
              </div>
            </div>
          </div>
        )))}
      </div>
      <Divider style={{ margin: 0 }} />
      <Button type="link" block>{t('check_all_messages')}</Button>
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
      <button type="button" className="native-action"   
        onClick={() => void navigate('/')}
        style={{
        height: 64,
        width: isSidebar ? 'calc(100% - 24px)' : 'auto',
        minWidth: 0,
        margin: isSidebar ? '16px 12px' : '0 24px 0 0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: (isCollapsed && isSidebar) ? 'center' : 'flex-start',
        background: isSidebar ? sidebarBackground : 'transparent',
        borderRadius: 12,
        padding: (isCollapsed && isSidebar) ? 0 : '0 16px',
        flexShrink: isSidebar ? 1 : 0,
        cursor: 'pointer'
      }}>
        <div style={{ 
          width: 34, 
          height: 34, 
          background: logoUrl ? 'transparent' : token.colorPrimary, 
          borderRadius: 8, 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          marginRight: (isCollapsed && isSidebar) ? 0 : 12,
          overflow: 'hidden',
          flexShrink: 0
        }}>
          {logoUrl ? (
            <img 
              src={logoUrl} 
              alt={projectName} 
              referrerPolicy="no-referrer"
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
            />
          ) : (
            <AppstoreOutlined style={{ color: '#fff', fontSize: 18 }} />
          )}
        </div>
        {(!(isCollapsed && isSidebar)) && (
          <Title level={4} style={{ margin: 0, color: token.colorText, fontSize: 18, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {projectName}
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
      items.forEach(item => {
        if (!item) return;
        const key = String(item.key ?? '');
        if (key.startsWith('/') && (location.pathname === key || location.pathname.startsWith(`${key}/`))) paths.push(key);
        if ('children' in item && item.children) walk(item.children);
      });
    };
    walk(filteredMenuItems);
    return paths.sort((left, right) => right.length - left.length)[0] ?? location.pathname;
  }, [filteredMenuItems, location.pathname]);

  const mainMenu = (mode: 'horizontal' | 'inline') => (
    <Menu 
      className={mode === 'inline' ? 'pos-sidebar-menu' : undefined}
      theme={isDark ? 'dark' : 'light'}
      selectedKeys={[selectedMenuPath]}
      mode={mode} 

      items={filteredMenuItems} 
      onClick={({ key, domEvent }) => {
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
        minWidth: 0
      }}
    />
  );

  const renderUtilities = (inSidebar = false) => (
      <Space
        size="middle"
        wrap={inSidebar}
        style={{
          marginLeft: inSidebar ? 0 : 12,
          width: inSidebar ? '100%' : undefined,
          display: 'flex',
          alignItems: 'center'
        }}
        align="center"
      >
        {(!isMobile || inSidebar) && accessControlService.hasGrantedFunctionCode(LAYOUT_THEME, userRoles) && (
          <Dropdown
            menu={{
              items: themeMenuItems
            }}
            placement={inSidebar ? 'topLeft' : 'bottomRight'}
            trigger={['click']}
          >
            <Tooltip trigger={['hover', 'focus']} title={getFunctionTitleByCode(LAYOUT_THEME, t(appearanceLabelKey(themeMode)), currentLang)}>
              <Button
                type="text"
                icon={<AppearanceIcon mode={themeMode} />}
                style={{
                  color: isDark ? '#faad14' : 'inherit',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 32,
                  width: 32
                }}
              />
            </Tooltip>
          </Dropdown>
        )}

        {(!isMobile || inSidebar) && accessControlService.hasGrantedFunctionCode(LAYOUT_SETTING, userRoles) && (
          <Tooltip trigger={['hover', 'focus']} title={getFunctionTitleByCode(LAYOUT_SETTING, 'Cài đặt cá nhân', currentLang)}>
            <Button
              type="text"
              icon={<SettingOutlined />}
              onClick={() => { setSettingsVisible(true); if (inSidebar) setMobileMenuVisible(false); }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: 32,
                width: 32
              }}
            />
          </Tooltip>
        )}

        <Dropdown
          menu={{
            items: langMenuItems
          }}
          placement={inSidebar ? 'topLeft' : 'bottomRight'}
          trigger={['click']}
        >
          <Button
            type="text"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: isMobile ? '0 4px' : '4px 12px',
              height: 32
            }}
          >
            <img
              src={flagImages[currentLang]}
              alt={currentLang}
              style={{
                width: 18,
                height: 'auto',
                borderRadius: 2
              }}
            />
            {(!isMobile || inSidebar) && (
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  lineHeight: 1
                }}
              >
                {currentLang === 'vi' ? 'Tiếng Việt' : 'English'}
              </span>
            )}
          </Button>
        </Dropdown>

        {(!isMobile || inSidebar) && accessControlService.hasGrantedFunctionCode(LAYOUT_MESSAGE, userRoles) && (
          <Popover
            classNames={{ root: isTablet ? 'mobile-inbox-popover' : undefined }}
            arrow={!isTablet}
            content={messageContent}
            title={getFunctionTitleByCode(LAYOUT_MESSAGE, 'Tin nhắn', currentLang)}
            trigger="click"
            placement={isTablet ? 'rightBottom' : 'bottomRight'}
          >
            <Badge count={messages.length} size="small" offset={[-2, 4]}>
              <Button
                type="text"
                icon={
                  <MessageOutlined
                    style={{
                      fontSize: 18
                    }}
                  />
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 32,
                  width: 32
                }}
              />
            </Badge>
          </Popover>
        )}

        {accessControlService.hasGrantedFunctionCode(LAYOUT_NOTIFICATION, userRoles) && (
          <Popover
            classNames={{ root: isTablet ? 'mobile-inbox-popover' : undefined }}
            arrow={!isTablet}
            content={notificationContent}
            title={getFunctionTitleByCode(LAYOUT_NOTIFICATION, 'Thông báo', currentLang)}
            trigger="click"
            placement={isTablet ? 'rightBottom' : 'bottomRight'}
          >
            <Badge count={unreadCount} dot={unreadCount > 0} color="red" offset={[-2, 4]}>
              <Button
                type="text"
                icon={
                  <BellOutlined
                    style={{
                      fontSize: 18
                    }}
                  />
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: 32,
                  width: 32
                }}
              />
            </Badge>
          </Popover>
        )}

        {!inSidebar && accessControlService.hasGrantedFunctionCode(LAYOUT_USER, userRoles) && (
          <Dropdown
            menu={{
              items: userMenuItems,
              onClick: handleUserMenuClick
            }}
            placement={inSidebar ? 'topLeft' : 'bottomRight'}
            trigger={['click']}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                cursor: 'pointer',
                height: 'auto',
                maxWidth: '100%',
                padding: '4px'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  lineHeight: 1.2
                }}
              >
                <Typography.Text
                  strong
                  style={{
                    fontSize: 13,
                    overflowWrap: 'anywhere',
                    lineHeight: '16px',
                    display: 'block'
                  }}
                >
                  {displayUser.name}
                </Typography.Text>
                {(!isMobile || inSidebar) && (
                  <Typography.Text
                    type="secondary"
                    style={{
                      fontSize: 11,
                      overflowWrap: 'anywhere',
                      fontFamily: 'monospace',
                      lineHeight: '14px',
                      display: 'block'
                    }}
                  >
                    {displayUserMeta}
                  </Typography.Text>
                )}
              </div>
            </div>
          </Dropdown>
        )}
        {/* Fallback: role không có LAYOUT_USER vẫn phải đăng xuất được (Dropdown user chứa logout). */}
        {!accessControlService.hasGrantedFunctionCode(LAYOUT_USER, userRoles) && (
          <Tooltip trigger={['hover', 'focus']} title={t('logout')}>
            <Button
              type="text"
              icon={<LogoutOutlined />}
              onClick={handleLogout}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                height: 32,
                width: 32
              }}
            />
          </Tooltip>
        )}
      </Space>
  );

  const getSidebarContent = (isDrawer: boolean = false) => {
    const isCollapsed = isDrawer ? false : collapsed;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, color: token.colorText }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingRight: isDrawer ? 8 : 0 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{logoSection(isCollapsed, true)}</div>
          {isDrawer && (
            <Button
              type="text"
              icon={<CloseOutlined />}
              onClick={() => setMobileMenuVisible(false)}
              aria-label={t('close')}
              style={{ fontSize: 16, flexShrink: 0 }}
            />
          )}
        </div>
        <div style={{ padding: isCollapsed ? '4px 8px' : '4px 12px', marginBottom: 8 }}>
          <AutoComplete
            ref={searchInputRef}
            options={searchableModules}
            value={searchValue}
            onChange={setSearchValue}
            style={{ width: '100%' }}
            onSelect={(value, option) => {
              void navigate(option.path);
              setSearchValue('');
              if (isDrawer) setMobileMenuVisible(false);
            }}
            filterOption={(inputValue, option) =>
              Boolean(option?.label.toLocaleLowerCase().includes(inputValue.toLocaleLowerCase()))
            }
          >
            <Input
              placeholder={isCollapsed ? "..." : t('quick_search_placeholder')}
              prefix={<SearchOutlined style={{ color: '#8c8c8c' }} />}
              suffix={!isCollapsed && <Tag className="text-[10px] bg-slate-100 text-slate-500 font-mono border-slate-200 m-0">Ctrl K</Tag>}
              variant="borderless"
              style={{
                borderRadius: 8,
                background: token.colorFillQuaternary,
                fontSize: 12
              }}
            />
          </AutoComplete>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 16 }} className="custom-scrollbar">
          {mainMenu('inline')}
        </div>

        {isDrawer && (
          <div style={{ borderTop: `1px solid ${token.colorBorderSecondary}`, padding: '16px 14px',
            paddingBottom: 'max(16px, env(safe-area-inset-bottom))', flexShrink: 0, background: token.colorBgContainer }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Dropdown menu={{ items: userMenuItems, onClick: handleUserMenuClick }} trigger={['click']} placement="topLeft"
                disabled={!accessControlService.hasGrantedFunctionCode(LAYOUT_USER, userRoles)}>
                <Button type="text" style={{ flex: 1, minWidth: 0, height: 'auto', padding: '4px 0', textAlign: 'left' }}>
                  <span style={{ display: 'block', minWidth: 0, width: '100%' }}>
                    <Typography.Text strong ellipsis style={{ display: 'block' }}>{displayUser.name}</Typography.Text>
                    <Typography.Text type="secondary" ellipsis style={{ display: 'block', fontSize: 11 }}>{displayUserMeta}</Typography.Text>
                  </span>
                </Button>
              </Dropdown>
              <Popover trigger="click" placement="topRight" arrow={false}
                classNames={{ root: 'mobile-utility-popover' }}
                content={<div style={{ maxWidth: 'calc(100vw - 48px)', width: 260 }}>{renderUtilities(true)}</div>}>
                <Button type="text" icon={<SettingOutlined />} aria-label={t('layout_mobile_menu_settings')} />
              </Popover>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMenuToggleIcon = () => {
    if (isTablet) {
      if (mobileMenuVisible) {
        return <MenuFoldOutlined />;
      }
      return <MenuUnfoldOutlined />;
    }
    if (collapsed) {
      return <MenuUnfoldOutlined />;
    }
    return <MenuFoldOutlined />;
  };

  const renderHeaderNavigation = () => {
    if (layout === 'sidebar') {
      return (
        <Button
          type="text"
          icon={renderMenuToggleIcon()}
          onClick={() => (isTablet ? setMobileMenuVisible((prev) => !prev) : setCollapsed((prev) => !prev))}
          style={{
            fontSize: '18px',
            width: 40,
            height: 40,
            flexShrink: 0
          }}
        />
      );
    }
    if (isTablet) {
      return (
        <Button
          type="text"
          icon={mobileMenuVisible ? <MenuFoldOutlined /> : <MenuUnfoldOutlined />}
          onClick={() => setMobileMenuVisible((prev) => !prev)}
          style={{
            fontSize: '18px',
            width: 40,
            height: 40,
            flexShrink: 0
          }}
        />
      );
    }
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          flex: 1
        }}
      >
        {logoSection(false, false)}
        <div
          style={{
            minWidth: 0,
            flex: 1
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
        background: token.colorBgContainer,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        position: 'sticky',
        top: 0,
        zIndex: 99,
        width: '100%',
        boxShadow: '0 1px 4px rgba(0,21,41,.08)'
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          minWidth: 0,
          gap: isMobile ? 8 : 16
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
            flexShrink: 1
          }}
        >
          <Breadcrumb
            separator=">"
            items={breadcrumbs}
            style={{
              fontSize: isMobile ? 12 : 13
            }}
          />
        </div>
      </div>
      {!isTablet && renderUtilities()}
    </Header>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {layout === 'sidebar' && !isTablet && (
        <Sider 
          collapsible 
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
            borderRight: isDark ? `1px solid ${token.colorBorderSecondary}` : 'none'
          }}
        >
          {getSidebarContent(false)}
        </Sider>
      )}

      <FloatButton.BackTop
        visibilityHeight={300}
        tooltip={isTablet ? undefined : { title: t('back_to_top') }}
        aria-label={t('back_to_top')}
        style={{ insetInlineEnd: isMobile ? 16 : 24, insetBlockEnd: 24 }}
      />

      <Drawer
        placement="left"
        onClose={() => setMobileMenuVisible(false)}
        open={mobileMenuVisible}
        size="min(88vw, 360px)"
        styles={{ root: { height: '100dvh' }, body: { padding: 0, background: token.colorBgContainer }, section: { background: token.colorBgContainer } }}
        closable={false}
      >
        <div 
          style={{ height: '100%', minHeight: 0, background: token.colorBgContainer }}
        >
          {getSidebarContent(true)}
        </div>
      </Drawer>
      <Layout>
        {renderHeader()}
        <TopLoadingBar />
        <Content style={{ margin: isMobile ? '12px 12px 0' : '16px 20px 0', overflow: 'initial' }}>
          <div key={location.pathname} style={{ minHeight: 'calc(100vh - 160px)' }}>
            <ErrorBoundary>
              {routeAccess === 'notFound' && <Navigate to={errorPath(404)} replace />}
              {routeAccess === 'forbidden' && <Navigate to={errorPath(403, `${location.pathname}${location.search}${location.hash}`)} replace />}
              {routeAccess === 'allowed' && (<React.Suspense fallback={<RouteSkeletonFallback />}><Outlet /></React.Suspense>)}
            </ErrorBoundary>
          </div>
        </Content>
        <Footer style={{ textAlign: 'center', color: token.colorTextSecondary, fontSize: 13 }}>
          <Space size={8} wrap style={{ justifyContent: 'center' }}>
            <span>
              {(appMetadata as any)?.footer || "© 2026 Công ty TNHH Sản Xuất Hàng Tiêu Dùng Bình Tiên (Biti's). Bản quyền thuộc về POS CENTER."}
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
          <Text strong style={{ display: 'block', marginBottom: 12 }}><FormatPainterOutlined /> {t('theme_mode')}</Text>
          <Radio.Group value={themeMode} onChange={(e) => setThemeMode(e.target.value)} buttonStyle="solid">
            <Radio.Button value="light">{t('theme_light')}</Radio.Button>
            <Radio.Button value="dark">{t('theme_dark')}</Radio.Button>
            <Radio.Button value="system">{t('theme_system')}</Radio.Button>
          </Radio.Group>
        </div>

        <div style={{ marginBottom: 24 }}>
          <Text strong style={{ display: 'block', marginBottom: 12 }}><PrinterOutlined /> {t('printer_config')}</Text>
          <Button
            block
            icon={<PrinterOutlined />}
            onClick={() => setPrinterModalOpen(true)}
          >
            {t('printer_config')}
          </Button>
        </div>

        <div>
          <Text strong style={{ display: 'block', marginBottom: 12 }}><LayoutOutlined /> {t('layout_style')}</Text>
          <div style={{ display: 'flex', gap: 12 }}>
            <button type="button" className="native-action"    
              style={{ 
                cursor: 'pointer', 
                border: `2px solid ${layout === 'sidebar' ? token.colorPrimary : 'transparent'}`,
                padding: 4,
                borderRadius: 8
              }}
              onClick={() => setLayout('sidebar')}
            >
              <div style={{ width: 60, height: 40, background: '#f0f2f5', display: 'flex', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ width: '30%', background: '#001529' }} />
                <div style={{ flex: 1, padding: 4 }}>
                  <div style={{ width: '100%', height: 4, background: '#fff' }} />
                </div>
              </div>
              <Text type="secondary" style={{ fontSize: 12, textAlign: 'center', display: 'block' }}>{t('sidebar')}</Text>
            </button>
            <button type="button" className="native-action"    
              style={{ 
                cursor: 'pointer', 
                border: `2px solid ${layout === 'top' ? token.colorPrimary : 'transparent'}`,
                padding: 4,
                borderRadius: 8
              }}
              onClick={() => setLayout('top')}
            >
              <div style={{ width: 60, height: 40, background: '#f0f2f5', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{ height: '20%', background: '#001529' }} />
                <div style={{ flex: 1, padding: 4 }}>
                  <div style={{ width: '100%', height: 4, background: '#fff' }} />
                </div>
              </div>
              <Text type="secondary" style={{ fontSize: 12, textAlign: 'center', display: 'block' }}>{t('top_nav')}</Text>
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
          if (!config.devices.some(d => statuses[d.id] !== 'online')) setPrinterModalOpen(false);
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
              <div style={{ fontSize: 15, fontWeight: 700, color: token.colorText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {displayUser.name}
              </div>
              <div style={{ marginTop: 2, fontSize: 12, fontWeight: 600, color: token.colorPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
            {userProfileRows.map(item => (
              <div
                key={item.key}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '150px minmax(0, 1fr)',
                  alignItems: 'center',
                  gap: 12,
                  padding: '12px 14px',
                  borderBottom: item.key === userProfileRows.at(-1)?.key ? 'none' : `1px solid ${token.colorBorderSecondary}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, color: token.colorTextSecondary, fontSize: 13, fontWeight: 600 }}>
                  <span style={{ color: token.colorPrimary, lineHeight: 1 }}>
                  {item.icon}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                </div>
                <div style={{ minWidth: 0, color: token.colorText, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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
  );
};

export default DashboardLayout;
