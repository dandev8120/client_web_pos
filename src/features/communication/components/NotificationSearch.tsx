import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Col, DatePicker, Flex, Form, Input, Row, Select } from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import type { InboxReading, InboxValidity } from '@/types/inboxContracts';

export const NOTIFICATION_PAGE_SIZES = [10, 20, 50, 100];
const DEFAULT_SIZE = 10;
const VALIDITY: InboxValidity[] = ['All', 'Upcoming', 'Active', 'Expired', 'ActiveOrUpcoming'];
const READING: InboxReading[] = ['All', 'Unread', 'Read', 'Starred'];
const DATE_FORMAT = 'YYYY-MM-DD';
const SEARCH_PARAM_KEYS = ['page', 'pageSize', 'q', 'recipient', 'validity', 'reading', 'from', 'to', 'forceRefresh'] as const;

type SearchFields = {
  keyword?: string;
  recipient?: string;
  validity: InboxValidity;
  reading: InboxReading;
  dates?: [Dayjs, Dayjs];
};

const parseDate = (value: string | null) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = dayjs(value);
  return date.format(DATE_FORMAT) === value ? date : undefined;
};

export function useNotificationQuery(canManage: boolean, canRead: boolean) {
  const [params, setParams] = useSearchParams();
  const paramsKey = params.toString();
  const defaultValidity = canManage ? 'All' : 'Active';
  const size = Number(params.get('pageSize') ?? params.get('size'));
  const pageNumber = Number(params.get('page') ?? 1);
  const forceRefresh = params.get('forceRefresh') === 'true';

  const hasQueryParameters = useMemo(
    () => SEARCH_PARAM_KEYS.some((key) => params.has(key) && params.get(key) !== ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- paramsKey tracks URLSearchParams value changes
    [paramsKey],
  );

  const query = useMemo(() => {
    const currentParams = new URLSearchParams(paramsKey);
    const start = parseDate(currentParams.get('from'));
    const end = parseDate(currentParams.get('to'));
    const fields: SearchFields = {
      keyword: currentParams.get('q') ?? '',
      recipient: canManage ? currentParams.get('recipient') ?? '' : '',
      validity: VALIDITY.find((value) => value === currentParams.get('validity')) ?? defaultValidity,
      reading: canRead ? (READING.find((value) => value === currentParams.get('reading')) ?? 'All') : 'All',
      dates: start && end && !end.isBefore(start) ? [start, end] : undefined,
    };
    return {
      fields,
      api: {
        keyword: fields.keyword?.trim() || undefined,
        recipient: fields.recipient?.trim() || undefined,
        validity: fields.validity,
        reading: fields.reading,
        page: Number.isSafeInteger(pageNumber) && pageNumber > 0 && pageNumber <= 100000 ? pageNumber : 1,
        pageSize: NOTIFICATION_PAGE_SIZES.includes(size) ? size : DEFAULT_SIZE,
        from: fields.dates?.[0].startOf('day').toISOString(),
        to: fields.dates?.[1].add(1, 'day').startOf('day').toISOString(),
      },
    };
  }, [canManage, canRead, defaultValidity, pageNumber, paramsKey, size]);

  const ensureDefaultParams = useCallback(() => {
    if (!hasQueryParameters) {
      setParams({ page: '1', pageSize: String(DEFAULT_SIZE) }, { replace: true });
    }
  }, [hasQueryParameters, setParams]);

  const search = useCallback((fields: SearchFields) => {
    const next = new URLSearchParams();
    next.set('page', '1');
    next.set('pageSize', String(query.api.pageSize));
    if (fields.keyword?.trim()) next.set('q', fields.keyword.trim());
    if (canManage && fields.recipient?.trim()) next.set('recipient', fields.recipient.trim());
    if (fields.validity && fields.validity !== defaultValidity) next.set('validity', fields.validity);
    if (canRead && fields.reading && fields.reading !== 'All') next.set('reading', fields.reading);
    if (fields.dates) {
      next.set('from', fields.dates[0].format(DATE_FORMAT));
      next.set('to', fields.dates[1].format(DATE_FORMAT));
    }
    setParams(next);
  }, [canManage, canRead, defaultValidity, query.api.pageSize, setParams]);

  const pageChange = useCallback((page: number, pageSize: number) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('size');
      next.delete('forceRefresh');
      next.set('page', String(pageSize !== query.api.pageSize ? 1 : page));
      next.set('pageSize', String(pageSize));
      return next;
    });
  }, [query.api.pageSize, setParams]);

  const refresh = useCallback(() => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (!next.get('page')) next.set('page', '1');
      if (!next.get('pageSize')) next.set('pageSize', String(query.api.pageSize));
      next.set('forceRefresh', 'true');
      return next;
    });
  }, [query.api.pageSize, setParams]);

  const reset = useCallback(() => {
    setParams({ page: '1', pageSize: String(DEFAULT_SIZE) });
  }, [setParams]);

  return { ...query, hasQueryParameters, forceRefresh, ensureDefaultParams, search, pageChange, refresh, reset };
}

export function NotificationSearch({ canManage, canRead, query }: Readonly<{ canManage: boolean; canRead: boolean; query: ReturnType<typeof useNotificationQuery> }>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<SearchFields>();
  useEffect(() => { form.setFieldsValue(query.fields); }, [form, query.fields]);

  return <CollapsibleSection title={t('inbox_search')} icon={<SearchOutlined />} isOpen={open}
    onToggle={() => setOpen((shown) => !shown)} keepMounted>
    <Card size="small">
      <Form form={form} layout="vertical" onFinish={query.search}>
        <Row gutter={16}>
          <Col xs={24} sm={12} xl={6}><Form.Item name="keyword" label={t('inbox_title')}><Input allowClear maxLength={200} /></Form.Item></Col>
          {canManage && (
            <Col xs={24} sm={12} xl={6}><Form.Item name="recipient" label={t('inbox_recipient_search')}><Input allowClear maxLength={300} /></Form.Item></Col>
          )}
          {canRead && (
            <Col xs={24} sm={12} xl={6}>
              <Form.Item name="reading" label={t('inbox_reading')}><Select options={READING.map((value) =>
                ({ value, label: t('inbox_read_' + value) }))} /></Form.Item>
            </Col>
          )}
          <Col xs={24} sm={12} xl={6}><Form.Item name="validity" label={t('inbox_validity')}>
            <Select options={VALIDITY.map((value) => ({ value, label: t('inbox_valid_' + value) }))} />
          </Form.Item></Col>
          <Col xs={24} sm={12} xl={6}><Form.Item name="dates" label={t('inbox_start_range')}>
            <DatePicker.RangePicker className="w-full" format="DD/MM/YYYY" />
          </Form.Item></Col>
        </Row>
        <Flex justify="flex-end" gap="small" wrap className="border-t border-slate-100 pt-3 dark:border-slate-700">
          <Button icon={<ReloadOutlined />} onClick={() => {
            form.setFieldsValue({ keyword: '', recipient: '', validity: canManage ? 'All' : 'Active', reading: 'All', dates: undefined });
            query.reset();
          }}>{t('reset')}</Button>
          <Button type="primary" htmlType="submit" icon={<SearchOutlined />}>{t('search')}</Button>
        </Flex>
      </Form>
    </Card>
  </CollapsibleSection>;
}
