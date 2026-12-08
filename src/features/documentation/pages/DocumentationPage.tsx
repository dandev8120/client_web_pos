import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation, useParams } from 'react-router-dom';
import {
  Anchor,
  App,
  Breadcrumb,
  Button,
  Card,
  Collapse,
  ConfigProvider,
  Drawer,
  Empty,
  Input,
  Menu,
  Result,
  Space,
  Typography,
  theme,
} from 'antd';
import viVN from 'antd/locale/vi_VN';
import {
  ArrowLeftOutlined,
  ArrowRightOutlined,
  BookOutlined,
  MenuOutlined,
  PrinterOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import Markdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { documentationGuides, searchDocumentation } from '@/services/documentationService';
import { PAGE_TOUR_ROUTES } from '@/constants/pageTours';
import type { DocumentationHeading } from '@/types/documentation';
import './DocumentationPage.css';

const DOCS_PATH = '/docs';

const MarkdownHeadings = createContext<readonly DocumentationHeading[]>([]);

function MarkdownHeading({ node, children, level }: Readonly<ComponentProps<'h2'> & ExtraProps & { level: 2 | 3 }>) {
  const headings = useContext(MarkdownHeadings);
  const id = headings.find((item) => item.line === node?.position?.start.line)?.id;
  const Heading = level === 2 ? 'h2' : 'h3';
  return <Heading id={id}>{children}</Heading>;
}

function MarkdownHeadingTwo(props: Readonly<ComponentProps<'h2'> & ExtraProps>) {
  return <MarkdownHeading {...props} level={2} />;
}

function MarkdownHeadingThree(props: Readonly<ComponentProps<'h3'> & ExtraProps>) {
  return <MarkdownHeading {...props} level={3} />;
}

function HiddenMarkdownTitle() {
  return null;
}

function MarkdownLink({ href, children }: Readonly<ComponentProps<'a'> & ExtraProps>) {
  return href?.startsWith(`${DOCS_PATH}/`) ? (
    <Link to={href}>{children}</Link>
  ) : (
    <a href={href} rel="noreferrer">
      {children}
    </a>
  );
}

function MarkdownTable({ children }: Readonly<ComponentProps<'table'> & ExtraProps>) {
  return (
    <div className="documentation-table">
      <table>{children}</table>
    </div>
  );
}

const MARKDOWN_COMPONENTS: Components = {
  h1: HiddenMarkdownTitle,
  h2: MarkdownHeadingTwo,
  h3: MarkdownHeadingThree,
  a: MarkdownLink,
  table: MarkdownTable,
};

function DocumentationReader() {
  const { slug } = useParams();
  const location = useLocation();
  const { token } = theme.useToken();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const guide = documentationGuides.find((item) => item.slug === slug);
  const visibleGuides = useMemo(() => searchDocumentation(query), [query]);
  const contents = guide?.headings.map((item) => ({ key: item.id, href: `#${item.id}`, title: item.title })) ?? [];

  useEffect(() => {
    document.title = `${guide?.title || 'Hướng dẫn sử dụng'} | POS CENTER`;
    setMenuOpen(false);
    if (!location.hash) {
      window.scrollTo(0, 0);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const id = location.hash.slice(1);
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [guide?.title, location.pathname, location.hash]);

  const navigation = (
    <>
      <Input
        allowClear
        prefix={<SearchOutlined />}
        placeholder="Tìm trong hướng dẫn"
        aria-label="Tìm trong hướng dẫn"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <nav aria-label="Hướng dẫn sử dụng">
        <Menu
          selectedKeys={[slug || 'overview']}
          onClick={() => setMenuOpen(false)}
          items={[
            { key: 'overview', icon: <BookOutlined />, label: <Link to={DOCS_PATH}>Bắt đầu</Link> },
            ...visibleGuides.map((item) => ({
              key: item.slug,
              label: <Link to={`${DOCS_PATH}/${item.slug}`}>{item.title}</Link>,
            })),
          ]}
        />
      </nav>
      {!visibleGuides.length && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có hướng dẫn phù hợp" />}
      <Typography.Paragraph type="secondary">
        Tìm theo chủ đề hoặc thao tác, ví dụ “VAT”, “đồng bộ”, “tồn kho”.
      </Typography.Paragraph>
    </>
  );

  let content: ReactNode;
  if (slug && !guide) {
    content = (
      <Result
        status="404"
        title="Không tìm thấy hướng dẫn"
        subTitle="Chọn một chủ đề trong mục lục để tiếp tục."
        extra={
          <Link to={DOCS_PATH}>
            <Button type="primary">Về hướng dẫn</Button>
          </Link>
        }
      />
    );
  } else if (guide) {
    content = (
      <>
        <div className="documentation-title">
          <Typography.Title level={1}>{guide.title}</Typography.Title>
          <Space wrap>
            {PAGE_TOUR_ROUTES[guide.slug] && (
              <Button type="primary" href={PAGE_TOUR_ROUTES[guide.slug]}>
                Hướng dẫn trực tiếp
              </Button>
            )}
            <Button icon={<PrinterOutlined />} onClick={() => window.print()}>
              In / PDF
            </Button>
          </Space>
        </div>
        <Collapse
          className="documentation-mobile-toc"
          size="small"
          items={[
            {
              key: 'contents',
              label: 'Trong hướng dẫn này',
              children: <Anchor affix={false} offsetTop={88} items={contents} />,
            },
          ]}
        />
        <Typography className="documentation-markdown">
          <MarkdownHeadings value={guide.headings}>
            <Markdown components={MARKDOWN_COMPONENTS} remarkPlugins={[remarkGfm]} skipHtml>
              {guide.markdown}
            </Markdown>
          </MarkdownHeadings>
        </Typography>
        <footer className="documentation-footer">
          <Link to={DOCS_PATH}>
            Xem các hướng dẫn khác <ArrowRightOutlined />
          </Link>
        </footer>
      </>
    );
  } else {
    content = (
      <>
        <Typography.Title level={1}>Hướng dẫn sử dụng</Typography.Title>
        <Typography.Paragraph type="secondary">
          Chọn Hướng dẫn trực tiếp để được chỉ từng vùng ngay trên màn hình thật. Bạn cần đăng nhập để xem các chức năng
          được cấp quyền.
        </Typography.Paragraph>
        <div className="documentation-guides">
          {visibleGuides.map((item) => (
            <Card key={item.slug} title={item.title}>
              <Typography.Paragraph>{item.summary}</Typography.Paragraph>
              <Space wrap>
                {PAGE_TOUR_ROUTES[item.slug] && (
                  <Button type="primary" href={PAGE_TOUR_ROUTES[item.slug]}>
                    Hướng dẫn trực tiếp
                  </Button>
                )}
                <Link to={`${DOCS_PATH}/${item.slug}`}>
                  Đọc hướng dẫn <ArrowRightOutlined />
                </Link>
              </Space>
            </Card>
          ))}
        </div>
        {!visibleGuides.length && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có hướng dẫn phù hợp" />
        )}
        <Typography.Paragraph className="documentation-footer" type="secondary">
          Các thao tác hiển thị trong Portal tùy quyền và phạm vi dữ liệu của tài khoản.
        </Typography.Paragraph>
      </>
    );
  }

  const style = {
    '--docs-background': token.colorBgLayout,
    '--docs-surface': token.colorBgContainer,
    '--docs-border': token.colorBorderSecondary,
    '--docs-text': token.colorText,
    '--docs-secondary': token.colorTextSecondary,
    '--docs-primary': token.colorPrimary,
    '--docs-code': token.colorFillAlter,
  } as CSSProperties;

  return (
    <div className="documentation" style={style}>
      <header className="documentation-header">
        <Space>
          <Button
            className="documentation-menu-button"
            icon={<MenuOutlined />}
            onClick={() => setMenuOpen(true)}
            aria-label="Mở mục lục"
          />
          <Link className="documentation-brand" to={DOCS_PATH}>
            <BookOutlined /> POS CENTER <span>Hướng dẫn</span>
          </Link>
        </Space>
        <Button href="/" icon={<ArrowLeftOutlined />}>
          Portal
        </Button>
      </header>
      <div className="documentation-layout">
        <aside className="documentation-navigation">{navigation}</aside>
        <main id="documentation-content" className="documentation-content">
          <Breadcrumb
            items={[
              { title: <Link to={DOCS_PATH}>Hướng dẫn</Link> },
              ...(slug ? [{ title: guide?.title || 'Không tìm thấy' }] : []),
            ]}
          />
          {content}
        </main>
        {guide && (
          <aside className="documentation-toc" aria-label="Trong hướng dẫn này">
            <Typography.Text strong>Trong hướng dẫn này</Typography.Text>
            <Anchor offsetTop={88} items={contents} />
          </aside>
        )}
      </div>
      <Drawer
        title="Hướng dẫn sử dụng"
        placement="left"
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        size="min(320px, 90vw)"
      >
        {navigation}
      </Drawer>
    </div>
  );
}

export default function DocumentationPage() {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setDark(media.matches);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return (
    <ConfigProvider
      locale={viVN}
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        components: {
          Result: { colorTextDescription: dark ? '#b8c8dd' : 'rgba(0, 0, 0, 0.75)' },
        },
      }}
    >
      <App>
        <BrowserRouter>
          <Routes>
            <Route path="/docs" element={<DocumentationReader />} />
            <Route path="/docs/:slug" element={<DocumentationReader />} />
            <Route
              path="*"
              element={
                <Result status="404" title="Không tìm thấy hướng dẫn" extra={<a href={DOCS_PATH}>Về hướng dẫn</a>} />
              }
            />
          </Routes>
        </BrowserRouter>
      </App>
    </ConfigProvider>
  );
}
