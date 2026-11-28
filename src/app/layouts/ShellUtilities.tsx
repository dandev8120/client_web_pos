import type React from 'react';
import type { MenuProps } from 'antd';
import { Badge, Button, Dropdown, Popover, Space, Tooltip, Typography } from 'antd';
import {
  BellOutlined,
  DesktopOutlined,
  LogoutOutlined,
  MessageOutlined,
  MoonOutlined,
  SettingOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { LAYOUT_THEME, LAYOUT_SETTING, LAYOUT_MESSAGE, LAYOUT_NOTIFICATION, LAYOUT_USER } from '@/shared/authorization/functionCodes';
import { getFunctionTitleByCode } from '@/modules/access-control/presentation/accessControlSelectors';

interface ShellUtilitiesProps {
  inSidebar?: boolean;
  themeMode: 'light' | 'dark' | 'system';
  currentLang: 'vi' | 'en';
  themeMenuItems: MenuProps['items'];
  langMenuItems: MenuProps['items'];
  userMenuItems: MenuProps['items'];
  hasPermission: (code: string) => boolean;
  messageContent: React.ReactNode;
  notificationContent: React.ReactNode;
  messageCount: number;
  unreadCount: number;
  isTablet: boolean;
  isMobile: boolean;
  setSettingsVisible: (value: boolean) => void;
  setMobileMenuVisible: (value: boolean) => void;
  displayUser: { name: string };
  displayUserMeta: string;
  handleUserMenuClick: MenuProps['onClick'];
  handleLogout: () => void;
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

const flagImages: Record<string, string> = { en: 'https://flagcdn.com/w20/us.png', vi: 'https://flagcdn.com/w20/vn.png' };

export function ShellUtilities({ inSidebar = false, themeMode, currentLang, themeMenuItems, langMenuItems, userMenuItems, hasPermission, messageContent, notificationContent, messageCount, unreadCount, isTablet, isMobile, setSettingsVisible, setMobileMenuVisible, displayUser, displayUserMeta, handleUserMenuClick, handleLogout }: Readonly<ShellUtilitiesProps>) {
  const { t } = useTranslation();

    const rowStyle: React.CSSProperties = inSidebar
      ? { width: '100%', height: 36, justifyContent: 'flex-start', gap: 10 }
      : { height: 32 };
    const label = (code: string, fallback: string) => getFunctionTitleByCode(code, fallback, currentLang);
    return <Space orientation={inSidebar ? 'vertical' : 'horizontal'} size={inSidebar ? 4 : 'middle'}
      className={inSidebar ? 'mobile-sidebar-utilities' : undefined}
      style={{ marginLeft: inSidebar ? 0 : 12, width: inSidebar ? '100%' : undefined }} align={inSidebar ? 'start' : 'center'}>
      {hasPermission(LAYOUT_THEME) &&
        <Dropdown menu={{ items: themeMenuItems }} placement={inSidebar ? 'topLeft' : 'bottomRight'} trigger={['click']}>
          <Button type="text" style={rowStyle} icon={<AppearanceIcon mode={themeMode} />} aria-label={t(appearanceLabelKey(themeMode))}>
            {inSidebar && t(appearanceLabelKey(themeMode))}
          </Button>
        </Dropdown>}
      {hasPermission(LAYOUT_SETTING) &&
        <Button type="text" style={rowStyle} icon={<SettingOutlined />} aria-label={label(LAYOUT_SETTING, 'Cài đặt cá nhân')}
          onClick={() => { setSettingsVisible(true); if (inSidebar) setMobileMenuVisible(false); }}>
          {inSidebar && label(LAYOUT_SETTING, 'Cài đặt cá nhân')}
        </Button>}
      <Dropdown menu={{ items: langMenuItems }} placement={inSidebar ? 'topLeft' : 'bottomRight'} trigger={['click']}>
        <Button type="text" style={rowStyle} icon={<img src={flagImages[currentLang]} alt={currentLang} style={{ width: 18 }} />}>
          {currentLang === 'vi' ? 'Tiếng Việt' : 'English'}
        </Button>
      </Dropdown>
      {hasPermission(LAYOUT_MESSAGE) &&
        <Popover content={messageContent} title={label(LAYOUT_MESSAGE, 'Tin nhắn')} trigger="click" arrow={!isTablet}
          classNames={{ root: isTablet ? 'mobile-inbox-popover' : undefined }} placement={isTablet ? 'rightBottom' : 'bottomRight'}>
          <Badge count={messageCount} size="small">
            <Button type="text" style={rowStyle} icon={<MessageOutlined />} aria-label={label(LAYOUT_MESSAGE, 'Tin nhắn')}>
              {inSidebar && label(LAYOUT_MESSAGE, 'Tin nhắn')}
            </Button>
          </Badge>
        </Popover>}
      {hasPermission(LAYOUT_NOTIFICATION) &&
        <Popover content={notificationContent} title={label(LAYOUT_NOTIFICATION, 'Thông báo')} trigger="click" arrow={!isTablet}
          classNames={{ root: isTablet ? 'mobile-inbox-popover' : undefined }} placement={isTablet ? 'rightBottom' : 'bottomRight'}>
          <Badge count={unreadCount} dot={unreadCount > 0}>
            <Button type="text" style={rowStyle} icon={<BellOutlined />} aria-label={label(LAYOUT_NOTIFICATION, 'Thông báo')}>
              {inSidebar && label(LAYOUT_NOTIFICATION, 'Thông báo')}
            </Button>
          </Badge>
        </Popover>}
        {!inSidebar && hasPermission(LAYOUT_USER) && (
          <Dropdown
            menu={{
              items: userMenuItems,
              onClick: handleUserMenuClick
            }}
            placement="bottomRight"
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
                {!isMobile && (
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
        {!hasPermission(LAYOUT_USER) && (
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
    </Space>;

}
