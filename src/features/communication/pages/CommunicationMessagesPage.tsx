import { useEffect, useState } from 'react';
import { Avatar, Button, Card, Empty, Flex, Spin, Typography } from 'antd';
import { ReloadOutlined, UserOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';
import PageContainer from '@/components/common/PageContainer';
import { message } from '@/components/feedback/toastMessage';
import { COMMUNICATION_MESSAGE } from '@/constants/functionCodes';
import { useFunctionAccessSet } from '@/features/access-control/components/FunctionGate';
import { inboxService } from '@/services/inboxService';
import type { InboxMessageDto } from '@/types/inboxContracts';
import { errorPath } from '@/utils/errorRoutes';

export default function CommunicationMessagesPage() {
  const { t } = useTranslation();
  const canView = useFunctionAccessSet([COMMUNICATION_MESSAGE])[COMMUNICATION_MESSAGE];
  const [items, setItems] = useState<InboxMessageDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!canView) return;
    let active = true;
    setLoading(true);
    void inboxService.getMessages().then((messages) => {
      if (active) setItems(messages);
    }).catch((error: Error) => {
      if (active) message.error(error.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [canView, revision]);

  if (!canView) return <Navigate to={errorPath(403)} replace />;
  return <PageContainer noCard>
    <Card title={t('messages')} extra={<Button icon={<ReloadOutlined />} loading={loading}
      onClick={() => setRevision((value) => value + 1)}>{t('refresh')}</Button>}>
      <Spin spinning={loading}>
        {items.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('no_data')} /> :
          <Flex vertical gap="middle">
            {items.map((item) => <Flex key={item.id} gap="small" align="start">
              <Avatar icon={<UserOutlined />} />
              <Flex flex={1} vertical>
                <Flex justify="space-between" wrap gap="small">
                  <Typography.Text strong>{item.user}</Typography.Text>
                  <Typography.Text type="secondary">{item.time}</Typography.Text>
                </Flex>
                <Typography.Text className="wrap-break-word whitespace-pre-wrap">{item.msg}</Typography.Text>
              </Flex>
            </Flex>)}
          </Flex>}
      </Spin>
    </Card>
  </PageContainer>;
}