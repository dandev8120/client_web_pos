import React from 'react';
import { useTranslation } from 'react-i18next';
import { Form, Row, Col, Input, Select, Button, Tooltip } from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  UpOutlined,
  DownOutlined,
  TeamOutlined,
  SafetyCertificateOutlined,
  FilterOutlined,
} from '@ant-design/icons';
import { SYSTEM_ACCESS_CONTROL_SEARCH, SYSTEM_ACCESS_CONTROL_FILTER_RESET } from '@/constants/functionCodes';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';

interface AccessControlFilterBarProps {
  form: any;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSearch: (values?: any) => void;
  onReset: () => void;
  hiddenActions?: string[];
}

export const AccessControlFilterBar: React.FC<AccessControlFilterBarProps> = ({
  form,
  isExpanded,
  onToggleExpand,
  onSearch,
  onReset,
  hiddenActions,
}) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || 'vi';
  const isActionHidden = (code: string) => Boolean(hiddenActions?.includes(code));

  return (
    <div className="bg-white p-4 sm:p-5 rounded-xl border border-slate-100 shadow-sm mb-4 space-y-4">
      <Form form={form} layout="vertical" onFinish={(values) => onSearch(values)}>
        <Row gutter={[16, 16]}>
          <Col xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="role"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <TeamOutlined className="mr-1 text-blue-500" />
                  {t('access_control_filter_role_label')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                mode="tags"
                placeholder={t('access_control_filter_role_placeholder')}
                allowClear
                showSearch
                tokenSeparators={[',', ' ']}
                maxTagCount="responsive"
                popupMatchSelectWidth={420}

                optionFilterProp="searchText"
                optionLabelProp="label"
              />
            </Form.Item>
          </Col>

          <Col xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="user"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <TeamOutlined className="mr-1 text-cyan-500" />
                  {t('access_control_filter_user_label')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                mode="tags"
                placeholder={t('access_control_filter_user_placeholder')}
                allowClear
                showSearch
                tokenSeparators={[',', ' ']}
                maxTagCount="responsive"
                popupMatchSelectWidth={420}

                optionFilterProp="searchText"
                optionLabelProp="label"
              />
            </Form.Item>
          </Col>

          <Col xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="keyword"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <SearchOutlined className="mr-1 text-blue-500" />
                  {t('access_control_filter_keyword_label')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Input placeholder={t('access_control_filter_keyword_placeholder')} allowClear />
            </Form.Item>
          </Col>

          <Col xs={24} sm={12} md={6} lg={6}>
            <Form.Item
              name="grantStatus"
              label={
                <span className="bg-white px-1 font-semibold text-slate-700 text-[11px] uppercase tracking-wider">
                  <SafetyCertificateOutlined className="mr-1 text-blue-500" />
                  {t('access_control_filter_grant_status_label')}
                </span>
              }
              className="floating-label-wrap"
            >
              <Select
                placeholder={t('access_control_filter_grant_status_placeholder')}
                allowClear
                options={[
                  { value: 'all', label: t('access_control_filter_grant_status_all') },
                  { value: 'granted', label: t('access_control_filter_grant_status_granted') },
                  { value: 'revoked', label: t('access_control_filter_grant_status_revoked') },
                ]}
              />
            </Form.Item>
          </Col>
        </Row>

        {isExpanded && (
          <div className="pt-4 mt-4 border-t border-slate-100 bg-slate-50/60 p-4 rounded-xl space-y-3">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
              {t('access_control_filter_advanced_title')}
            </div>

            <Row gutter={[12, 12]}>
              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="type"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      {t('access_control_filter_type_label')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    placeholder={t('access_control_filter_type_placeholder')}
                    allowClear
                    options={[
                      { value: 'ALL', label: t('access_control_filter_type_all') },
                      { value: 'MODULE', label: t('access_control_filter_type_module') },
                      { value: 'MENU', label: t('access_control_filter_type_menu') },
                      { value: 'PAGE', label: t('access_control_filter_type_page') },
                      { value: 'ACTION', label: t('access_control_filter_type_action') },
                      { value: 'SECTION', label: t('access_control_filter_type_section') },
                      { value: 'FIELD', label: t('access_control_filter_type_field') },
                    ]}
                  />
                </Form.Item>
              </Col>

              <Col xs={24} sm={12} md={6} lg={6}>
                <Form.Item
                  name="status"
                  label={
                    <span className="bg-[#f8fafc] px-1 text-slate-700 text-[11px] font-medium">
                      {t('access_control_filter_status_label')}
                    </span>
                  }
                  className="floating-label-wrap"
                >
                  <Select
                    placeholder={t('access_control_filter_status_placeholder')}
                    allowClear
                    options={[
                      { value: 'all', label: t('access_control_filter_status_all') },
                      { value: '1', label: t('access_control_filter_status_active') },
                      { value: '0', label: t('access_control_filter_status_inactive') },
                    ]}
                  />
                </Form.Item>
              </Col>
            </Row>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-3 border-t border-slate-100 mt-3">
          <Button
            type="text"
            icon={<FilterOutlined />}
            onClick={onToggleExpand}
            className={`transition-colors text-xs font-medium shrink-0 ${isExpanded ? 'text-blue-600 bg-blue-50' : 'text-slate-600 bg-slate-50'}`}
          >
            <span className="whitespace-nowrap">
              {isExpanded ? t('access_control_filter_toggle_basic') : t('access_control_filter_toggle_advanced')}
            </span>
            {isExpanded ? <UpOutlined /> : <DownOutlined />}
          </Button>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {!isActionHidden(SYSTEM_ACCESS_CONTROL_FILTER_RESET) && (
              <Tooltip title={t('access_control_filter_reset_tooltip')}>
                <Button
                  icon={<ReloadOutlined className="text-slate-600" />}
                  onClick={onReset}
                  className="hover:border-slate-400 whitespace-nowrap"
                >
                  {getFunctionTitleByCode(
                    SYSTEM_ACCESS_CONTROL_FILTER_RESET,
                    t('access_control_filter_reset_button'),
                    lang,
                  )}
                </Button>
              </Tooltip>
            )}

            {!isActionHidden(SYSTEM_ACCESS_CONTROL_SEARCH) && (
              <Button
                type="primary"
                htmlType="submit"
                className="bg-blue-600 font-medium px-5 whitespace-nowrap"
                icon={<SearchOutlined />}
              >
                {getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_SEARCH, t('access_control_filter_search_button'), lang)}
              </Button>
            )}
          </div>
        </div>
      </Form>
    </div>
  );
};

export default AccessControlFilterBar;
