# Cập nhật web bằng Vite PWA React

Dùng `vite-plugin-pwa`, `workbox-window` và `useRegisterSW` từ `virtual:pwa-register/react` theo tài liệu React: https://vite-pwa-org.netlify.app/frameworks/react và auto-update: https://vite-pwa-org.netlify.app/guide/auto-update.

## Luồng hiện tại

1. Vite build `service-worker.js` từ `src/workers/app-update.worker.ts`; hash HTML/assets được inject vào worker để nội dung worker đổi khi release đổi.
2. Main app đăng ký worker với `immediate: true`. Plugin cấu hình `registerType: autoUpdate`; worker `skipWaiting` và `clients.claim`.
3. Khi worker mới kích hoạt, `onNeedReload` hiển thị thông báo qua `goeyToasterConfig` trong 3 giây khi trang đang hiện rồi tự reload. Nếu trang đang ở nền thì chờ quay lại mới thông báo và tính lại thời gian. Không cần người dùng đồng ý.
4. Kiểm tra ngay khi đăng ký worker xong. Khi quay lại tab, trang hiện lại từ bfcache, hoặc có mạng trở lại, gọi `registration.update()` để kiểm tra worker. Chặn kiểm tra chồng nhau; lỗi không ép reload và lần tương tác tiếp theo thử lại.

Không có SSE, EventSource, SharedWorker phiên bản, `app-version.json` hoặc timer polling. Không cần proxy route SSE. Không thể cam kết phát hiện deploy ngay tức thì ở tab đứng yên: service worker cần trình duyệt bắt đầu một lần kiểm tra. Những lần kiểm tra ở trên dựa trên sự kiện, không phải server push.

## Deploy

- HTTPS hoặc localhost; deploy đầy đủ HTML, worker và assets bằng release nhất quán. Giữ các asset hash cũ đủ lâu để phiên cũ hoàn tất tải; không xóa chúng giữa quá trình deploy.
- HTML và worker phải revalidate/no-store; assets hash được immutable. Express đã thiết lập; nếu host trực tiếp IIS/Nginx/CDN thì áp dụng tương đương và không rewrite worker thành HTML SPA.
- Build production mới bật cơ chế này. Dev/HMR không đăng ký worker.
- Bản chưa từng đăng ký worker cần mở/reload một lần; không thể thay code đã chạy ở browser chỉ bằng copy file server.
- Worker không có fetch handler, không cache API/auth/HTML và không cung cấp offline mode. VAT public giữ entry độc lập, không đăng ký update hook.

## Cache Storage

Chưa thêm Cache Storage: assets theo hash đã được cache HTTP immutable; ảnh sản phẩm là URL động từ máy chủ POS có thể khác origin. Endpoint ảnh hiện không bật ResponseCache nên vẫn theo chính sách no-store mặc định, không tự ý ghi đè chính sách này bằng cache ở worker. `workbox-precaching` phù hợp với tài nguyên tĩnh biết trước lúc build; đưa toàn bộ bundle vào precache sẽ tải thêm khi cài worker. Chỉ thêm cache ảnh lúc chạy nếu có yêu cầu ngoại tuyến hoặc số liệu cho thấy HTTP cache hiện tại chưa đáp ứng; khi đó cần giới hạn dung lượng, thời hạn và kiểm tra CORS của máy chủ ảnh.

Tên source `app-update.worker.ts` mô tả nhiệm vụ cập nhật ứng dụng. Hook build của Vite PWA chọn source này, còn URL đăng ký `/service-worker.js` giữ ổn định để các tab đang mở tiếp tục kiểm tra bản mới.

Khi `controllerchange` xảy ra hoặc trang trở lại từ nền, đối chiếu worker đang điều khiển để nhận cả thay đổi lúc iOS tạm ngừng trang. Lần cài worker đầu tiên không tự tải lại. Không có polling; trang ở nền vẫn phụ thuộc vòng đời trình duyệt.

## Tên cache

Cache ứng dụng dùng camelCase: `stockMaHhBc`, `stockMaKho`, `functionTree`, `userPermissionList:<sub>`, `tenantBranches`, `valuesVuViec`, `valuesLhkd`, `valuesNhanVien`, `printerConfig`, ... Tên hằng TypeScript vẫn UPPER_SNAKE_CASE để phân biệt với giá trị lưu trữ.

Danh mục lớn nằm trong IndexedDB `pos-reference-cache` / `catalogs` / `stockMaHhBc`; localStorage chỉ giữ marker revision. Key IDB cũ được chuyển bằng transaction; không serialize/base64 danh mục vào localStorage. DB `pos-audit` giữ nguyên. Các key cache localStorage cũ chuyển trước khi App/service được import; dữ liệu mới đã có được ưu tiên, lỗi ghi giữ bản cũ.

Credential `@POS-PORTAL:TOKEN@`, namespace `oidc.user:*` và các khóa điều phối đăng nhập không phải cache nghiệp vụ nên không đổi tên. VAT dùng `vatLinkSession` và migrate cache link cũ riêng, không kéo code auth/admin vào public entry.

## Appearance theo tài khoản

`appConfig` là cache duy nhất của cấu hình hiệu lực. Ba thuộc tính giao diện `themeMode`, `layout`, `language` lưu theo tài khoản trong database, tách khỏi cấu hình mặc định. Không có cấu hình riêng thì kế thừa mặc định; xóa cấu hình riêng sẽ trở lại mặc định ở lần tải cấu hình tiếp theo. Đăng xuất chỉ xóa cache cục bộ, không xóa dữ liệu đã lưu của người dùng.

`PUT /api/v1/app-config/appearance` cập nhật đúng người dùng trong phiên đã xác thực; client không truyền danh tính cho thao tác này. Trang quản trị dùng `tab=1` cho mặc định, `tab=2` cho giao diện người dùng, và các thao tác tìm/thêm/sửa/xóa qua `app-config/users/*` với quyền xem/sửa cấu hình được kiểm tra ở BE. Lưu mã tài khoản ổn định, tài khoản, họ tên, email và thông tin cập nhật, không dùng mã phiên làm khóa người dùng.

Cache gắn `userId` để bỏ phản hồi của tài khoản cũ, đồng bộ các tab trong cùng trình duyệt và cập nhật sau khi lưu thành công. Các lần đổi giao diện được gửi tuần tự; lỗi lưu sẽ báo cho người dùng và khôi phục cache đã xác nhận. Key `appPreferences` cũ được loại bỏ, không còn ghi dữ liệu giao diện chỉ ở localStorage.
