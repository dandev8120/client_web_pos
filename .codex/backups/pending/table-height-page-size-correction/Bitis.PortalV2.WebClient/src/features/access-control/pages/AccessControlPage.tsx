import { downloadBlob, DOWNLOAD_REVOKE_DELAY_MS } from '@/utils/fileDownload';
import { createUserGrantCsv, parseUserGrantCsv, UserGrantCsvError } from '@/utils/userGrantCsv';
import { runBatchOperations } from '@/utils/batchOperations';
import {
  isOwnerRole,
  countFunctionsByType,
  getActiveTreeKeys,
  filterTreeForDisplay,
} from '@/utils/accessControlQueries';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { AppstoreOutlined, SafetyCertificateOutlined, SearchOutlined } from '@ant-design/icons';
import { App, Col, Form, Row, Segmented, Tabs } from 'antd';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';
import { AccessControlFilterBar } from '../components/AccessControlFilterBar';
import { AccessControlStatsOverview } from '../components/AccessControlStatsOverview';
import { AccessControlStats, FunctionNodeFormData, RoleFormData } from '@/utils/accessControlModels';
import { getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { FunctionNodeModal } from '../components/FunctionNodeModal';
import { FunctionTreePanel } from '../components/FunctionTreePanel';
import { RoleFormModal } from '../components/RoleFormModal';
import { DataScopePanel } from '../components/DataScopePanel';
import { RoleTablePanel } from '../components/RoleTablePanel';
import { UserSubjectPanel } from '../components/UserSubjectPanel';
import PageContainer from '@/components/common/PageContainer';
import { FunctionNodeDto, RoleResponseDto, UserGrantRowDto } from '@/types/accessControlContracts';
import { accessControlService } from '@/services/accessControlService';
import { message } from '@/components/feedback/toastMessage';
import { errorPath } from '@/utils/errorRoutes';

import { useFunctionAccessSet } from '../components/FunctionGate';
import {
  WILDCARD_GRANT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY,
  SYSTEM_ACCESS_CONTROL_ROLE_CREATE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE,
  SYSTEM_ACCESS_CONTROL_ROLE_DELETE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE,
  SYSTEM_ACCESS_CONTROL_ROLE_EDIT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT,
  SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT,
  SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT,
  SYSTEM_ACCESS_CONTROL_REFRESH,
  SYSTEM_ACCESS_CONTROL_FILTER_RESET,
  SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE,
  SYSTEM_ACCESS_CONTROL_USER_GRANTS_CREATE,
  SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE,
  SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE,
  SYSTEM_ACCESS_CONTROL_SEARCH,
  SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER,
  SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE,
  SYSTEM_ACCESS_CONTROL_VIEW,
  SYSTEM_ACCESS_CONTROL_ROLE_VIEW,
  SYSTEM_ACCESS_CONTROL_USER_VIEW,
  SYSTEM_ACCESS_CONTROL_FUNCTION_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE,
  SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW,
  SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE,
} from '@/constants/functionCodes';

type FunctionTreeNode = FunctionNodeDto;
type StoredRole = RoleResponseDto;
const MAX_BATCH_ERROR_DETAILS = 3;

function getStoredFunctionTree(): FunctionTreeNode[] {
  return accessControlService.getFunctionTree();
}

/**
 * Lọc cây hiển thị theo type/status, giữ lại chuỗi cha (ancestors) của node
 * khớp để cây không gãy cấu trúc. Không đụng tới dữ liệu quyền (staging dùng
 * cây đầy đủ).
 */

export const AccessControlPage: React.FC = () => {
  const [isTransferBusy, setIsTransferBusy] = useState(false);
  const transferInFlightRef = useRef(false);
  const { t, i18n } = useTranslation();
  const { modal } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const isRoleChangeConfirmOpenRef = useRef(false);

  // URL-driven filter state (chỉ dùng cho tìm kiếm/lọc, KHÔNG liên quan đến selection)
  const urlKeyword = searchParams.get('q') || searchParams.get('keyword') || '';
  const urlGrantStatus = (searchParams.get('grantStatus') || 'all') as 'all' | 'granted' | 'revoked';
  const urlTypeFilter = searchParams.get('type') || '';
  const urlStatusFilter = searchParams.get('status') || 'all';
  const urlRoleFilter = useMemo(
    () =>
      (searchParams.get('role') || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    [searchParams],
  );
  const urlUserFilter = useMemo(
    () =>
      (searchParams.get('user') || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    [searchParams],
  );
  const urlRolePage = Number.parseInt(searchParams.get('page') || '1', 10);
  const urlRolePageSize = Number.parseInt(searchParams.get('pageSize') || '50', 10);
  const urlUserPage = Number.parseInt(searchParams.get('upage') || '1', 10);
  const urlUserPageSize = Number.parseInt(searchParams.get('upageSize') || '50', 10);

  // Data State (roles/users theo trang search BE gọn — count, KHÔNG kèm codes).
  const [roles, setRoles] = useState<StoredRole[]>([]);
  const roleSearchRequestRef = useRef(0);
  const [rolesTotal, setRolesTotal] = useState(0);
  const [userRows, setUserRows] = useState<UserGrantRowDto[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [functionTree, setFunctionTree] = useState<FunctionTreeNode[]>(() => getStoredFunctionTree());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isTreeLoading, setIsTreeLoading] = useState<boolean>(false);

  // Tab Đối tượng đồng bộ URL (?tab=1 vai trò, ?tab=2 người dùng) để chuyển
  // tab tải đúng table + back/forward giữ đúng tab.
  const urlTab = searchParams.get('tab') || '1';
  // Selection state (click dòng table → fetch codes chi tiết → map qua cây,
  // KHÔNG cập nhật URL trừ tab)
  const [selectedRoleCode, setSelectedRoleCode] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [subjectKind, setSubjectKind] = useState<'role' | 'user'>(() =>
    searchParams.get('tab') === '2' ? 'user' : 'role',
  );

  const selectedRole = useMemo(
    () => roles.find((r) => r.code === selectedRoleCode) ?? undefined,
    [roles, selectedRoleCode],
  );

  // Staged checked keys for the active role (local unsaved state before clicking "Lưu")
  const [stagedCheckedKeys, setStagedCheckedKeys] = useState<string[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);

  // UI Collapsed Sections
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(true);
  const [isFuncOpen, setIsFuncOpen] = useState(true);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  // Modal States
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<StoredRole | null>(null);
  const [cloneFromRoleCode, setCloneFromRoleCode] = useState<string | undefined>(undefined);
  const [isFuncModalOpen, setIsFuncModalOpen] = useState(false);
  const [editingNode, setEditingNode] = useState<FunctionNodeDto | null>(null);
  const [parentNode, setParentNode] = useState<FunctionNodeDto | null>(null);

  const language = i18n.language || 'vi';

  // Phân quyền trang Phân quyền (system/access-control FUNCTION model)
  const acAccess = useFunctionAccessSet([
    WILDCARD_GRANT,
    SYSTEM_ACCESS_CONTROL_VIEW,
    SYSTEM_ACCESS_CONTROL_ROLE_VIEW,
    SYSTEM_ACCESS_CONTROL_USER_VIEW,
    SYSTEM_ACCESS_CONTROL_FUNCTION_VIEW,
    SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW,
    SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE,
    SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW,
    SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE,

    SYSTEM_ACCESS_CONTROL_ROLE_CREATE,
    SYSTEM_ACCESS_CONTROL_ROLE_EDIT,
    SYSTEM_ACCESS_CONTROL_ROLE_DELETE,
    SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE,
    SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE,
    SYSTEM_ACCESS_CONTROL_USER_GRANTS_CREATE,
    SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE,
    SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE,
    SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT,
    SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE,
    SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE,
    SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER,
    SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE,
    SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY,
    SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT,
    SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT,
    SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT,
    SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT,
    SYSTEM_ACCESS_CONTROL_SEARCH,
    SYSTEM_ACCESS_CONTROL_REFRESH,
    SYSTEM_ACCESS_CONTROL_FILTER_RESET,
  ]);

  const canReadFunctions = Boolean(acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_VIEW]);
  const canReadRoles = Boolean(acAccess[SYSTEM_ACCESS_CONTROL_ROLE_VIEW]);
  const canReadUsers = Boolean(acAccess[SYSTEM_ACCESS_CONTROL_USER_VIEW]);
  const canReadScope = Boolean(
    acAccess[subjectKind === 'role' ? SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_VIEW : SYSTEM_ACCESS_CONTROL_SCOPE_USER_VIEW],
  );

  // Các nút toolbar trên AccessControlFilterBar bị khóa khi thiếu FN tương ứng.
  const acHiddenActions = useMemo(() => {
    const h: string[] = [];
    if (!acAccess[SYSTEM_ACCESS_CONTROL_SEARCH]) h.push(SYSTEM_ACCESS_CONTROL_SEARCH);
    if (!acAccess[SYSTEM_ACCESS_CONTROL_REFRESH]) h.push(SYSTEM_ACCESS_CONTROL_REFRESH);
    if (!acAccess[SYSTEM_ACCESS_CONTROL_FILTER_RESET]) h.push(SYSTEM_ACCESS_CONTROL_FILTER_RESET);
    return h;
  }, [acAccess]);

  // Quyền riêng cho thao tác trên phân quyền người dùng.
  const canCreateUser = !!acAccess[SYSTEM_ACCESS_CONTROL_USER_GRANTS_CREATE];
  const canDeleteUser = !!acAccess[SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE];
  const canSaveUser = !!acAccess[SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE];
  // Username của chính mình (nút chọn nhanh trong tab Người dùng).
  const mySubject = useMemo(() => {
    const id = accessControlService.getMyIdentity();
    return id?.username || id?.sub || '';
  }, []);

  // Count grants từng user trong trang hiện tại (dòng search gọn) —
  // dùng cho cột count + export CSV. Codes chi tiết chỉ fetch khi click dòng.
  const userGrantsCountMap = useMemo<Record<string, number>>(
    () => Object.fromEntries(userRows.map((r) => [r.username, r.grantsCount ?? 0])),
    [userRows],
  );
  const userSubjects = useMemo(() => userRows.map((r) => r.username), [userRows]);

  // Mọi mutation BE lỗi đều throw — bọc để báo toast thay vì rớt promise câm.
  const runGuarded = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await fn();
      } catch (error) {
        if (error instanceof UserGrantCsvError) {
          message.error(t(`access_control_user_csv_${error.code}`, { value: error.value }));
        } else {
          message.error(error instanceof Error ? error.message : t('access_control_operation_failed'));
        }
      }
    },
    [t],
  );

  const runGrantTransfer = useCallback(
    async (operation: () => Promise<void>) => {
      if (transferInFlightRef.current) return;
      transferInFlightRef.current = true;
      setIsTransferBusy(true);
      try {
        await runGuarded(operation);
      } finally {
        transferInFlightRef.current = false;
        setIsTransferBusy(false);
      }
    },
    [runGuarded],
  );

  const reportBatchResult = useCallback(
    (succeeded: number, failed: readonly { label: string; error: unknown }[], successKey: string) => {
      if (!failed.length) {
        message.success(t(successKey, { count: succeeded }));
        return;
      }
      const details = failed
        .slice(0, MAX_BATCH_ERROR_DETAILS)
        .map(
          ({ label, error }) =>
            `${label}: ${error instanceof Error ? error.message : t('access_control_operation_failed')}`,
        )
        .join('; ');
      message[succeeded ? 'warning' : 'error'](
        t('access_control_batch_result', { succeeded, failed: failed.length, details }),
      );
    },
    [t],
  );

  // Nạp cây đầy đủ 1 lần (panel check cần cấu trúc; search/lọc cây ở client).
  const loadTree = useCallback(async () => {
    setFunctionTree(await accessControlService.fetchFunctionTree());
  }, []);

  // Nạp trang roles hiện tại từ search BE (keyword/status/mã/grant + page).
  const loadRolesPage = useCallback(async () => {
    if (!canReadRoles) {
      setRoles([]);
      setRolesTotal(0);
      setIsLoading(false);
      return [];
    }
    const requestId = ++roleSearchRequestRef.current;
    setIsLoading(true);
    try {
      const page = await accessControlService.searchRoles({
        keyword: urlKeyword.trim() || undefined,
        codes: urlRoleFilter.length > 0 ? urlRoleFilter : undefined,
        hasGrants: urlGrantStatus === 'all' ? undefined : urlGrantStatus === 'granted',
        pageIndex: urlRolePage,
        pageSize: urlRolePageSize,
      });
      if (requestId !== roleSearchRequestRef.current) return page.items;
      setRoles(page.items);
      setRolesTotal(page.total);
      // KHÔNG tự chọn dòng đầu: chưa click thì không fetch detail
      // (GET roles/{code}). Giữ dòng đang chọn nếu còn trong trang, else xóa
      // chọn (effect staging sẽ xóa Permissions theo).
      setSelectedRoleCode((prev) => (prev && page.items.some((r) => r.code === prev) ? prev : ''));
      return page.items;
    } finally {
      if (requestId === roleSearchRequestRef.current) setIsLoading(false);
    }
  }, [canReadRoles, urlKeyword, urlRoleFilter, urlGrantStatus, urlRolePage, urlRolePageSize]);

  // Nạp trang users hiện tại từ search BE (dòng đã kèm codes, không N+1).
  const loadUsersPage = useCallback(async () => {
    if (!canReadUsers) {
      setUserRows([]);
      setUsersTotal(0);
      setIsLoading(false);
      return [];
    }
    setIsLoading(true);
    try {
      const page = await accessControlService.searchUsers({
        keyword: urlKeyword.trim() || undefined,
        usernames: urlUserFilter.length > 0 ? urlUserFilter : undefined,
        hasGrants: urlGrantStatus === 'all' ? undefined : urlGrantStatus === 'granted',
        pageIndex: urlUserPage,
        pageSize: urlUserPageSize,
      });
      setUserRows(page.items);
      setUsersTotal(page.total);
      return page.items;
    } finally {
      setIsLoading(false);
    }
  }, [canReadUsers, urlKeyword, urlUserFilter, urlGrantStatus, urlUserPage, urlUserPageSize]);

  // Form
  const [filterForm] = Form.useForm();

  // All function keys in tree (Set for O(1) membership checks)
  const allTreeKeys = useMemo(() => getActiveTreeKeys(functionTree), [functionTree]);
  const allTreeKeysSet = useMemo(() => new Set(allTreeKeys), [allTreeKeys]);

  // Map chéo role → Permissions: click dòng role fetch codes CHI TIẾT từ BE
  // (GET roles/{code} — search gọn không kèm), lọc theo cây đang hoạt động
  // rồi stage lên cây. Request id chống race khi click nhanh nhiều dòng.
  const stageRoleFromBe = useCallback(
    async (roleCode: string) => {
      const detail = await accessControlService.fetchRoleByCode(roleCode);
      const savedCodes = detail?.functionCodes || [];
      const baseline =
        isOwnerRole(detail ?? undefined) || savedCodes.includes(WILDCARD_GRANT)
          ? allTreeKeys
          : savedCodes.filter((code) => allTreeKeysSet.has(code) || code === WILDCARD_GRANT);
      setStagedCheckedKeys(baseline.filter((code) => code !== WILDCARD_GRANT));
      setIsDirty(false);
    },
    [allTreeKeys, allTreeKeysSet],
  );

  const stageRoleReqRef = useRef(0);
  useEffect(() => {
    if (subjectKind !== 'role') return;
    // Mất chọn (đổi trang/filter) → xóa staging, không hiện quyền dòng cũ.
    if (!selectedRoleCode) {
      setStagedCheckedKeys([]);
      setIsDirty(false);
      return;
    }
    const reqId = ++stageRoleReqRef.current;
    stageRoleFromBe(selectedRoleCode).catch(() => {
      if (reqId !== stageRoleReqRef.current) return;
      setStagedCheckedKeys([]);
      setIsDirty(false);
    });
  }, [subjectKind, selectedRoleCode, stageRoleFromBe]);

  // Map chéo user → Permissions: click dòng user fetch grants riêng từ BE.
  useEffect(() => {
    if (subjectKind !== 'user' || !selectedSubject) return;
    let cancelled = false;
    accessControlService
      .fetchUserGrants(selectedSubject)
      .then((codes) => {
        if (cancelled) return;
        setStagedCheckedKeys(codes);
        setIsDirty(false);
      })
      .catch((error) => {
        if (!cancelled) message.error(error instanceof Error ? error.message : t('access_control_grants_load_failed'));
      });
    return () => {
      cancelled = true;
    };
  }, [subjectKind, selectedSubject, t]);

  useEffect(() => {
    filterForm.setFieldsValue({
      keyword: searchParams.get('q') || '',
      grantStatus: searchParams.get('grantStatus') || 'all',
      type: searchParams.get('type') || 'ALL',
      status: searchParams.get('status') || 'all',
    });
  }, [searchParams, filterForm]);

  // Chặt chẽ: vào trang mà URL chưa có tab thì ghi tab=1 (role) ngay,
  // từ đó mọi hiển thị đều lái theo URL, không mặc định ngầm.
  useEffect(() => {
    if (!searchParams.has('tab')) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          const ordered = new URLSearchParams();
          ordered.set('tab', '1');
          next.forEach((v, k) => {
            if (k !== 'tab') ordered.append(k, v);
          });
          return ordered;
        },
        { replace: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back/forward đổi ?tab= → đồng bộ tab (bỏ qua khi đang sửa dở).
  useEffect(() => {
    const want = urlTab === '2' ? 'user' : 'role';
    if (want !== subjectKind && !isDirty) setSubjectKind(want);
  }, [urlTab, subjectKind, isDirty]);

  // Initial load: cây 1 lần; roles/users theo URL search params (server paging).
  // Listener chỉ đồng bộ lại cây (roles/users reload tường minh sau mutation
  // để không loop: fetch xong save -> notify -> fetch...).
  useEffect(() => {
    void loadTree();
  }, [loadTree]);

  useEffect(() => {
    void loadRolesPage();
  }, [loadRolesPage]);

  useEffect(() => {
    if (subjectKind !== 'user') return;
    void loadUsersPage();
  }, [loadUsersPage, subjectKind]);

  useEffect(() => {
    let cancelled = false;
    const syncFromLocal = () => {
      if (cancelled) return;
      setFunctionTree(accessControlService.getFunctionTree());
    };

    window.addEventListener('access-control-update', syncFromLocal);
    window.addEventListener('storage', syncFromLocal);
    return () => {
      cancelled = true;
      window.removeEventListener('access-control-update', syncFromLocal);
      window.removeEventListener('storage', syncFromLocal);
    };
  }, []);

  // Function tree counts

  // Stats calculation
  const stats = useMemo((): AccessControlStats | null => {
    if (!isStatsOpen) return null;
    const funcCounts = countFunctionsByType(functionTree);
    const activeRoles = roles.filter((r) => r.status === 'active').length;
    const ownerRoles = roles.filter(isOwnerRole).length;
    const customRoles = roles.filter((r) => !isOwnerRole(r)).length;

    const isOwner = isOwnerRole(selectedRole);
    const grantedCount = isOwner ? allTreeKeys.length : stagedCheckedKeys.length;
    const totalCount = allTreeKeys.length;
    const grantedRate = totalCount > 0 ? Math.round((grantedCount / totalCount) * 100) : 0;

    return {
      totalRoles: rolesTotal,
      activeRoles,
      ownerRolesCount: ownerRoles,
      customRolesCount: customRoles,
      totalFunctions: funcCounts.total,
      totalModules: funcCounts.modules,
      totalMenus: funcCounts.menus,
      totalActions: funcCounts.actions,
      selectedRoleCode,
      selectedRoleName: selectedRole?.name || selectedRoleCode,
      selectedRoleGrantedCount: grantedCount,
      selectedRoleTotalCount: totalCount,
      selectedRoleGrantedRate: grantedRate,
      isOwnerRole: isOwner,
      syncMode: 'API',
      securityStatus: 'Least-Privilege',
    };
  }, [isStatsOpen, roles, rolesTotal, allTreeKeys, stagedCheckedKeys, functionTree, selectedRoleCode, selectedRole]);

  // Handlers
  const updateSearchParams = useCallback(
    (updates: Record<string, string | undefined>) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        Object.entries(updates).forEach(([k, v]) => {
          if (v === undefined || v === '') {
            next.delete(k);
          } else {
            next.set(k, v);
          }
        });
        // tab lúc nào cũng đứng đầu URL (chặt chẽ: tab=1 role, tab=2 user).
        const tab = next.get('tab') || '1';
        next.delete('tab');
        const ordered = new URLSearchParams();
        ordered.set('tab', tab);
        next.forEach((v, k) => ordered.append(k, v));
        return ordered;
      });
    },
    [setSearchParams],
  );

  const handleRoleChange = useCallback(
    (roleCode: string) => {
      if (roleCode === selectedRoleCode) return;

      if (isDirty) {
        if (isRoleChangeConfirmOpenRef.current) return;
        isRoleChangeConfirmOpenRef.current = true;

        modal.confirm({
          title: t('access_control_dirty_change_title'),
          content: t('access_control_role_change_content', { role: selectedRoleCode }),
          okText: t('access_control_role_change_ok'),
          okButtonProps: { danger: true },
          cancelText: t('access_control_dirty_change_cancel'),
          onOk: () => {
            setIsDirty(false);
            setSelectedRoleCode(roleCode);
            setSubjectKind('role');
            updateSearchParams({ tab: '1' });
            isRoleChangeConfirmOpenRef.current = false;
          },
          onCancel: () => {
            isRoleChangeConfirmOpenRef.current = false;
          },
        });
        return;
      }
      setSelectedRoleCode(roleCode);
      setSubjectKind('role');
      updateSearchParams({ tab: '1' });
    },
    [selectedRoleCode, isDirty, updateSearchParams, modal, t],
  );

  const handleSubjectSelect = useCallback(
    (subject: string | null) => {
      const next = (subject || '').trim();
      if (next === selectedSubject) return;
      if (!next) {
        setSelectedSubject('');
        setSubjectKind('role');
        return;
      }
      if (isDirty) {
        if (isRoleChangeConfirmOpenRef.current) return;
        isRoleChangeConfirmOpenRef.current = true;
        modal.confirm({
          title: t('access_control_dirty_change_title'),
          content: t('access_control_dirty_change_content', { type: 'tab' }),
          okText: t('access_control_dirty_change_ok'),
          okButtonProps: { danger: true },
          cancelText: t('access_control_dirty_change_cancel'),
          onOk: () => {
            setIsDirty(false);
            setSelectedSubject(next);
            setSubjectKind('user');
            updateSearchParams({ tab: '2' });
            isRoleChangeConfirmOpenRef.current = false;
          },
          onCancel: () => {
            isRoleChangeConfirmOpenRef.current = false;
          },
        });
        return;
      }
      setSelectedSubject(next);
      setSubjectKind('user');
      updateSearchParams({ tab: '2' });
    },
    [selectedSubject, isDirty, updateSearchParams, modal, t],
  );

  const handleAddSubject = useCallback(
    async (subject: string) => {
      const next = (subject || '').trim();
      if (!next) return;
      if (!canCreateUser) {
        message.error(t('access_control_user_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.setUserGrants(next, [], SYSTEM_ACCESS_CONTROL_USER_GRANTS_CREATE);
        await loadUsersPage();
        setSelectedSubject(next);
        setSubjectKind('user');
        setStagedCheckedKeys([]);
        setIsDirty(false);
        message.success(t('access_control_user_add_success', { user: next }));
      });
    },
    [canCreateUser, loadUsersPage, runGuarded, t],
  );

  const handleDeleteSubject = useCallback(
    async (subject: string) => {
      if (!canDeleteUser) {
        message.error(t('access_control_user_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.setUserGrants(subject, [], SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE);
        if (selectedSubject === subject) {
          setStagedCheckedKeys([]);
          setIsDirty(false);
        }
        await loadUsersPage();
        message.success(t('access_control_delete_user_grant_success', { user: subject }));
      });
    },
    [canDeleteUser, runGuarded, t, selectedSubject, loadUsersPage],
  );

  const handleBulkDeleteSubjects = useCallback(
    async (subjects: string[]) => {
      if (!canDeleteUser) {
        message.error(t('access_control_user_no_permission'));
        return [];
      }
      return (
        (await runGuarded(async () => {
          const result = await runBatchOperations(subjects, (subject) =>
            accessControlService.setUserGrants(subject, [], SYSTEM_ACCESS_CONTROL_USER_GRANTS_DELETE),
          );
          const deleted = result.succeeded.map((item) => item.item);
          if (deleted.includes(selectedSubject)) {
            setStagedCheckedKeys([]);
            setIsDirty(false);
          }
          await loadUsersPage();
          reportBatchResult(
            deleted.length,
            result.failed.map((item) => ({ label: item.item, error: item.error })),
            'access_control_user_bulk_delete_success',
          );
          return deleted;
        })) ?? []
      );
    },
    [canDeleteUser, runGuarded, t, selectedSubject, loadUsersPage, reportBatchResult],
  );

  const handleTabSwitch = useCallback(
    async (tab: '1' | '2') => {
      const nextKind = tab === '2' ? 'user' : 'role';
      if (nextKind === subjectKind) {
        updateSearchParams({ tab });
        return;
      }
      if (isDirty) {
        if (isRoleChangeConfirmOpenRef.current) return;
        isRoleChangeConfirmOpenRef.current = true;
        modal.confirm({
          title: t('access_control_dirty_change_title'),
          content: t('access_control_dirty_change_content', { type: 'tab' }),
          okText: t('access_control_dirty_change_ok'),
          okButtonProps: { danger: true },
          cancelText: t('access_control_dirty_change_cancel'),
          onOk: () => {
            setIsDirty(false);
            isRoleChangeConfirmOpenRef.current = false;
            void handleTabSwitch(tab);
          },
          onCancel: () => {
            isRoleChangeConfirmOpenRef.current = false;
          },
        });
        return;
      }
      setIsDirty(false);
      setSubjectKind(nextKind);
      updateSearchParams({ tab });
      // KHÔNG tự chọn dòng đầu: sang tab chỉ tải đúng table, click mới fetch.
      if (nextKind === 'user') {
        await loadUsersPage();
      } else {
        await loadRolesPage();
      }
    },
    [subjectKind, isDirty, updateSearchParams, modal, t, loadUsersPage, loadRolesPage],
  );

  const handleSearch = useCallback(
    (values?: any) => {
      const v = values || filterForm.getFieldsValue();
      const updates: Record<string, string | undefined> = {};
      const joinList = (val: any): string | undefined => {
        if (!val) return undefined;
        const arr = (Array.isArray(val) ? val : [val]).map((x: any) => String(x).trim()).filter(Boolean);
        return arr.length ? arr.join(',') : undefined;
      };
      // Gán đủ key (undefined = xóa param cũ) để filter cũ không kẹt lại,
      // và luôn về trang 1 để table không rơi vào trang trống. Giữ tab +
      // pageSize hiện tại để URL đầy đủ (page/upage/pageSize/tab).
      updates.role = joinList(v.role);
      updates.user = joinList(v.user);
      updates.q = v.keyword && String(v.keyword).trim() !== '' ? String(v.keyword).trim() : undefined;
      updates.grantStatus = v.grantStatus && v.grantStatus !== 'all' ? v.grantStatus : undefined;
      updates.type = v.type && v.type !== 'ALL' ? v.type : undefined;
      updates.status = v.status && v.status !== 'all' ? v.status : undefined;
      updates.page = '1';
      updates.upage = '1';
      updates.pageSize = String(urlRolePageSize);
      updates.upageSize = String(urlUserPageSize);
      updates.tab = subjectKind === 'user' ? '2' : '1';
      updateSearchParams(updates);
    },
    [filterForm, updateSearchParams, subjectKind, urlRolePageSize, urlUserPageSize],
  );

  // Panel gõ tìm kiếm (debounce trong panel) -> đẩy lên URL q + về trang 1.
  // Effect theo searchParams tự gọi search BE tương ứng.
  const handlePanelKeywordSearch = useCallback(
    (keyword: string) => {
      updateSearchParams({
        q: keyword.trim() || undefined,
        page: '1',
        upage: '1',
      });
    },
    [updateSearchParams],
  );

  const handleReset = useCallback(() => {
    filterForm.resetFields();
    updateSearchParams({});
  }, [filterForm, updateSearchParams]);

  const handleRefresh = useCallback(async () => {
    if (subjectKind === 'user') {
      await loadUsersPage();
    } else {
      await loadRolesPage();
    }
    message.success(t('access_control_refresh_success'));
  }, [loadRolesPage, loadUsersPage, subjectKind, t]);

  // Nút Làm mới ở Permissions: CHỈ gọi functions/tree lấy cấu trúc MỚI từ BE,
  // rồi map ngược lại: giữ staging hiện tại, lọc theo cây mới (bỏ tick của
  // node bị xóa/tắt). Không fetch lại codes role/user, không mất công sửa dở.
  const handleRefreshPermissions = useCallback(async () => {
    await runGuarded(async () => {
      setIsTreeLoading(true);
      try {
        const tree = await accessControlService.fetchFunctionTree();
        setFunctionTree(tree);
        const activeSet = new Set<string>();
        const walk = (nodes: FunctionNodeDto[]) =>
          nodes.forEach((n) => {
            if (n.status === 1) {
              activeSet.add(n.functionCode);
              if (n.children) walk(n.children);
            }
          });
        walk(tree);
        setStagedCheckedKeys((prev) => prev.filter((c) => activeSet.has(c)));
        message.success(t('access_control_refresh_success'));
      } finally {
        setIsTreeLoading(false);
      }
    });
  }, [runGuarded, t]);

  // Save Staged Permissions cho đối tượng đang chọn (vai trò hoặc user).
  const handleSavePermissions = useCallback(() => {
    // --- Nhánh user: lưu grants riêng (cộng thêm ngoài vai trò) ---
    if (subjectKind === 'user') {
      if (!canSaveUser) {
        message.error(t('access_control_user_no_permission'));
        return;
      }
      if (!selectedSubject) {
        message.warning(t('access_control_select_user_warning'));
        return;
      }
      modal.confirm({
        title: t('access_control_user_grant_title', { count: stagedCheckedKeys.length, user: selectedSubject }),
        icon: <SafetyCertificateOutlined className="text-blue-600 text-xl" />,
        content: (
          <div className="space-y-2 py-2">
            <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-100 text-xs text-blue-800">
              ✓ {t('access_control_user_grant_note')}
            </div>
          </div>
        ),
        okText: t('access_control_save_ok'),
        okButtonProps: { className: 'bg-emerald-600 hover:bg-emerald-700' },
        cancelText: t('access_control_save_cancel'),
        onOk: async () => {
          await runGuarded(async () => {
            await accessControlService.setUserGrants(selectedSubject, stagedCheckedKeys);
            setIsDirty(false);
            await loadUsersPage();
            message.success(t('access_control_user_grant_success', { user: selectedSubject }));
          });
        },
      });
      return;
    }
    // --- Nhánh vai trò (giữ nguyên flow cũ) ---
    if (!selectedRole) return;
    if (isOwnerRole(selectedRole)) {
      message.warning(t('access_control_owner_warning'));
      return;
    }
    if (!acAccess[SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE]) {
      message.error(t('access_control_save_no_permission'));
      return;
    }

    modal.confirm({
      title: t('access_control_save_confirm_title', { name: selectedRole.name || selectedRole.code }),
      icon: <SafetyCertificateOutlined className="text-blue-600 text-xl" />,
      content: (
        <div className="space-y-2 py-2">
          <p className="text-slate-700 text-sm">
            {t('access_control_save_confirm_content', { count: stagedCheckedKeys.length })}
          </p>
          <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-100 text-xs text-blue-800">
            ✓ {t('access_control_save_confirm_note')}
          </div>
        </div>
      ),
      okText: t('access_control_save_ok'),
      okButtonProps: { className: 'bg-emerald-600 hover:bg-emerald-700' },
      cancelText: t('access_control_save_cancel'),
      onOk: async () => {
        await runGuarded(async () => {
          // Expand the staged set so that any checked parent (menu/module/page)
          // also persists its ACTIVE descendants (ACTIONs, sections, fields...).
          // Without this, only the parent is saved and every ACTION silently
          // disappears from the role's granted list, breaking the user-facing
          // "permission changes don't take effect" symptom on actions.
          await accessControlService.updateRoleFunctionCodes(selectedRole.code, stagedCheckedKeys);
          await loadRolesPage();
          setIsDirty(false);
          message.success(
            t('access_control_save_success', { code: selectedRole.code, count: stagedCheckedKeys.length }),
          );
        });
      },
    });
  }, [
    subjectKind,
    selectedRole,
    acAccess,
    modal,
    t,
    stagedCheckedKeys,
    canSaveUser,
    selectedSubject,
    runGuarded,
    loadUsersPage,
    loadRolesPage,
  ]);

  // Undo changes back to saved state (role hoặc user tùy đối tượng đang chọn)
  const handleUndoPermissions = useCallback(() => {
    if (subjectKind === 'user') {
      if (!selectedSubject) return;
      accessControlService
        .fetchUserGrants(selectedSubject)
        .then((codes) => {
          setStagedCheckedKeys(codes);
          setIsDirty(false);
        })
        .catch((error) =>
          message.error(error instanceof Error ? error.message : t('access_control_grants_load_failed')),
        );
      message.info(t('access_control_undo_user_info'));
      return;
    }
    if (!selectedRole) return;
    // Hoàn tác = tải lại codes đã lưu trên BE rồi map chéo qua cây.
    void stageRoleFromBe(selectedRole.code)
      .then(() => {
        message.info(t('access_control_undo_info'));
      })
      .catch((error) => message.error(error instanceof Error ? error.message : t('access_control_grants_load_failed')));
  }, [subjectKind, selectedRole, stageRoleFromBe, selectedSubject, t]);

  // Tree Checkbox Change handler (role và user dùng chung staging)
  const handleTreeCheckChange = useCallback(
    (newCheckedKeys: string[]) => {
      if (subjectKind === 'user') {
        setStagedCheckedKeys(newCheckedKeys);
        setIsDirty(true);
        return;
      }
      if (!selectedRole) return;
      if (isOwnerRole(selectedRole)) {
        message.warning(t('access_control_owner_cannot_change'));
        return;
      }
      setStagedCheckedKeys(newCheckedKeys);
      setIsDirty(true);
    },
    [subjectKind, selectedRole, t],
  );

  // Role CRUD Handlers
  const handleCreateRole = useCallback(
    async (data: RoleFormData) => {
      if (!acAccess[SYSTEM_ACCESS_CONTROL_ROLE_CREATE]) {
        message.error(t('access_control_create_role_no_permission'));
        return;
      }
      await runGuarded(async () => {
        // Nhân bản: codes nguồn fetch chi tiết (search gọn không kèm).
        const cloneSource = data.cloneFromRoleCode
          ? await accessControlService.fetchRoleByCode(data.cloneFromRoleCode)
          : undefined;
        const newRole = await accessControlService.createRole({
          code: data.code.toUpperCase(),
          name: data.name,
          description: data.description || '',
          status: data.status,
          functionCodes: cloneSource?.functionCodes || [],
          isSystemRole: false,
        });
        await loadRolesPage();
        setIsRoleModalOpen(false);
        setEditingRole(null);
        message.success(t('access_control_create_role_success', { code: newRole.code }));
        updateSearchParams({ role: newRole.code });
      });
    },
    [acAccess, runGuarded, t, loadRolesPage, updateSearchParams],
  );

  const handleUpdateRole = useCallback(
    async (data: RoleFormData) => {
      if (!editingRole) return;
      if (!acAccess[SYSTEM_ACCESS_CONTROL_ROLE_EDIT]) {
        message.error(t('access_control_edit_role_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.updateRole(editingRole.code, {
          name: data.name,
          description: data.description || '',
          status: data.status,
        });
        await loadRolesPage();
        setIsRoleModalOpen(false);
        setEditingRole(null);
        message.success(t('access_control_update_role_success', { code: editingRole.code }));
      });
    },
    [editingRole, acAccess, runGuarded, t, loadRolesPage],
  );

  const handleDeleteRole = useCallback(
    async (roleCode: string) => {
      const role = roles.find((item) => item.code === roleCode);
      if (role?.isSystemRole || isOwnerRole(role)) {
        message.error(t('access_control_delete_owner_role_warning'));
        return;
      }
      if (!acAccess[SYSTEM_ACCESS_CONTROL_ROLE_DELETE]) {
        message.error(t('access_control_delete_role_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.deleteRole(roleCode);
        if (selectedRoleCode === roleCode) setSelectedRoleCode('');
        await loadRolesPage();
        message.success(t('access_control_delete_role_success', { code: roleCode }));
      });
    },
    [roles, acAccess, runGuarded, t, selectedRoleCode, loadRolesPage],
  );

  const handleBulkDeleteRoles = useCallback(
    async (roleCodes: string[]) => {
      if (!acAccess[SYSTEM_ACCESS_CONTROL_ROLE_DELETE]) {
        message.error(t('access_control_delete_role_no_permission'));
        return [];
      }
      return (
        (await runGuarded(async () => {
          const result = await runBatchOperations(roleCodes, (code) => accessControlService.deleteRole(code));
          const deleted = result.succeeded.map((item) => item.item);
          if (deleted.includes(selectedRoleCode)) setSelectedRoleCode('');
          await loadRolesPage();
          reportBatchResult(
            deleted.length,
            result.failed.map((item) => ({ label: item.item, error: item.error })),
            'access_control_bulk_delete_roles_success',
          );
          return deleted;
        })) ?? []
      );
    },
    [acAccess, runGuarded, t, selectedRoleCode, loadRolesPage, reportBatchResult],
  );

  const handleChangeRolesOwner = useCallback(
    async (promoteRoleCodes: string[], demoteRoleCodes: string[]) => {
      if (!acAccess[SYSTEM_ACCESS_CONTROL_ROLE_OWNER_UPDATE]) {
        message.error(t('access_control_role_promote_owner_error'));
        return;
      }
      await runGuarded(async () => {
        const result = await accessControlService.changeRolesOwner(promoteRoleCodes, demoteRoleCodes);
        await loadRolesPage();
        const changedCodes = [
          ...(result.promoted?.upgradedRoleCodes ?? []),
          ...(result.demoted?.downgradedRoleCodes ?? []),
        ];
        if (selectedRoleCode && changedCodes.includes(selectedRoleCode)) {
          await stageRoleFromBe(selectedRoleCode);
        }
        if (changedCodes.length > 0) {
          message.success(
            t('access_control_roles_owner_change_success', {
              promoted: result.promoted?.upgradedRoleCodes.length ?? 0,
              demoted: result.demoted?.downgradedRoleCodes.length ?? 0,
            }),
          );
        } else {
          message.info(t('access_control_roles_owner_change_noop'));
        }
      });
    },
    [acAccess, t, runGuarded, loadRolesPage, selectedRoleCode, stageRoleFromBe],
  );

  // Function Node CRUD Handlers
  const handleCreateFunctionNode = useCallback(
    async (data: FunctionNodeFormData) => {
      if (!acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE]) {
        message.error(t('access_control_edit_tree_no_permission'));
        return;
      }
      await runGuarded(async () => {
        const newNode = await accessControlService.createFunctionNode({
          functionCode: data.functionCode.toUpperCase(),
          titleName: { vi: data.titleVi, en: data.titleEn },
          type: data.type,
          parentId: data.parentId || null,
          url: data.url || undefined,
          icon: data.icon || undefined,
          sortOrder: data.sortOrder,
          status: data.status,
        });
        const nextTree = await accessControlService.fetchFunctionTree();
        setFunctionTree(nextTree);
        setIsFuncModalOpen(false);
        setEditingNode(null);
        setParentNode(null);
        if (selectedRole && !stagedCheckedKeys.includes(newNode.functionCode)) {
          setStagedCheckedKeys((prev) => [...prev, newNode.functionCode]);
          setIsDirty(true);
        }
        message.success(t('access_control_create_function_success', { code: newNode.functionCode }));
      });
    },
    [acAccess, runGuarded, t, selectedRole, stagedCheckedKeys],
  );

  const handleUpdateFunctionNode = useCallback(
    async (data: FunctionNodeFormData) => {
      if (!editingNode) return;
      if (!acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT]) {
        message.error(t('access_control_edit_tree_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.updateFunctionNode(editingNode.functionCode, {
          functionCode: data.functionCode.toUpperCase(),
          titleName: { vi: data.titleVi, en: data.titleEn },
          type: data.type,
          parentId: data.parentId || null,
          url: data.url || undefined,
          icon: data.icon || undefined,
          ...(data.sortOrder !== editingNode.sortOrder ? { sortOrder: data.sortOrder } : {}),
          ...(data.status !== editingNode.status ? { status: data.status } : {}),
        });
        setFunctionTree(await accessControlService.fetchFunctionTree());
        setIsFuncModalOpen(false);
        setEditingNode(null);
        message.success(t('access_control_update_function_success', { code: editingNode.functionCode }));
      });
    },
    [editingNode, acAccess, runGuarded, t],
  );

  const handleDeleteFunctionNode = useCallback(
    async (functionCode: string) => {
      if (!acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE]) {
        message.error(t('access_control_delete_tree_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.deleteFunctionNode(functionCode);
        setFunctionTree(await accessControlService.fetchFunctionTree());
        setStagedCheckedKeys((prev) => prev.filter((k) => k !== functionCode));
        message.success(t('access_control_delete_function_success', { code: functionCode }));
      });
    },
    [acAccess, runGuarded, t],
  );

  const handleDeleteFunctionNodes = useCallback(
    async (functionCodes: string[]) => {
      await runGuarded(async () => {
        await accessControlService.deleteFunctionNodes(functionCodes);
        setFunctionTree(await accessControlService.fetchFunctionTree());
        setStagedCheckedKeys((prev) => prev.filter((k) => !functionCodes.includes(k)));
        message.success(t('access_control_delete_functions_success', { count: functionCodes.length }));
      });
    },
    [runGuarded, t],
  );

  const handleExportFunctionTree = useCallback(async () => {
    await runGuarded(async () => {
      const { blob, fileName } = await accessControlService.exportFunctionTree();
      downloadBlob(blob, fileName);
      message.success(t('access_control_export_function_tree_success'));
    });
  }, [runGuarded, t]);

  const handleImportFunctionTree = useCallback(
    async (file: File) => {
      await runGuarded(async () => {
        const result = await accessControlService.importFunctionTree(file);
        setFunctionTree(await accessControlService.fetchFunctionTree());
        message.success(t('access_control_import_function_tree_success', { count: result?.imported ?? 0 }));
      });
    },
    [runGuarded, t],
  );

  const handleToggleNodeStatus = useCallback(
    async (node: FunctionNodeDto) => {
      const willBeActive = node.status !== 1;
      if (!acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE]) {
        message.error(t('access_control_edit_tree_no_permission'));
        return;
      }
      await runGuarded(async () => {
        await accessControlService.toggleFunctionNodeStatus(node.functionCode, willBeActive ? 1 : 0);
        const refreshed = accessControlService.getFunctionTree();
        setFunctionTree(refreshed);
        const activeCodes = new Set<string>();
        const collectActive = (nodes: FunctionNodeDto[]) => {
          nodes.forEach((n) => {
            if (n.status === 1) {
              activeCodes.add(n.functionCode);
              if (n.children) collectActive(n.children);
            }
          });
        };
        collectActive(refreshed);
        setStagedCheckedKeys((prev) => prev.filter((k) => activeCodes.has(k)));
        message.success(
          t('access_control_toggle_function_success', {
            action: willBeActive ? t('access_control_function_enable') : t('access_control_function_disable'),
            code: node.functionCode,
          }),
        );
      });
    },
    [acAccess, runGuarded, t],
  );

  const handleReorderFunctionNodes = useCallback(
    async (sourceCode: string, targetCode: string) => {
      if (!acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER]) {
        message.error(t('access_control_edit_tree_no_permission'));
        return;
      }
      await runGuarded(async () => {
        try {
          await accessControlService.reorderFunctionNodes(sourceCode, targetCode);
          setFunctionTree(accessControlService.getFunctionTree());
          message.success(t('access_control_tree_reorder_success'));
        } catch (error) {
          // If the server returns an empty/failed tree during recovery, keep the
          // currently rendered tree instead of replacing it with a blank panel.
          try {
            const refreshed = await accessControlService.fetchFunctionTree();
            if (refreshed.length > 0) setFunctionTree(refreshed);
          } catch {
            // Preserve the current tree; runGuarded reports the original error.
          }
          throw error;
        }
      });
    },
    [acAccess, runGuarded, t],
  );

  // Kẹp trang hiện tại trong tổng số trang server trả để không rơi trang trống.
  const safeRolePage = useMemo(() => {
    const pages = Math.max(1, Math.ceil(rolesTotal / Math.max(1, urlRolePageSize)));
    return Math.min(Math.max(1, urlRolePage), pages);
  }, [rolesTotal, urlRolePage, urlRolePageSize]);

  const safeUserPage = useMemo(() => {
    const pages = Math.max(1, Math.ceil(usersTotal / Math.max(1, urlUserPageSize)));
    return Math.min(Math.max(1, urlUserPage), pages);
  }, [usersTotal, urlUserPage, urlUserPageSize]);

  // Cây hiển thị sau lọc type/status (giữ chuỗi cha). Quyền/staging dùng cây đầy đủ.
  const displayFunctionTree = useMemo(
    () => filterTreeForDisplay(functionTree, urlTypeFilter, urlStatusFilter),
    [functionTree, urlTypeFilter, urlStatusFilter],
  );

  const rolesAsDto: RoleResponseDto[] = useMemo(
    () =>
      roles.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        description: r.description,
        usersCount: r.usersCount,
        functionCodes: r.functionCodes || [],
        status: r.status === 'inactive' ? 'inactive' : 'active',
        isSystemRole: r.isSystemRole,
        grantsAll: r.grantsAll,
        grantsCount: r.grantsCount,
      })),
    [roles],
  );

  // Export roles to Excel via Backend API
  const handleExportRoles = useCallback(async () => {
    if (!acAccess[SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT]) {
      message.error(t('access_control_export_no_permission'));
      return;
    }
    await runGuarded(async () => {
      const { blob, fileName } = await accessControlService.exportRoles();
      downloadBlob(blob, fileName);
      message.success(t('access_control_common_export_excel'));
    });
  }, [acAccess, runGuarded, t]);

  const handleExportUsers = useCallback(async () => {
    if (!acAccess[SYSTEM_ACCESS_CONTROL_CONFIG_EXPORT]) {
      message.error(t('access_control_export_no_permission'));
      return;
    }
    await runGrantTransfer(async () => {
      const rows = await accessControlService.exportUserGrants({
        keyword: urlKeyword.trim() || undefined,
        usernames: urlUserFilter.length > 0 ? urlUserFilter : undefined,
        hasGrants: urlGrantStatus === 'all' ? undefined : urlGrantStatus === 'granted',
      });
      if (!rows.length) {
        message.warning(t('access_control_user_no_data_to_export'));
        return;
      }
      const blob = new Blob([createUserGrantCsv(rows)], { type: 'text/csv;charset=utf-8;' });
      downloadBlob(blob, `users-${new Date().toISOString().slice(0, 10)}.csv`, {
        revokeDelayMs: DOWNLOAD_REVOKE_DELAY_MS.TEXT,
      });
      message.success(t('access_control_export_users_success', { count: rows.length }));
    });
  }, [acAccess, urlKeyword, urlUserFilter, urlGrantStatus, runGrantTransfer, t]);

  // Import users from CSV (simple: file input → parse → set grants)
  const handleImportUsers = useCallback(() => {
    if (!acAccess[SYSTEM_ACCESS_CONTROL_CONFIG_IMPORT]) {
      message.error(t('access_control_import_no_permission'));
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      await runGrantTransfer(async () => {
        const rows = parseUserGrantCsv(await file.text());
        const result = await accessControlService.importUserGrants(rows);
        await loadUsersPage();
        if (result.succeeded.some(({ item }) => item.username.toLowerCase() === selectedSubject.toLowerCase())) {
          setStagedCheckedKeys(await accessControlService.fetchUserGrants(selectedSubject));
          setIsDirty(false);
        }
        reportBatchResult(
          result.succeeded.length,
          result.failed.map((item) => ({ label: item.item.username, error: item.error })),
          'access_control_import_users_success',
        );
      });
    };
    input.click();
  }, [acAccess, t, runGrantTransfer, loadUsersPage, reportBatchResult, selectedSubject]);

  // Không có quyền VIEW trang → điều hướng 403 (đổi URL, giữ returnUrl).
  if (!acAccess[SYSTEM_ACCESS_CONTROL_VIEW]) {
    return <Navigate to={errorPath(403)} replace />;
  }

  return (
    <PageContainer noCard>
      <div className="space-y-4 sm:space-y-5">
        {/* 1. Stats Overview */}
        <CollapsibleSection
          title={t('access_control_stats_title')}
          icon={<SafetyCertificateOutlined />}
          isOpen={isStatsOpen}
          onToggle={() => setIsStatsOpen(!isStatsOpen)}
        >
          {stats && <AccessControlStatsOverview stats={stats} />}
        </CollapsibleSection>

        {/* 2. Search / Filter Bar (gộp chung cho cả Vai trò và User) */}

        <CollapsibleSection
          title={t('access_control_search_title')}
          icon={<SearchOutlined />}
          isOpen={isSearchOpen}
          onToggle={() => setIsSearchOpen(!isSearchOpen)}
        >
          <AccessControlFilterBar
            form={filterForm}
            isExpanded={isSearchExpanded}
            onToggleExpand={() => setIsSearchExpanded(!isSearchExpanded)}
            onSearch={handleSearch}
            onReset={handleReset}
            hiddenActions={acHiddenActions}
          />
        </CollapsibleSection>

        {/* 3. Chức năng: cột trái chọn Đối tượng (Vai trò / Người dùng), cột phải cây quyền chung */}
        <CollapsibleSection
          title={t('access_control_function_title')}
          icon={<AppstoreOutlined />}
          isOpen={isFuncOpen}
          onToggle={() => setIsFuncOpen(!isFuncOpen)}
        >
          <Row gutter={[16, 16]}>
            {/* LEFT COLUMN: Subject picker với 2 tab Vai trò / Người dùng */}
            <Col xs={24} lg={9} xl={9}>
              <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-4">
                {/* Header với tabs */}
                <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-slate-100 flex-wrap">
                  <div className="flex items-center gap-2">
                    <AppstoreOutlined className="text-blue-600 text-base" />
                    <span className="font-bold text-slate-800 text-sm sm:text-base">
                      {t('access_control_subject_title')}
                    </span>
                  </div>
                </div>

                {/* Segmented tabs */}
                <div className="mb-3">
                  <Segmented
                    block
                    value={subjectKind === 'user' ? '2' : '1'}
                    onChange={(value) => handleTabSwitch(value as '1' | '2')}
                    options={[
                      {
                        value: '1',
                        label: getFunctionTitleByCode(
                          SYSTEM_ACCESS_CONTROL_ROLE_VIEW,
                          t('access_control_tab_role'),
                          language,
                        ),
                        disabled: !canReadRoles,
                      },
                      {
                        value: '2',
                        label: getFunctionTitleByCode(
                          SYSTEM_ACCESS_CONTROL_USER_VIEW,
                          t('access_control_tab_user'),
                          language,
                        ),
                        disabled: !canReadUsers,
                      },
                    ]}
                  />
                </div>

                {/* Nội dung tabs */}
                {subjectKind === 'user' ? (
                  <UserSubjectPanel
                    subjects={userSubjects}
                    total={usersTotal}
                    keyword={urlKeyword}
                    onSearchKeyword={handlePanelKeywordSearch}
                    selectedSubject={selectedSubject}
                    mySubject={mySubject}
                    canCreate={canCreateUser}
                    canDelete={canDeleteUser}
                    loading={isLoading}
                    grantsCountMap={userGrantsCountMap}
                    currentPage={safeUserPage}
                    pageSize={urlUserPageSize}
                    onPaginationChange={(page, pageSize) => {
                      updateSearchParams({
                        upage: String(page),
                        upageSize: String(pageSize),
                      });
                    }}
                    onSelect={handleSubjectSelect}
                    onAdd={handleAddSubject}
                    onDelete={handleDeleteSubject}
                    onRefresh={() => void loadUsersPage()}
                    onBulkDelete={handleBulkDeleteSubjects}
                    onExportUser={handleExportUsers}
                    transferLoading={isTransferBusy}
                    onImport={handleImportUsers}
                  />
                ) : (
                  <RoleTablePanel
                    roles={rolesAsDto}
                    total={rolesTotal}
                    keyword={urlKeyword}
                    onSearchKeyword={handlePanelKeywordSearch}
                    selectedRoleCode={selectedRoleCode}
                    onSelectRole={handleRoleChange}
                    acAccess={acAccess}
                    onAddRole={() => {
                      setEditingRole(null);
                      setCloneFromRoleCode(undefined);
                      setIsRoleModalOpen(true);
                    }}
                    onEditRole={(role) => {
                      setEditingRole(role);
                      setCloneFromRoleCode(undefined);
                      setIsRoleModalOpen(true);
                    }}
                    onCloneRole={(role) => {
                      setEditingRole(null);
                      setCloneFromRoleCode(role.code);
                      setIsRoleModalOpen(true);
                    }}
                    onDeleteRole={handleDeleteRole}
                    onBulkDeleteRoles={handleBulkDeleteRoles}
                    onChangeRolesOwner={handleChangeRolesOwner}
                    onRefresh={handleRefresh}
                    onExportRoles={handleExportRoles}
                    isLoading={isLoading}
                    currentPage={safeRolePage}
                    pageSize={urlRolePageSize}
                    onPaginationChange={(page, pageSize) => {
                      updateSearchParams({
                        page: String(page),
                        pageSize: String(pageSize),
                      });
                    }}
                  />
                )}
              </div>
            </Col>

            {/* RIGHT COLUMN: Function Permission Tree Card (chung cho vai trò + user) */}
            <Col xs={24} lg={15} xl={15}>
              <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-4">
                {subjectKind === 'user' && selectedSubject && (
                  <div className="mb-3 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
                    {t('access_control_user_grants_banner', { user: selectedSubject })}
                  </div>
                )}
                {/* Permissions LUÔN load (cây FUNCTIONS chung), click dòng table
                    mới map functionCodes vào checks. */}
                <Tabs
                  activeKey={searchParams.get('permissionTab') === '2' ? '2' : '1'}
                  onChange={(key) => updateSearchParams({ permissionTab: key })}
                  items={[
                    {
                      key: '1',
                      label: getFunctionTitleByCode(
                        SYSTEM_ACCESS_CONTROL_FUNCTION_VIEW,
                        t('scope_functions_tab'),
                        language,
                      ),
                      disabled: !canReadFunctions,
                      children: canReadFunctions && (
                        <FunctionTreePanel
                          selectedRole={subjectKind === 'role' ? selectedRole : undefined}
                          selectedSubject={subjectKind === 'user' ? selectedSubject : undefined}
                          subjectKind={subjectKind}
                          functionTree={displayFunctionTree as unknown as FunctionNodeDto[]}
                          stagedCheckedKeys={stagedCheckedKeys}
                          isDirty={isDirty}
                          isOwner={subjectKind === 'role' && isOwnerRole(selectedRole)}
                          language={language}
                          acAccess={acAccess}
                          savePermissionCode={
                            subjectKind === 'user'
                              ? SYSTEM_ACCESS_CONTROL_USER_GRANTS_SAVE
                              : SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE
                          }
                          onCheckChange={handleTreeCheckChange}
                          onSave={handleSavePermissions}
                          onUndo={handleUndoPermissions}
                          onAddRootNode={() => {
                            setParentNode(null);
                            setEditingNode(null);
                            setIsFuncModalOpen(true);
                          }}
                          onAddChildNode={(parent) => {
                            setParentNode(parent);
                            setEditingNode(null);
                            setIsFuncModalOpen(true);
                          }}
                          onEditNode={(node) => {
                            setEditingNode(node);
                            setParentNode(null);
                            setIsFuncModalOpen(true);
                          }}
                          onDeleteNode={handleDeleteFunctionNode}
                          onToggleNodeStatus={handleToggleNodeStatus}
                          onReorderNodes={handleReorderFunctionNodes}
                          onRefreshPermissions={() => void handleRefreshPermissions()}
                          onDeleteNodes={handleDeleteFunctionNodes}
                          onExportTree={handleExportFunctionTree}
                          onImportFile={handleImportFunctionTree}
                          isLoading={isTreeLoading}
                        />
                      ),
                    },
                    {
                      key: '2',
                      label: t('scope_title'),
                      disabled: !canReadScope,
                      children: canReadScope && (subjectKind === 'role' ? selectedRoleCode : selectedSubject) && (
                        <DataScopePanel
                          key={`${subjectKind}:${subjectKind === 'role' ? selectedRoleCode : selectedSubject}`}
                          kind={subjectKind}
                          subject={subjectKind === 'role' ? selectedRoleCode : selectedSubject}
                          isOwner={subjectKind === 'role' && isOwnerRole(selectedRole)}
                          canSave={Boolean(
                            acAccess[
                              subjectKind === 'role'
                                ? SYSTEM_ACCESS_CONTROL_SCOPE_ROLE_SAVE
                                : SYSTEM_ACCESS_CONTROL_SCOPE_USER_SAVE
                            ],
                          )}
                        />
                      ),
                    },
                  ]}
                />
              </div>
            </Col>
          </Row>
        </CollapsibleSection>
      </div>

      {/* Modals */}
      <RoleFormModal
        open={isRoleModalOpen}
        editingRole={editingRole}
        roles={rolesAsDto}
        cloneFromRoleCode={cloneFromRoleCode}
        onClose={() => {
          setIsRoleModalOpen(false);
          setEditingRole(null);
          setCloneFromRoleCode(undefined);
        }}
        onSubmit={async (data) => {
          if (editingRole) {
            await handleUpdateRole(data);
          } else {
            await handleCreateRole(data);
          }
        }}
      />

      <FunctionNodeModal
        open={isFuncModalOpen}
        canReorder={Boolean(acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER])}
        canToggle={Boolean(acAccess[SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE])}
        editingNode={editingNode}
        parentNode={parentNode}
        functionTree={functionTree as unknown as FunctionNodeDto[]}
        language={language}
        onClose={() => {
          setIsFuncModalOpen(false);
          setEditingNode(null);
          setParentNode(null);
        }}
        onSubmit={async (data) => {
          if (editingNode) {
            await handleUpdateFunctionNode(data);
          } else {
            await handleCreateFunctionNode(data);
          }
        }}
      />
    </PageContainer>
  );
};

export default AccessControlPage;
