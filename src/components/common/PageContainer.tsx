import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { Button, Card, Space, Tabs, Typography } from 'antd';
import { AnimatePresence, motion } from 'motion/react';
import React, { useState } from 'react';

const { Title, Text } = Typography;

interface PageContainerProps {
  title?: React.ReactNode;
  subtitle?: string;
  extra?: React.ReactNode;
  children?: React.ReactNode;
  searchForm?: React.ReactNode;
  tabItems?: { key: string; label: string; children: React.ReactNode }[];
  activeTab?: string;
  onTabChange?: (key: string) => void;
  defaultSearchOpen?: boolean;
  statsContent?: React.ReactNode;
  noCard?: boolean;
}

function PageHeader({
  title,
  subtitle,
  extra,
  searchForm,
  isMobile,
  searchOpen,
  onToggleSearch,
}: Readonly<
  Pick<PageContainerProps, 'title' | 'subtitle' | 'extra' | 'searchForm'> & {
    isMobile: boolean;
    searchOpen: boolean;
    onToggleSearch: () => void;
  }
>) {
  if (!(title || subtitle || extra || searchForm)) return null;
  const headerLayout: React.CSSProperties = isMobile
    ? { alignItems: 'stretch', marginBottom: 12, flexDirection: 'column', gap: 12 }
    : { alignItems: 'flex-start', marginBottom: 16, flexDirection: 'row', gap: 0 };
  const searchLabel = searchOpen ? 'Thu' : 'Mở';
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        ...headerLayout,
      }}
    >
      {(title || subtitle) && (
        <div style={{ overflow: 'hidden' }}>
          {title && (
            <Title
              level={isMobile ? 4 : 3}
              style={{ margin: 0, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}
            >
              {title}
            </Title>
          )}
          {subtitle && (
            <Text type="secondary" style={{ fontSize: isMobile ? 12 : 14 }}>
              {subtitle}
            </Text>
          )}
        </div>
      )}
      {(extra || searchForm) && (
        <Space
          wrap={isMobile}
          style={{ width: isMobile ? '100%' : 'auto', justifyContent: isMobile ? 'flex-start' : 'flex-end' }}
        >
          {searchForm && (
            <Button
              icon={searchOpen ? <UpOutlined /> : <DownOutlined />}
              onClick={onToggleSearch}
              type={searchOpen ? 'primary' : 'default'}
              size={isMobile ? 'small' : 'middle'}
            >
              {isMobile ? '' : searchLabel}
            </Button>
          )}
          {extra}
        </Space>
      )}
    </div>
  );
}

function PageContent({
  tabItems,
  activeTab,
  onTabChange,
  noCard,
  children,
  isMobile,
}: Readonly<
  Pick<PageContainerProps, 'tabItems' | 'activeTab' | 'onTabChange' | 'noCard' | 'children'> & { isMobile: boolean }
>) {
  if (tabItems)
    return (
      <Card
        variant="borderless"
        styles={{ body: { padding: isMobile ? '0 12px 12px' : '0 24px 24px' } }}
        style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}
      >
        <Tabs
          activeKey={activeTab}
          onChange={onTabChange}
          items={tabItems}
          animated={{ inkBar: true, tabPane: true }}
        />
      </Card>
    );
  if (noCard) return children;
  return (
    <Card
      variant="borderless"
      styles={{ body: { padding: isMobile ? 12 : 24 } }}
      style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}
    >
      {children}
    </Card>
  );
}

const PageContainer: React.FC<PageContainerProps> = ({
  title,
  subtitle,
  extra,
  children,
  searchForm,
  tabItems,
  activeTab,
  onTabChange,
  defaultSearchOpen = false,
  statsContent,
  noCard = false,
}) => {
  const [searchOpen, setSearchOpen] = useState(defaultSearchOpen);

  const isMobile = window.innerWidth < 768;

  return (
    <div className="page-container">
      <PageHeader
        title={title}
        subtitle={subtitle}
        extra={extra}
        searchForm={searchForm}
        isMobile={isMobile}
        searchOpen={searchOpen}
        onToggleSearch={() => setSearchOpen(!searchOpen)}
      />

      <AnimatePresence initial={false}>
        {searchForm && (
          <motion.div
            initial={defaultSearchOpen ? 'open' : 'collapsed'}
            animate={searchOpen ? 'open' : 'collapsed'}
            variants={{
              open: { height: 'auto', opacity: 1, marginBottom: 24, display: 'block' },
              collapsed: { height: 0, opacity: 0, marginBottom: 0, transitionEnd: { display: 'none' } },
            }}
            transition={{ duration: 0.3, ease: [0.04, 0.62, 0.23, 0.98] }}
            style={{ overflow: 'hidden' }}
          >
            <Card
              variant="borderless"
              styles={{ body: { padding: isMobile ? 12 : 24 } }}
              style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}
            >
              {searchForm}
            </Card>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {statsContent && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            style={{ marginBottom: 24 }}
          >
            {statsContent}
          </motion.div>
        )}
      </AnimatePresence>

      <div>
        <PageContent
          tabItems={tabItems}
          activeTab={activeTab}
          onTabChange={onTabChange}
          noCard={noCard}
          isMobile={isMobile}
        >
          {children}
        </PageContent>
      </div>
    </div>
  );
};

export default PageContainer;
