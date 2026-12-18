import { Card, Col, Row, Skeleton, theme } from 'antd';
import React from 'react';

export const OverviewSkeleton: React.FC = () => {
  const { token } = theme.useToken();

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Row 1: Summary Hero Line Chart + Summary Donut */}
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }} styles={{ body: { padding: 20 } }}>
            <Skeleton active title={{ width: '45%' }} paragraph={{ rows: 6 }} />
          </Card>
        </Col>
        <Col xs={24} xl={10}>
          <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }} styles={{ body: { padding: 20 } }}>
            <Skeleton active title={{ width: '50%' }} paragraph={{ rows: 6 }} />
          </Card>
        </Col>
      </Row>

      {/* Row 2: 4 Summary KPI Cards with embedded mini-charts */}
      <Row gutter={[16, 16]}>
        {Array.from({ length: 4 }).map((_, index) => (
          <Col key={`kpi-${index}`} xs={24} sm={12} xl={6}>
            <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }} styles={{ body: { padding: 18 } }}>
              <Skeleton active title={{ width: '55%' }} paragraph={{ rows: 2 }} />
            </Card>
          </Col>
        ))}
      </Row>

      {/* Row 3: Highest Value Receipt + Products + Employees + Daily Store Stats */}
      <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }} styles={{ body: { padding: 20 } }}>
        <Skeleton active title={{ width: '35%' }} paragraph={{ rows: 5 }} />
      </Card>
      <Card className="rounded-2xl shadow-xs" style={{ borderColor: token.colorBorderSecondary }} styles={{ body: { padding: 20 } }}>
        <Skeleton active title={{ width: '35%' }} paragraph={{ rows: 6 }} />
      </Card>
    </div>
  );
};
