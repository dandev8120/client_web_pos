import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Button, Tour } from 'antd';
import { QuestionCircleOutlined } from '@ant-design/icons';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PAGE_TOUR_HASH } from '@/constants/pageTours';
import type { PageTourStep } from '@/types/pageTour';
import { message } from '@/components/feedback/toastMessage';

interface PageTourProps {
  scopeRef: RefObject<HTMLElement | null>;
  steps: readonly PageTourStep[];
  prepare?: () => (() => void);
}

function visibleTarget(scope: HTMLElement | null, selector: string): HTMLElement | null {
  if (!scope) return null;
  for (const element of scope.querySelectorAll<HTMLElement>(selector)) {
    if (element.getClientRects().length && !element.closest('[hidden]') && getComputedStyle(element).visibility !== 'hidden') return element;
  }
  return null;
}

export function PageTour({ scopeRef, steps, prepare }: Readonly<PageTourProps>) {
  const { t } = useTranslation();
  const { hash } = useLocation();
  const [requestedOpen, setRequestedOpen] = useState(false);
  const [activeSteps, setActiveSteps] = useState<readonly PageTourStep[]>([]);
  const [current, setCurrent] = useState(0);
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
    setCurrent(0);
    setRequestedOpen(true);
  }, [prepare]);

  // Chạy sau commit: các khối vừa mở đã có DOM, vùng thiếu quyền/đang ẩn bị bỏ qua.
  useLayoutEffect(() => {
    if (!requestedOpen) return;
    const available = steps.filter(step => visibleTarget(scopeRef.current, step.selector));
    if (!available.length) {
      finish();
      message.info(t('tour_no_steps'));
      return;
    }
    setActiveSteps(available);
  }, [requestedOpen, scopeRef, steps, finish, t]);

  useEffect(() => {
    if (hash !== PAGE_TOUR_HASH || startedFromLink.current) return;
    const frame = requestAnimationFrame(() => {
      startedFromLink.current = true;
      start();
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, start]);

  useEffect(() => () => {
    const cleanup = restore.current;
    restore.current = undefined;
    cleanup?.();
  }, []);

  return <>
    <Button type="text" shape="circle" icon={<QuestionCircleOutlined />} onClick={start}
      title={t('tour_start')} aria-label={t('tour_start')} disabled={requestedOpen} />
    <Tour open={requestedOpen && activeSteps.length > 0} current={current} onChange={setCurrent}
      onClose={finish} onFinish={finish} disabledInteraction placement="bottom"
      styles={{ section: { width: 'min(400px, calc(100vw - 24px))', maxWidth: 'calc(100vw - 24px)' } }}
      scrollIntoViewOptions={{ block: 'center', inline: 'nearest', behavior: 'auto' }}
      steps={activeSteps.map((step, index) => ({
        title: t(step.titleKey), description: t(step.descriptionKey),
        target: () => visibleTarget(scopeRef.current, step.selector)!,
        prevButtonProps: { children: t('tour_previous') },
        nextButtonProps: { children: t(index === activeSteps.length - 1 ? 'tour_finish' : 'tour_next') },
      }))} />
  </>;
}
