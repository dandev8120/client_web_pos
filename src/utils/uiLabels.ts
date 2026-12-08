/** Compact action labels; page, column and permission-tree names retain their context. */
export function compactActionTitle(title: string): string {
  const value = title.trim();
  const exact: Record<string, string> = {
    'Tìm kiếm dữ liệu': 'Tìm kiếm',
    'Search data': 'Search',
    'Đặt lại bộ lọc': 'Đặt lại',
    'Reset filters': 'Reset',
    'Đồng bộ dữ liệu': 'Đồng bộ',
    'Synchronize data': 'Sync',
  };
  if (exact[value]) return exact[value];
  if (/^(?:Xuất|Export)\b/i.test(value) && /\b(?:Excel|CSV|PDF|VAT)\b/i.test(value)) return value;
  if (/^(?:Xóa|Delete)\b/i.test(value) && /(?:tất cả|đã chọn|nhiều|all|selected|bulk)/i.test(value)) return value;
  const actions: [RegExp, string][] = [
    [/^(?:Thêm mới|Thêm|Tạo mới)\b/i, 'Thêm'],
    [/^(?:Add new|Add)\b/i, 'Add'],
    [/^(?:Chỉnh sửa|Sửa)\b/i, 'Sửa'],
    [/^Edit\b/i, 'Edit'],
    [/^Xóa\b/i, 'Xóa'],
    [/^Delete\b/i, 'Delete'],
    [/^Lưu\b/i, 'Lưu'],
    [/^Save\b/i, 'Save'],
    [/^Làm mới\b/i, 'Làm mới'],
    [/^(?:Refresh|Reload)\b/i, 'Refresh'],
    [/^Đặt lại\b/i, 'Đặt lại'],
    [/^Reset\b/i, 'Reset'],
    [/^Xuất\b/i, 'Xuất'],
    [/^Export\b/i, 'Export'],
    [/^Cập nhật\b/i, 'Cập nhật'],
    [/^Update\b/i, 'Update'],
  ];
  return actions.find(([pattern]) => pattern.test(value))?.[1] ?? value;
}
