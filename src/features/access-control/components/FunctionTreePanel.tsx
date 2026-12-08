import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Tree, Button, Input, Tag, Tooltip, Empty, Dropdown, App, Space, Spin, Checkbox } from 'antd';
import { message } from '@/components/feedback/toastMessage';
import type { DataNode } from 'antd/es/tree';
import {
  KeyOutlined,
  SaveOutlined,
  UndoOutlined,
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  MoreOutlined,
  SearchOutlined,
  CheckSquareOutlined,
  BorderOutlined,
  FolderOutlined,
  FolderOpenOutlined,
  MenuOutlined,
  FileTextOutlined,
  ThunderboltOutlined,
  TableOutlined,
  BranchesOutlined,
  ShrinkOutlined,
  ExpandOutlined,
  ReloadOutlined,
  DownloadOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { FunctionNodeDto, RoleResponseDto } from '@/types/accessControlContracts';
import { getLocalizedFunctionTitle, getFunctionTitleByCode } from '@/utils/accessControlSelectors';
import { accessControlService } from '@/services/accessControlService';
import {
  WILDCARD_GRANT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER,
  SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE,
  SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY,
  SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT,
  SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT,
  SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE,
  SYSTEM_ACCESS_CONTROL_REFRESH,
} from '@/constants/functionCodes';

function getTagColor(type?: string): string {
  if (type === 'MODULE') return 'blue';
  if (['MENU', 'PAGE', 'ROUTE'].includes(type || '')) return 'purple';
  if (type === 'ACTION') return 'green';
  if (['SECTION', 'CARD', 'WIDGET'].includes(type || '')) return 'orange';
  if (['FIELD', 'COLUMN'].includes(type || '')) return 'cyan';
  return 'default';
}

function getNodeIcon(type?: string, expanded?: boolean) {
  if (type === 'MODULE')
    return expanded ? <FolderOpenOutlined className="text-blue-500" /> : <FolderOutlined className="text-blue-500" />;
  if (type === 'MENU') return <MenuOutlined className="text-purple-500" />;
  if (type === 'PAGE' || type === 'ROUTE') return <FileTextOutlined className="text-indigo-500" />;
  if (type === 'ACTION') return <ThunderboltOutlined className="text-emerald-500" />;
  if (type === 'FIELD' || type === 'COLUMN') return <TableOutlined className="text-cyan-500" />;
  return <BranchesOutlined className="text-slate-400" />;
}

function getAllTreeKeys(nodes: FunctionNodeDto[]): string[] {
  const keys: string[] = [];
  const visit = (items: FunctionNodeDto[]) =>
    items.forEach((item) => {
      // Include ALL nodes (status 0 and 1) so that disabled functions still appear
      // in the tree and can be re-enabled by the admin. Counting "all keys" for
      // checkbox save logic still includes them, but the UI will gray them out.
      keys.push(item.functionCode);
      if (item.children) visit(item.children);
    });
  visit(nodes);
  return keys;
}

function getActiveTreeKeys(nodes: FunctionNodeDto[]): string[] {
  const keys: string[] = [];
  const visit = (items: FunctionNodeDto[]) =>
    items.forEach((item) => {
      if (item.status === 1) {
        keys.push(item.functionCode);
        if (item.children) visit(item.children);
      }
    });
  visit(nodes);
  return keys;
}
interface FunctionTreePanelProps {
  selectedRole: RoleResponseDto | undefined;
  selectedSubject?: string;
  subjectKind?: 'role' | 'user';
  functionTree: FunctionNodeDto[];
  stagedCheckedKeys: string[];
  isDirty: boolean;
  isOwner: boolean;
  language: string;
  /** Quyền FUNCTION-level của user hiện tại (system/access-control). */
  acAccess?: Record<string, boolean>;
  savePermissionCode?: string;
  onCheckChange: (keys: string[]) => void;
  onSave: () => void;
  onUndo: () => void;
  onAddRootNode: () => void;
  onAddChildNode: (parent: FunctionNodeDto) => void;
  onEditNode: (node: FunctionNodeDto) => void;
  onDeleteNode: (code: string) => void;
  onToggleNodeStatus?: (node: FunctionNodeDto) => void;
  onReorderNodes?: (sourceCode: string, targetCode: string) => void;
  /** Tải lại cây MỚI từ BE (functions/tree) rồi map ngược staging theo cây mới. */
  onRefreshPermissions?: () => void;
  /** Quản trị cây: xóa nhiều / xuất / nhập */
  onDeleteNodes?: (codes: string[]) => void;
  onExportTree?: () => void;
  onImportFile?: (file: File) => void | Promise<void>;
  isLoading?: boolean;
}

function grantBadgeClass(counts: { granted: number; total: number } | undefined): string {
  if (!counts || counts.granted === 0) return 'bg-slate-100 text-slate-500 border-slate-200';
  if (counts.granted === counts.total) return 'bg-emerald-50 text-emerald-700 border-emerald-200 font-semibold';
  return 'bg-amber-50 text-amber-700 border-amber-200 font-medium';
}

function functionTitleClass(match: boolean, disabled: boolean): string {
  if (match) return 'font-bold text-blue-700 bg-yellow-100 px-0.5 rounded';
  return disabled ? 'text-slate-400 line-through decoration-slate-400' : 'text-slate-700';
}

function changedTreeKey(next: Set<string>, displayed: Set<string>) {
  for (const key of next) if (!displayed.has(key)) return { key, ticked: true };
  for (const key of displayed) if (!next.has(key)) return { key, ticked: false };
  return null;
}

const locateSiblingGroup = (code: string, nodes: FunctionNodeDto[]): FunctionNodeDto[] | null => {
  if (nodes.some((item) => item.functionCode === code)) return nodes;
  for (const item of nodes) {
    const match = item.children && locateSiblingGroup(code, item.children);
    if (match) return match;
  }
  return null;
};

export const FunctionTreePanel: React.FC<FunctionTreePanelProps> = (props) => {
  const {
    selectedRole,
    selectedSubject,
    subjectKind,
    functionTree,
    stagedCheckedKeys,
    isDirty,
    isOwner,
    language,
    acAccess,
    savePermissionCode = SYSTEM_ACCESS_CONTROL_ROLE_GRANTS_SAVE,
    onCheckChange,
    onSave,
    onUndo,
    onAddRootNode,
    onAddChildNode,
    onEditNode,
    onDeleteNode,
    onToggleNodeStatus,
    onReorderNodes,
    onRefreshPermissions,
    onDeleteNodes,
    onExportTree,
    onImportFile,
    isLoading = false,
  } = props;
  const { t } = useTranslation();
  const { modal } = App.useApp();
  // can(): fail-closed khi page truyền acAccess mà thiếu mã (session hết hạn);
  // mở khi component dùng độc lập không có prop (không phá các caller cũ).
  // Mỗi thao tác dùng đúng mã quyền; wildcard vẫn giữ toàn quyền như flow hiện tại.
  const can = useCallback(
    (fnCode: string) => !acAccess || acAccess[WILDCARD_GRANT] === true || acAccess[fnCode] === true,
    [acAccess],
  );
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);
  const [treeSearchKeyword, setTreeSearchKeyword] = useState('');
  const [isAllExpanded, setIsAllExpanded] = useState(false);
  // allTreeKeysSet = Set of every node in the tree (used for "all keys" when owner / isDirty).
  // Provides O(1) lookup instead of O(n) Array.includes.
  const allTreeKeysSet = useMemo(() => new Set(getAllTreeKeys(functionTree)), [functionTree]);
  // activeTreeKeysSet = Set of only enabled (status === 1) nodes (used for actual permission checkbox state).
  // Provides O(1) lookup instead of O(n) Array.includes.
  const activeTreeKeysSet = useMemo(() => new Set(getActiveTreeKeys(functionTree)), [functionTree]);

  // Quản trị cây (bulk delete / import / export) — state cục bộ của panel này.
  // Chế độ xóa nhiều: tick checkbox trên cây (không còn ô nhập mã) + kéo thả
  // node vào thùng rác.
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [deleteCheckedKeys, setDeleteCheckedKeys] = useState<React.Key[]>([]);

  const importFileInputRef = useRef<HTMLInputElement>(null);

  // Disabled nodes are NOT allowed to be granted. Drop any pre-existing staged
  // check entries that point at a disabled function so the tree UI never shows
  // a checked-but-greyed row, and the saved role does not retain stale grants.
  // Using Set.has() for O(1) instead of Array.includes O(n).
  const validCheckedKeys = useMemo(
    () => stagedCheckedKeys.filter((key) => activeTreeKeysSet.has(key)),
    [activeTreeKeysSet, stagedCheckedKeys],
  );

  // ===== Checkbox 3 trạng thái CẤP CHA / CẤP CON =====
  // Ant checkStrictly KHÔNG tự tính half-check → trạng thái cấp cha phải do ta
  // derive từ các node LÁ (node không có con đang hoạt động):
  //   • Ô trắng            = chưa lá nào trong subtree được tick
  //   • Ô màu, không check = có ít nhất 1 cấp con BỎ tick (nửa tick — cấp cha)
  //   • Ô màu, kèm check   = TOÀN BỘ cấp con đã tick hết
  // Kèm đó, mã node CHA trong dữ liệu cấp được chuẩn hóa (normalized): còn ≥1
  // lá trong subtree thì giữ mã cha (route guard + nav cần mã node mang URL),
  // subtree hết lá được cấp thì gỡ mã cha — hiển thị và runtime luôn khớp.
  const computeTreeState = useCallback(
    (source: Set<string>) => {
      const checked = new Set<string>();
      const half = new Set<string>();
      const normalized = new Set<string>();
      const walk = (node: FunctionNodeDto): { leafTotal: number; leafStaged: number } => {
        const activeKids = (node.children || []).filter((child) => child.status === 1);
        if (activeKids.length === 0) {
          const staged = source.has(node.functionCode);
          if (staged) {
            checked.add(node.functionCode);
            normalized.add(node.functionCode);
          }
          return { leafTotal: 1, leafStaged: staged ? 1 : 0 };
        }
        let leafTotal = 0;
        let leafStaged = 0;
        for (const child of activeKids) {
          const r = walk(child);
          leafTotal += r.leafTotal;
          leafStaged += r.leafStaged;
        }
        if (leafStaged > 0) {
          normalized.add(node.functionCode);
          if (leafStaged === leafTotal) checked.add(node.functionCode);
          else half.add(node.functionCode);
        }
        return { leafTotal, leafStaged };
      };
      for (const root of functionTree) {
        if (root.status === 1) walk(root);
      }
      return { checked, half, normalized };
    },
    [functionTree],
  );

  const treeState = useMemo(() => computeTreeState(new Set(validCheckedKeys)), [computeTreeState, validCheckedKeys]);
  const treeCheckedKeys = useMemo(() => Array.from(treeState.checked), [treeState]);
  const treeHalfCheckedKeys = useMemo(() => Array.from(treeState.half), [treeState]);

  const allChecked = useMemo(() => {
    if (activeTreeKeysSet.size === 0) return false;
    const checkedSet = new Set(validCheckedKeys);
    for (const key of activeTreeKeysSet) {
      if (!checkedSet.has(key)) return false;
    }
    return true;
  }, [activeTreeKeysSet, validCheckedKeys]);

  const toggleCheckAll = useCallback(() => {
    if (allChecked) {
      onCheckChange([]);
    } else {
      onCheckChange([...activeTreeKeysSet]);
    }
  }, [allChecked, activeTreeKeysSet, onCheckChange]);

  const toggleExpandAll = useCallback(() => {
    if (isAllExpanded) {
      setExpandedKeys([]);
    } else {
      setExpandedKeys([...allTreeKeysSet]);
    }
    setIsAllExpanded((prev) => !prev);
  }, [isAllExpanded, allTreeKeysSet]);
  /**
   * Recursively sorts nodes by `sortOrder` from functionTree jsonb.
   */
  const sortedFunctionTree = useMemo(() => accessControlService.sortFunctionTree(functionTree), [functionTree]);
  const titleColumnWidth = useMemo(() => {
    if (typeof document === 'undefined') return 180;
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return 180;
    const fontFamily = getComputedStyle(document.body).fontFamily || 'Arial';
    context.font = `600 12px ${fontFamily}`;
    let widest = 0;
    const measure = (nodes: FunctionNodeDto[]) =>
      nodes.forEach((node) => {
        const label = getLocalizedFunctionTitle(node, language) || node.functionCode;
        widest = Math.max(widest, context.measureText(label).width);
        if (node.children) measure(node.children);
      });
    measure(sortedFunctionTree);
    return Math.ceil(widest + 12);
  }, [sortedFunctionTree, language]);

  const validCheckedKeySet = useMemo(() => new Set(validCheckedKeys), [validCheckedKeys]);

  /**
   * Per-node granted/total counts over ACTIVE descendants only. Used by
   * `buildTreeData` to render a `n/N` badge next to every parent node, giving
   * the admin immediate visual feedback of how many leaves are granted under
   * each module/menu (the missing visual-feedback symptom). Disabled nodes
   * and their subtrees are excluded from both numerator and denominator.
   *
   * MUST be declared BEFORE `buildTreeData` (and its `useMemo` caller below)
   * because `buildTreeData` references `nodeCounts` while building each node's
   * title. Declaring it after would put `nodeCounts` in the temporal dead
   * zone at first render and throw `ReferenceError: Cannot access
   * 'nodeCounts' before initialization`.
   */
  /**
   * Per-node counts over GRANTABLE leaves only (ACTION/WIDGET/COLUMN/FIELD...).
   * Container / grouping nodes (CARD, SECTION, MODULE, MENU, etc.) are NOT
   * counted — only items the admin can directly tick/untick count toward the
   * badge denominator.
   *
   * For half-ticked parents the tooltip lists missing function codes so the
   * admin sees at a glance what's not yet granted.
   */
  const nodeCounts = useMemo(() => {
    const counts = new Map<string, { granted: number; total: number; missing: string[] }>();
    const checkedSet = validCheckedKeySet;

    const walk = (node: FunctionNodeDto): { granted: number; total: number; missing: string[] } => {
      let granted = 0;
      let total = 0;
      const missing: string[] = [];

      // Một node là "lá tick-able" khi nó đang hoạt động và không còn con active
      // nào — ĐÚNG như định nghĩa lá trong computeTreeState. Dùng chung định
      // nghĩa này để badge n/N khớp với checkbox thật (kể cả lá SECTION/CARD).
      const hasActiveChild = (node.children || []).some((child) => child.status === 1);
      const isGrantable = node.status === 1 && !hasActiveChild;
      if (isGrantable) {
        total = 1;
        if (checkedSet.has(node.functionCode)) granted = 1;
        else missing.push(node.functionCode);
      }

      if (node.children) {
        for (const child of node.children) {
          const c = walk(child);
          granted += c.granted;
          total += c.total;
          missing.push(...c.missing);
        }
      }
      counts.set(node.functionCode, { granted, total, missing });
      return { granted, total, missing };
    };

    for (const root of sortedFunctionTree) walk(root);
    return counts;
  }, [sortedFunctionTree, validCheckedKeySet]);

  const buildTreeData = useCallback(
    (nodes: FunctionNodeDto[]): DataNode[] =>
      nodes.map((node) => {
        const title = getLocalizedFunctionTitle(node, language) || node.functionCode;
        const keyword = treeSearchKeyword.trim().toLowerCase();
        const match =
          keyword && (title.toLowerCase().includes(keyword) || node.functionCode.toLowerCase().includes(keyword));

        // Hierarchical disable: if this node is disabled (status !== 1), then
        // ALL its children are also disabled/hidden. We set isParentDisabled
        // based on this node's own status, and pass it down to children.
        const isDisabled = node.status !== 1;
        const counts = nodeCounts.get(node.functionCode);
        const isParent = Boolean(node.children?.length);
        const badgeClass = grantBadgeClass(counts);
        const grantableTotal = counts?.total ?? 0;
        const grantableGranted = counts?.granted ?? 0;
        const grantableMissing = counts?.missing ?? [];

        const draggable = isDeleteMode
          ? can(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY)
          : can(SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER) && Boolean(onReorderNodes);
        const renderNodeTitle = () => (
          <div
            draggable={draggable}
            aria-description={
              draggable
                ? getFunctionTitleByCode(
                    SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER,
                    t('access_control_tree_reorder_success'),
                    language,
                  )
                : undefined
            }
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-function-code', node.functionCode);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (isDeleteMode || !onReorderNodes || !can(SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(e) => {
              if (isDeleteMode || !onReorderNodes || !can(SYSTEM_ACCESS_CONTROL_FUNCTION_REORDER)) return;
              const sourceCode = e.dataTransfer.getData('application/x-function-code');
              if (!sourceCode || sourceCode === node.functionCode) return;
              const siblings = locateSiblingGroup(sourceCode, sortedFunctionTree);
              if (!siblings || siblings !== locateSiblingGroup(node.functionCode, sortedFunctionTree)) return;
              e.preventDefault();
              e.stopPropagation();
              onReorderNodes(sourceCode, node.functionCode);
            }}
            className={`grid shrink-0 items-center gap-x-1 group/node py-0.5 ${isDisabled ? 'opacity-60' : ''}`}
            style={{
              gridTemplateColumns: `16px 16px ${titleColumnWidth}px 58px 72px 48px 20px`,
              width: `${titleColumnWidth + 254}px`,
            }}
          >
            {onToggleNodeStatus ? (
              <Tooltip
                title={getFunctionTitleByCode(
                  SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE,
                  t(node.status === 1 ? 'access_control_tree_action_disable' : 'access_control_tree_action_enable'),
                  language,
                )}
              >
                <Checkbox
                  checked={node.status === 1}
                  disabled={!can(SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE)}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    e.stopPropagation();
                    onToggleNodeStatus(node);
                  }}
                  aria-label={`${node.status === 1 ? 'Disable' : 'Enable'} ${node.functionCode}`}
                />
              </Tooltip>
            ) : (
              <span />
            )}
            <span className="text-[13px] text-slate-500 inline-flex items-center justify-center w-4">
              {getNodeIcon(node.type)}
            </span>
            <Tooltip
              title={
                <>
                  <div>{title}</div>
                  <code>{node.functionCode}</code>
                </>
              }
            >
              <span className={`text-xs whitespace-nowrap ${functionTitleClass(Boolean(match), isDisabled)}`}>
                {title}
              </span>
            </Tooltip>
            <Tag color={getTagColor(node.type)} className="m-0 w-[58px] text-center text-[9px] px-1 py-0 font-mono">
              {node.type}
            </Tag>
            {isDisabled ? (
              <Tag
                color="default"
                className="m-0 w-[72px] text-center text-[9px] px-1 py-0 font-mono bg-slate-200 text-slate-500"
              >
                {t('access_control_tree_tag_disabled')}
              </Tag>
            ) : (
              <span />
            )}
            {isParent && grantableTotal > 0 && !isDisabled ? (
              <Tooltip
                title={
                  grantableGranted === grantableTotal
                    ? t('access_control_tree_granted_all', {
                        granted: grantableGranted,
                        total: grantableTotal,
                      })
                    : t('access_control_tree_granted_missing', {
                        granted: grantableGranted,
                        total: grantableTotal,
                        missing: grantableMissing.join(', '),
                      })
                }
                placement="right"
              >
                <span
                  className={`text-[10px] w-11 justify-center px-1.5 py-0 rounded-full border inline-flex items-center gap-0.5 ${badgeClass}`}
                >
                  <span>{grantableGranted}</span>
                  <span className="text-[9px] opacity-60">/</span>
                  <span>{grantableTotal}</span>
                </span>
              </Tooltip>
            ) : (
              <span />
            )}
            <Dropdown
              menu={{
                items: [
                  {
                    key: 'add',
                    label: getFunctionTitleByCode(
                      SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE,
                      t('access_control_tree_action_add_child'),
                      language,
                    ),
                    icon: <PlusOutlined />,
                    disabled: !can(SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE),
                    onClick: () => onAddChildNode(node),
                  },
                  {
                    key: 'edit',
                    label: getFunctionTitleByCode(
                      SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT,
                      t('access_control_tree_action_edit'),
                      language,
                    ),
                    icon: <EditOutlined />,
                    disabled: !can(SYSTEM_ACCESS_CONTROL_FUNCTION_EDIT),
                    onClick: () => onEditNode(node),
                  },
                  ...(onToggleNodeStatus
                    ? [
                        {
                          key: 'toggleStatus',
                          label: getFunctionTitleByCode(
                            SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE,
                            isDisabled
                              ? t('access_control_tree_action_enable')
                              : t('access_control_tree_action_disable'),
                            language,
                          ),
                          icon: <BorderOutlined />,
                          disabled: !can(SYSTEM_ACCESS_CONTROL_FUNCTION_TOGGLE),
                          onClick: () => onToggleNodeStatus(node),
                        },
                      ]
                    : []),
                  {
                    type: 'divider',
                  },
                  {
                    key: 'delete',
                    label: getFunctionTitleByCode(
                      SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE,
                      t('access_control_tree_action_delete'),
                      language,
                    ),
                    icon: <DeleteOutlined />,
                    danger: true,
                    disabled: !can(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE),
                    onClick: () => onDeleteNode(node.functionCode),
                  },
                ],
              }}
              trigger={['click']}
            >
              <Button
                size="small"
                type="text"
                icon={<MoreOutlined />}
                className="opacity-0 group-hover/node:opacity-100 h-5 w-5 min-w-0 p-0"
                onClick={(e) => e.stopPropagation()}
              />
            </Dropdown>
          </div>
        );
        const nodeTitle = renderNodeTitle();
        // When parent is disabled, children must also be disabled/hidden.
        // If this node is disabled, we hide its children entirely (set undefined)
        // so they don't appear in the sidebar tree under a disabled parent.
        let childNodes: DataNode[] | undefined;
        if (isDisabled) {
          childNodes = undefined;
        } else if (node.children) {
          childNodes = buildTreeData(node.children);
        } else {
          childNodes = undefined;
        }
        // disable checkbox for disabled nodes, and when parent is disabled children are not checkable
        const dataNode: DataNode & { disableCheckbox?: boolean; checkable?: boolean } = {
          key: node.functionCode,
          title: nodeTitle,
          children: childNodes,
        };
        if (isDisabled && !isDeleteMode) {
          dataNode.disableCheckbox = true;
          dataNode.checkable = false;
        }
        return dataNode;
      }),
    [
      can,
      isDeleteMode,
      language,
      nodeCounts,
      onAddChildNode,
      onDeleteNode,
      onEditNode,
      onReorderNodes,
      onToggleNodeStatus,
      sortedFunctionTree,
      t,
      titleColumnWidth,
      treeSearchKeyword,
    ],
  );

  let displayedCheckedKeys: React.Key[] | { checked: React.Key[]; halfChecked: React.Key[] } = {
    checked: treeCheckedKeys,
    halfChecked: treeHalfCheckedKeys,
  };
  if (isOwner) displayedCheckedKeys = { checked: [...activeTreeKeysSet], halfChecked: [] };
  if (isDeleteMode) displayedCheckedKeys = deleteCheckedKeys;

  const treeData = useMemo(() => buildTreeData(sortedFunctionTree), [buildTreeData, sortedFunctionTree]);

  // Sau khi xóa, cây mới không còn node cũ → gỡ khỏi selection để không "treo".
  useEffect(() => {
    if (!isDeleteMode) return;
    const valid = new Set(getAllTreeKeys(functionTree));
    setDeleteCheckedKeys((prev) => prev.filter((k) => valid.has(String(k))));
  }, [functionTree, isDeleteMode]);
  const grantedCount = validCheckedKeys.length;

  const totalCount = activeTreeKeysSet.size;
  const grantedRate = totalCount ? Math.round((grantedCount / totalCount) * 100) : 0;

  // handleCheck — Tick-time cascade + checkbox 3 mức cấp cha.
  //
  // Nguyên tắc: CẤP CHA không bao giờ tự quyết trạng thái — trạng thái hiển thị
  // (trắng / nửa / full) luôn derive từ các node LÁ qua computeTreeState. Do đó
  // ở chế độ checkStrictly, diff giữa danh sách Ant trả về và trạng thái hiển thị
  // TRƯỚC đó chính là node vừa được bấm (thêm hoặc gỡ đúng 1 key):
  //   • CONTAINER (MODULE/MENU/PAGE có con):
  //       bấm khi trắng/half  → tick TOÀN BỘ con đang hoạt động
  //       bấm khi full (check)→ gỡ toàn bộ con đang hoạt động
  //   • UI lá: tick / bỏ → chỉ mình nó.
  // Kết quả được normalize trước khi stage: giữ mã cha còn ≥1 lá được cấp (route
  // guard/nav cần code node mang URL), tự gỡ mã cha khi subtree hết lá.
  const handleCheck = (checked: React.Key[] | { checked: React.Key[]; halfChecked: React.Key[] }) => {
    const rawSet = new Set(
      (Array.isArray(checked) ? checked : checked.checked).map(String).filter((k) => activeTreeKeysSet.has(k)),
    );
    const displayChecked = treeState.checked;

    const change = changedTreeKey(rawSet, displayChecked);
    if (!change?.key) return;
    const { key: clicked, ticked: nowTicked } = change;

    const node = accessControlService.findNodeByCodeFast(clicked);
    if (!node) return;

    // Bắt đầu từ staged hiện hành; container codes trong staged là vô hại vì
    // computeTreeState chỉ đọc membership của LÁ rồi derive lại toàn bộ cây.
    const next = new Set(validCheckedKeySet);

    if (node.children?.length) {
      // Container: tick / gỡ TOÀN BỘ descendant đang hoạt động.
      if (nowTicked) next.add(clicked);
      else next.delete(clicked);
      for (const desc of accessControlService.collectActiveDescendantFunctionCodes(clicked)) {
        if (nowTicked) next.add(desc);
        else next.delete(desc);
      }
    } else if (nowTicked) {
      next.add(clicked);
    } else {
      next.delete(clicked);
    }

    // Chuẩn hóa: lá được giữ nguyên, mã cha derive từ lá.
    onCheckChange(Array.from(computeTreeState(next).normalized));
  };

  const handleSearch = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setTreeSearchKeyword(value);
    if (value) setExpandedKeys([...allTreeKeysSet]);
  };

  // ── Xóa nhiều: tick checkbox trên cây (cascade cha→con) + kéo thả vào thùng ──
  // Kéo cả node cha vào thùng → mở rộng toàn bộ hậu duệ để xóa cả nhánh.
  const expandWithDescendants = useCallback(
    (codes: string[]): string[] => {
      const byCode = new Map<string, FunctionNodeDto>();
      const walk = (nodes: FunctionNodeDto[]) =>
        nodes.forEach((n) => {
          byCode.set(n.functionCode, n);
          if (n.children) walk(n.children);
        });
      walk(functionTree);
      const result = new Set<string>();
      const collect = (code: string) => {
        const node = byCode.get(code);
        if (!node) return;
        result.add(node.functionCode);
        (node.children || []).forEach((c) => collect(c.functionCode));
      };
      codes.forEach(collect);
      return Array.from(result);
    },
    [functionTree],
  );

  // Sắp xóa lá trước, gốc sau để BE không chặn "node đang có child còn hoạt động".
  const sortCodesLeafFirst = useCallback(
    (codes: string[]): string[] => {
      const levelByCode = new Map<string, number>();
      const walk = (nodes: FunctionNodeDto[]) =>
        nodes.forEach((n) => {
          levelByCode.set(n.functionCode, Number(n.level ?? 0));
          if (n.children) walk(n.children);
        });
      walk(functionTree);
      return [...codes].sort((a, b) => (levelByCode.get(b) ?? 0) - (levelByCode.get(a) ?? 0));
    },
    [functionTree],
  );

  const handleConfirmDeleteCodes = useCallback(
    (codes: string[]) => {
      const expanded = expandWithDescendants(codes.map(String).filter(Boolean));
      if (expanded.length === 0) return;
      modal.confirm({
        title: t('access_control_tree_bulk_delete_confirm_title', { count: expanded.length }),
        content: expanded.join(', '),
        okText: t('access_control_common_delete'),
        cancelText: t('access_control_common_cancel_short'),
        okButtonProps: { danger: true },
        onOk: () => onDeleteNodes?.(sortCodesLeafFirst(expanded)),
      });
    },
    [modal, onDeleteNodes, expandWithDescendants, sortCodesLeafFirst, t],
  );

  const handleDeleteChecked = useCallback(() => {
    handleConfirmDeleteCodes(deleteCheckedKeys.map(String));
  }, [deleteCheckedKeys, handleConfirmDeleteCodes]);

  const toggleDeleteMode = useCallback(() => {
    setIsDeleteMode((prev) => !prev);
    setDeleteCheckedKeys([]);
  }, []);

  const handleDropToTrash = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const code = e.dataTransfer.getData('application/x-function-code');
      if (code) handleConfirmDeleteCodes([code]);
    },
    [handleConfirmDeleteCodes],
  );

  return (
    <div className="h-full flex flex-col" style={{ minHeight: 320 }}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2 flex-wrap">
          <KeyOutlined className="text-blue-600 text-base" />
          <span className="font-bold text-slate-800 text-sm sm:text-base">{t('access_control_tree_panel_title')}</span>
          {selectedRole && (
            <Tag color="blue" className="m-0 text-xs font-mono px-1.5">
              {selectedRole.name || selectedRole.code}
            </Tag>
          )}
          {subjectKind === 'user' && selectedSubject && (
            <Tag color="cyan" className="m-0 text-xs font-mono px-1.5">
              {selectedSubject}
            </Tag>
          )}
          {isOwner && (
            <Tag color="gold" className="m-0 text-xs px-1.5">
              {t('access_control_tree_tag_full_access')}
            </Tag>
          )}
          {isDirty && !isOwner && (
            <Tag color="orange" className="m-0 text-xs px-1.5 animate-pulse">
              {t('access_control_tree_tag_unsaved')}
            </Tag>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isDirty && !isOwner && (
            <Button size="small" icon={<UndoOutlined />} onClick={onUndo} className="text-slate-600 border-slate-300">
              {t('access_control_tree_undo_button')}
            </Button>
          )}
          {onRefreshPermissions && can(SYSTEM_ACCESS_CONTROL_REFRESH) && (
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={onRefreshPermissions}
              className="text-slate-600 border-slate-300"
            >
              {getFunctionTitleByCode(SYSTEM_ACCESS_CONTROL_REFRESH, t('access_control_common_refresh_data'), language)}
            </Button>
          )}
          <Button
            type="primary"
            size="small"
            icon={<SaveOutlined />}
            onClick={onSave}
            disabled={isOwner || !isDirty || !can(savePermissionCode)}
            className={isDirty && !isOwner ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
          >
            {getFunctionTitleByCode(savePermissionCode, t('access_control_tree_save_button'), language)}
          </Button>
          {can(SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE) && (
            <Button
              size="small"
              icon={<PlusOutlined />}
              onClick={onAddRootNode}
              className="text-blue-600 border-blue-300"
            >
              {getFunctionTitleByCode(
                SYSTEM_ACCESS_CONTROL_FUNCTION_CREATE,
                t('access_control_tree_add_module_button'),
                language,
              )}
            </Button>
          )}
          {can(SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT) && (
            <Button
              size="small"
              icon={<DownloadOutlined />}
              onClick={() => onExportTree?.()}
              className="text-blue-600 border-blue-300"
            >
              {getFunctionTitleByCode(
                SYSTEM_ACCESS_CONTROL_FUNCTION_EXPORT,
                t('access_control_tree_export_button'),
                language,
              )}
            </Button>
          )}
          {can(SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT) && (
            <Button
              size="small"
              icon={<UploadOutlined />}
              onClick={() => importFileInputRef.current?.click()}
              className="text-blue-600 border-blue-300"
            >
              {getFunctionTitleByCode(
                SYSTEM_ACCESS_CONTROL_FUNCTION_IMPORT,
                t('access_control_tree_import_button'),
                language,
              )}
            </Button>
          )}
          {can(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY) && (
            <Button
              size="small"
              danger={isDeleteMode}
              icon={<DeleteOutlined />}
              onClick={toggleDeleteMode}
              className={isDeleteMode ? 'text-white bg-rose-600 border-rose-600' : 'text-rose-600 border-rose-300'}
            >
              {getFunctionTitleByCode(
                SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY,
                t('access_control_tree_bulk_delete_button'),
                language,
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Thanh xóa nhiều: tick node trên cây rồi xóa, hoặc kéo node vào thùng rác */}
      {isDeleteMode && can(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY) && (
        <div className="mb-3 p-2 bg-rose-50 border border-rose-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
          <span>{t('access_control_tree_delete_selected_count', { count: deleteCheckedKeys.length })}</span>
          <Space size={4}>
            <Button size="small" type="text" onClick={() => setDeleteCheckedKeys([])}>
              {t('access_control_common_deselect_all')}
            </Button>
            <Button size="small" type="text" onClick={toggleDeleteMode}>
              {t('access_control_common_cancel_short')}
            </Button>
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={deleteCheckedKeys.length === 0}
              onClick={handleDeleteChecked}
            >
              {t('access_control_common_delete')}
            </Button>
          </Space>
        </div>
      )}
      {(selectedRole || (subjectKind === 'user' && selectedSubject)) && (
        <div className="mb-3 flex items-center gap-3 flex-wrap text-xs">
          <span className="text-slate-500">
            {t('access_control_tree_granted_stats', { granted: grantedCount, total: totalCount })}
          </span>
          <div className="flex-1 max-w-[120px] h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${grantedRate}%` }} />
          </div>
          <span className={`font-semibold ${isDirty ? 'text-orange-600' : 'text-emerald-600'}`}>{grantedRate}%</span>
        </div>
      )}
      <div className="mb-3 flex items-center gap-2 flex-wrap">
        <Input
          size="small"
          placeholder={t('access_control_tree_search_placeholder')}
          prefix={<SearchOutlined className="text-slate-400 text-xs" />}
          value={treeSearchKeyword}
          onChange={handleSearch}
          allowClear
          className="flex-1 min-w-[160px] rounded-lg"
          style={{ maxWidth: 280 }}
        />
        <div className="flex items-center gap-1">
          <Tooltip title={allChecked ? t('access_control_tree_deselect_all') : t('access_control_tree_select_all')}>
            <Button
              size="small"
              icon={allChecked ? <BorderOutlined /> : <CheckSquareOutlined />}
              onClick={toggleCheckAll}
              disabled={isOwner || isDeleteMode}
            />
          </Tooltip>
          <Tooltip title={isAllExpanded ? t('access_control_tree_collapse_all') : t('access_control_tree_expand_all')}>
            <Button
              size="small"
              icon={isAllExpanded ? <ShrinkOutlined /> : <ExpandOutlined />}
              onClick={toggleExpandAll}
            />
          </Tooltip>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-auto -mx-1 px-1 relative">
        <Spin spinning={isLoading}>
          {functionTree.length === 0 ? (
            <Empty
              description={t('access_control_tree_empty_description')}
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              className="py-8"
            />
          ) : (
            <Tree
              checkable={!isOwner}
              checkStrictly={!isDeleteMode}
              showLine={{ showLeafIcon: false }}
              expandedKeys={expandedKeys}
              checkedKeys={displayedCheckedKeys}
              onExpand={(keys) => setExpandedKeys(keys)}
              onCheck={
                isDeleteMode
                  ? (checked) => setDeleteCheckedKeys((Array.isArray(checked) ? checked : checked.checked).map(String))
                  : handleCheck
              }
              treeData={treeData}
              className="text-xs"
              disabled={isOwner}
            />
          )}
        </Spin>
        {isDeleteMode && can(SYSTEM_ACCESS_CONTROL_FUNCTION_DELETE_MANY) && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
            }}
            onDrop={handleDropToTrash}
            className="mt-3 p-3 border-2 border-dashed border-rose-300 bg-rose-50/60 rounded-lg text-center text-rose-600 text-xs select-none"
          >
            <DeleteOutlined className="mr-1" />
            {t('access_control_tree_delete_trash_hint')}
          </div>
        )}
        <input
          type="file"
          ref={importFileInputRef}
          accept=".xlsx,.xls,.csv"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              await onImportFile?.(file);

              importFileInputRef.current!.value = '';
            } catch (err: any) {
              message.error(err?.message || 'Nhập file thất bại.');

              importFileInputRef.current!.value = '';
            }
          }}
        />
      </div>
    </div>
  );
};

export default FunctionTreePanel;
