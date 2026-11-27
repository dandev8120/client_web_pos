# Cấu hình Database và IOptionsMonitor

## Các nguồn cấu hình

- Database / app.configurations / runtime: VAT, giới hạn/chu kỳ gửi email và đồng bộ biên nhận.
- Appsettings: kết nối dịch vụ, DB/Redis/OIDC/logging và khóa mã hóa nền. Giá trị Worker trong file chỉ dùng khởi tạo nếu DB còn thiếu; không ghi đè nhóm đã có trong DB.
- SMTP server/tài khoản/mật khẩu/mẫu thư tiếp tục quản lý ở Cấu hình email và đọc lại khi gửi.

Tab 3 giữ ba nhóm VAT, Gửi email, Đồng bộ biên nhận; không có UI quản lý luân chuyển khóa mã hóa.

## Cách nhận thay đổi không dùng trigger hoặc Refresher

Không có RuntimeSettingsRefresher hoặc tác vụ kiểm tra cấu hình định kỳ riêng. IOptionsMonitor không tự theo dõi DB; dữ liệu được đọc khi nghiệp vụ sử dụng cấu hình.

Worker tạo scope mới và gọi IRuntimeSettingsProvider.RefreshAsync ở đầu mỗi lượt xử lý. GetAsync đọc DB lần đầu trong scope và dùng lại kết quả trong cùng scope, kể cả khi monitor đã có snapshot từ lượt trước. Sau RefreshAsync, GetAsync dùng lại lần đọc đó, không truy vấn trùng. Luồng truy cập giữ nguyên base: RuntimeSettingsService → IUnitOfWork.AppConfig → AppConfigRepository → PortalWebClientDbContext. Repository đọc AsNoTracking bằng khóa chính runtime. Không lấy connection string riêng, không tạo NpgsqlConnection, không dùng SQL kiểm tra metadata, LISTEN/NOTIFY hoặc trigger.

Sau kiểm tra/giải mã, DatabaseRuntimeOptions cập nhật snapshot và phát change token cho nhóm có thay đổi. Native IOptionsMonitor.CurrentValue/OnChange nhận giá trị mới. Không đưa DbContext/UoW scoped vào singleton.

- Lưu qua API cập nhật monitor ngay trong instance lưu.
- Worker/instance khác hoặc sửa SQL trực tiếp: nhận ở lượt xử lý tiếp theo khi đọc DB. Không cần khởi động lại tiến trình.
- Nếu Worker đang chờ theo chu kỳ cũ, nó chờ hết khoảng đó rồi đọc cấu hình mới; đổi từ 60 phút xuống 1 phút không tự đánh thức tiến trình khác ngay khi lưu. OnChange chỉ đánh thức tác vụ cùng tiến trình khi monitor của tiến trình đó được cập nhật; không phải thông báo liên tiến trình.
- Worker đang xử lý hoàn tất việc đó, rồi refresh DB trước vòng tiếp. Không hủy hoặc chạy chồng tác vụ chỉ để áp dụng cấu hình.
- DB lỗi/cấu hình không hợp lệ: monitor giữ snapshot hợp lệ. Worker ghi lỗi, không bắt đầu việc của vòng đó và thử lại sau khoảng chờ lỗi hiện có.

Không cần restart sau mỗi lần đổi cấu hình DB. Việc triển khai binary mới một lần để cài tính năng vẫn cần thực hiện theo quy trình môi trường.

## Khởi tạo và cache

Dòng runtime cũ chỉ có VAT sẽ bổ sung các nhóm Worker còn thiếu một lần từ cấu hình triển khai, với version CAS. Sau khi tồn tại, DB là nguồn chính. Các trường cũ khác giữ để đối chiếu/export, không đưa vào DTO.

Redis chỉ là bản sao đã mã hóa từ lần lưu, không dùng làm nguồn đọc cấu hình động; snapshot runtime được cache trong monitor và làm mới từ DB. Lỗi ghi Redis không chặn monitor nhận dữ liệu DB đã lưu.

GET/PUT /api/v1/app-config/admin/runtime giữ IResult, phân quyền xem/thêm/sửa và 409 khi version thay đổi. Khóa ký không trả plaintext; để trống khi sửa giữ khóa cũ. VAT cấp/xác minh/gửi đều refresh DB trước khi chụp options. Hạn GUIDv7 và chữ ký giữ theo logic hiện có.

## Không có migration trigger

Đã gỡ 20261120180000_NotifyRuntimeSettingsChanges theo xác nhận người dùng rằng migration chưa được áp dụng. Không cần migration hoặc function/trigger cho cơ chế refresh này. Không chạy thao tác DDL trên DB.

Giữ SecretProtection:EncryptionKey như hiện tại trên API/Worker để đọc dữ liệu đã mã hóa. Nếu có dữ liệu k1 từ bản trước, bộ giải mã và dòng secretKeys vẫn cần giữ; không có endpoint sinh/đổi khóa.

## Kiểm thử

Có test chạy cùng một Worker thật qua hai lượt theo chu kỳ với nguồn giả lập scoped: đổi dữ liệu bên ngoài, không gọi API/thông báo thủ công, lượt kế nhận batch mới mà không khởi động lại Worker. Test dịch vụ kiểm tra scope mới đọc thay đổi DB trực tiếp, cùng scope dùng một lần đọc và RefreshAsync nạp lại khi cần. Các test OnChange cùng tiến trình vẫn kiểm tra thay đổi trong khi đang chạy, không hủy hoặc chạy chồng công việc.

Chưa chạy host API/Worker, SMTP hoặc truy vấn/ghi thay đổi lên Database người dùng trong kiểm thử. Cần TEST OK của người dùng trước khi dọn bản cũ và log của việc này.
