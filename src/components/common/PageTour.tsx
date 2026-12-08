import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Button, Flex, Tour, theme } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PAGE_TOUR_HASH } from '@/constants/pageTours';
import type { PageTourStep } from '@/types/pageTour';
import { message } from '@/components/feedback/toastMessage';

interface PageTourProps {
  scopeRef: RefObject<HTMLElement | null>;
  steps: readonly PageTourStep[];
  prepare?: () => () => void;
}

function visibleTarget(scope: HTMLElement | null, selector: string): HTMLElement | null {
  if (!scope) return null;
  for (const element of scope.querySelectorAll<HTMLElement>(selector)) {
    if (
      element.getClientRects().length &&
      !element.closest('[hidden]') &&
      getComputedStyle(element).visibility !== 'hidden'
    )
      return element;
  }
  return null;
}


function renderTourStepDots({ steps, current, onSelect, getTitle, label, selectedColor, inactiveColor }: Readonly<{
  steps: readonly PageTourStep[];
  current: number;
  onSelect: (index: number) => void;
  getTitle: (step: PageTourStep) => string;
  label: string;
  selectedColor: string;
  inactiveColor: string;
}>) {
  return (
    <Flex wrap gap={2} align="center" aria-label={label}>
      {steps.map((step, index) => (
        <Button key={step.selector} type="text" size="small" shape="circle"
          aria-label={(index + 1) + '. ' + getTitle(step)}
          aria-current={index === current ? 'step' : undefined}
          title={(index + 1) + ' / ' + steps.length + ' · ' + getTitle(step)}
          style={{ width: 20, minWidth: 20, height: 20, padding: 0 }}
          onClick={() => onSelect(index)}>
          <span style={{ display: 'block', width: 8, height: 8, borderRadius: '50%',
            background: index === current ? selectedColor : inactiveColor }} />
        </Button>
      ))}
    </Flex>
  );
}

export function PageTour({ scopeRef, steps, prepare }: Readonly<PageTourProps>) {
  const { t } = useTranslation();
  const { token } = theme.useToken();
  const { hash } = useLocation();
  const [requestedOpen, setRequestedOpen] = useState(false);
  const [activeSteps, setActiveSteps] = useState<readonly PageTourStep[]>([]);
  const [current, setCurrent] = useState(0);
  const activeStepsRef = useRef<readonly PageTourStep[]>([]);
  const selectedSelector = useRef<string | undefined>(undefined);
  const restore = useRef<(() => void) | undefined>(undefined);
  const startedFromLink = useRef(false);
  const inProgress = useRef(false);

  const finish = useCallback(() => {
    inProgress.current = false;
    setRequestedOpen(false);
    setActiveSteps([]);
    const cleanup = restore.current;
    restore.current = undefined;
    cleanup?.();
  }, []);

  const start = useCallback(() => {
    if (inProgress.current) return;
    inProgress.current = true;
    restore.current = prepare?.();
    selectedSelector.current = undefined;
    setCurrent(0);
    setRequestedOpen(true);
  }, [prepare]);

  // Chạy sau commit: các khối vừa mở đã có DOM, vùng thiếu quyền/đang ẩn bị bỏ qua.
  useLayoutEffect(() => {
    if (!requestedOpen) return;
    const update = () => {
      if (!inProgress.current) return;
      const available = steps.filter((step) => visibleTarget(scopeRef.current, step.selector));
      if (!available.length) {
        finish();
        message.info(t('tour_no_steps'));
        return;
      }
      if (available.map((step) => step.selector).join('|') ===
          activeStepsRef.current.map((step) => step.selector).join('|')) return;
      const index = Math.max(0, available.findIndex((step) => step.selector === selectedSelector.current));
      activeStepsRef.current = available;
      selectedSelector.current = available[index].selector;
      setActiveSteps(available);
      setCurrent(index);
    };
    activeStepsRef.current = [];
    update();
    const observer = new MutationObserver(update);
    if (scopeRef.current) observer.observe(scopeRef.current, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'],
    });
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [requestedOpen, scopeRef, steps, finish, t]);

  useEffect(() => {
    if (hash !== PAGE_TOUR_HASH || startedFromLink.current) return;
    const frame = requestAnimationFrame(() => {
      startedFromLink.current = true;
      start();
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, start]);

  useEffect(
    () => () => {
      const cleanup = restore.current;
      restore.current = undefined;
      cleanup?.();
    },
    [],
  );

  const renderIndicators = renderTourStepDots.bind(null, {
    steps: activeSteps,
    current,
    label: t('tour_choose_step'),
    selectedColor: token.colorPrimary,
    inactiveColor: token.colorTextQuaternary,
    getTitle: (step: PageTourStep) => t(step.titleKey),
    onSelect: (index: number) => {
      selectedSelector.current = activeSteps[index]?.selector;
      setCurrent(index);
    },
  });

  return (
    <>
      <Button
        type="text"
        shape="circle"
        icon={<QuestionCircleOutlined />}
        onClick={start}
        title={t('tour_start')}
        aria-label={t('tour_start')}
        disabled={requestedOpen}
      />
      <Tour
        open={requestedOpen && activeSteps.length > 0}
        current={current}
        onChange={(index) => {
          selectedSelector.current = activeSteps[index]?.selector;
          setCurrent(index);
        }}
        onClose={finish}
        onFinish={finish}
        disabledInteraction
        placement="bottom"
        styles={{
          section: { width: 'min(460px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' },
          footer: { flexWrap: 'wrap', gap: 12 },
          indicators: { flex: '1 1 180px', minWidth: 0 },
        }}
        indicatorsRender={renderIndicators}
        scrollIntoViewOptions={{ block: 'center', inline: 'nearest', behavior: 'auto' }}
        steps={activeSteps.map((step, index) => ({
          title: t(step.titleKey),
          description: t(step.descriptionKey),
          target: () => visibleTarget(scopeRef.current, step.selector)!,
          prevButtonProps: { children: t('tour_previous') },
          nextButtonProps: { children: t(index === activeSteps.length - 1 ? 'tour_finish' : 'tour_next') },
        }))}
      />
    </>
  );
}
