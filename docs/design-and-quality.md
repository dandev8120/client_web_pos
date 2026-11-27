# Giao diện Ant Design và kiểm tra chất lượng

## Chuẩn giao diện Portal

Ant Design là chuẩn giao diện của Bitis.PortalV2.WebClient. Dùng component, props và theme đang có của thư viện; giữ SmartTable và các thành phần dùng chung của dự án.

- Bố cục: Layout, Grid, Flex, Space; điều hướng: Menu, Tabs.
- Nhập liệu: Form, Input, Select, DatePicker và các control có sẵn.
- Nội dung: Typography, Tag, Badge; thao tác: Button; cửa sổ: Modal, Drawer.
- Màu sắc theo trạng thái dùng giá trị chuẩn của component. Theme dùng ConfigProvider và cấu hình chung hiện có, không tự tạo bảng màu cho từng màn hình.
- Không thêm CSS, color-mix hoặc ép cỡ chữ, màu, viền khi component/props Ant Design đã đáp ứng. Chuyển phần UI được yêu cầu về component chuẩn, giữ logic, dữ liệu, quyền và i18n.
- CSS cũ và các tính năng chuyên biệt được rà soát theo phạm vi công việc; không xóa hàng loạt stylesheet vì có thể làm hỏng bố cục hoặc tương tác đang hoạt động.

## Skill sử dụng

Skill chính của dự án là `bitis-pos-portal`. Unslop và Taste vẫn được cài cho những công việc khác nhưng không tự động áp dụng cho Portal. Chỉ dùng khi người dùng gọi rõ skill đó hoặc yêu cầu một bản thử thiết kế riêng.

Ví dụ yêu cầu phù hợp:

```text
Dùng component và props Ant Design hiện có cho màn hình Products.
Giữ SmartTable, logic, dữ liệu, phân quyền và i18n.
Ưu tiên giao diện mặc định theo theme chung; không tự thêm palette/CSS riêng.
```

## SonarQube

Sonar kiểm tra lỗi, bảo mật và khả năng bảo trì mã nguồn; TypeScript kiểm tra kiểu dữ liệu và cách gọi thư viện. Sonar không đánh giá thẩm mỹ và không thay thế việc xem giao diện thật. Chạy Sonar khi người dùng yêu cầu; không tự bật quét toàn bộ sau mọi thay đổi nhỏ.

Quy trình giữ nguyên: yêu cầu → lưu bản cũ → xử lý → kiểm thử → Sonar khi được yêu cầu → bàn giao file/thay đổi → người dùng TEST OK → dọn bản cũ và file tạm. Customers, Promotions và POSOrder đang Coming Soon tiếp tục được loại trừ khỏi phạm vi Sonar hiện tại.

## Các skill đã cài

- Unslop: <https://github.com/heydamir/unslop>, commit `620163eedb3529d9cd23a3994ed8d287d06f760d`, CC BY 4.0, tác giả Damir Sokolovsky; giữ credit của bản cài.
- Taste: <https://github.com/Leonxlnx/taste-skill>, commit `f6b76575f949707b4e3c37cd86cb44b0b98643e8`, MIT.
- Hallmark chưa cài. Không cần thêm skill thiết kế để thực hiện giao diện Ant Design hiện có.

Các skill nằm trong thư mục người dùng, không đưa tài nguyên của chúng vào bundle hoặc dependency Portal.
