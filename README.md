# POS CENTER Portal

Ứng dụng quản lý bán lẻ của Biti's: tra cứu chứng từ, sản phẩm, tồn kho, báo cáo và quản trị hệ thống.

**Domain production:** [poscenter.bitisgroup.vn](https://poscenter.bitisgroup.vn)

React · TypeScript · Ant Design · Vite · Express · pnpm

## Bắt đầu

Yêu cầu Node.js `20.19+` thuộc nhánh 20 hoặc `22.12+`, cùng `pnpm@10.15.0`. Phiên bản thư viện được quản lý trong [package.json](package.json) và [pnpm-lock.yaml](pnpm-lock.yaml).

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Visual Studio builds this project with `pnpm build`; dependency restore is managed by pnpm, not the JavaScript SDK's automatic `npm install`. Run `pnpm install --frozen-lockfile` after changing dependencies.

Cấu hình môi trường phát triển trong `.env.development`. Dùng địa chỉ máy chủ in ra trong terminal; cấu hình hiện tại sử dụng cổng `44374`.

Nếu bật HTTPS, cung cấp chứng chỉ tại `HTTPS_PFX_PATH` và mật khẩu qua `HTTPS_PFX_PASSPHRASE`. Chứng chỉ riêng và mật khẩu thuộc cấu hình máy hoặc biến môi trường, không đưa vào kho mã nguồn.

## Chức năng

- **Bán hàng:** tìm chứng từ, xem chi tiết, hóa đơn, sản phẩm và tồn kho.
- **Báo cáo:** tổng hợp chứng từ, hóa đơn, thanh toán và mã giảm giá.
- **Hệ thống:** phân quyền chức năng, phạm vi dữ liệu, nhật ký, gửi thư và cấu hình ứng dụng.
- **Hóa đơn:** đăng ký hóa đơn công khai tại `/vat` và quản lý biểu mẫu trong Portal.
- **Giao diện chung:** tiếng Việt/tiếng Anh, giao diện sáng/tối, thông báo, tin nhắn và cấu hình máy in.

Khách hàng, khuyến mãi và trình tạo đơn hàng hiện có phần đang phát triển. Các trang `/library`, `/library/icons` và `/library/forms` chỉ có trong môi trường phát triển.

## Cấu trúc mã nguồn

```text
src/
├── api/                     # Kết nối HTTP, nhóm đường dẫn và xử lý kết quả
│   ├── groups/
│   ├── apiClient.ts
│   ├── httpClient.ts
│   └── endpoints.ts
├── app/
│   ├── guards/              # Kiểm tra đăng nhập và xử lý lỗi
│   ├── providers/           # Đăng nhập, giao diện và khởi tạo phiên
│   ├── routes/              # Định tuyến trang
│   └── App.tsx              # Ghép ứng dụng Portal
├── components/
│   ├── common/
│   ├── dialogs/
│   ├── feedback/
│   ├── forms/
│   └── tables/              # SmartTable và các phần dùng chung cho bảng
├── features/                # Trang, thành phần và hook theo chức năng
├── services/                # Điều phối nghiệp vụ, gọi API và bộ nhớ đệm
├── types/                   # Kiểu dữ liệu, dữ liệu gửi đi và nhận về
├── utils/                   # Hàm xử lý và chuyển đổi dùng lại
├── constants/               # Mã chức năng và hằng số
├── hooks/                   # Hook dùng chung
├── layouts/                 # Khung trang và điều hướng
├── seed/                    # Dữ liệu mẫu theo chức năng
├── i18n/                    # Khởi tạo ngôn ngữ và bản dịch
├── workers/                 # Xử lý nhật ký và cập nhật ứng dụng
├── generated/               # Thông tin phiên bản được tạo tự động
├── vat-invoice-portal/      # Ứng dụng đăng ký hóa đơn công khai
├── index.css
└── main.tsx

server/
├── config/                  # Nạp cấu hình môi trường
├── middleware/              # Bảo mật và thông tin yêu cầu
├── printing/                # Kết nối máy in mạng
├── proxy/                   # Chuyển tiếp yêu cầu
└── printerAuthorization.ts

static/                      # Ảnh và phông chữ gốc
docs/                        # Tài liệu phát triển
scripts/                     # Tác vụ hỗ trợ build
app.ts                       # Cấu hình ứng dụng Express dùng chung
server.ts                    # Khởi động HTTP/HTTPS và Vite khi phát triển
index.html                   # Mẫu HTML gốc của Portal
vat.html                     # Mẫu HTML gốc của trang hóa đơn công khai
metadata.json                # Tên ứng dụng, mô tả và thông tin thương hiệu
```

Mỗi chức năng trong `features/` giữ phần giao diện và hook liên quan. Dịch vụ, kiểu dữ liệu, dữ liệu mẫu và hàm dùng chung đặt tại `services/`, `types/`, `seed/`, `utils/`; không lặp các tầng này trong từng chức năng.

Luồng gọi dữ liệu:

```text
Trang / thành phần giao diện
  → services/<tên dịch vụ>
  → api/endpoints.ts
  → api/groups/<nhóm API>
  → ApiClient / httpClient
  → Máy chủ nghiệp vụ
```

Trang công khai dùng `services/vatInvoicePortalApi.ts` và `services/vatInvoicePortalService.ts` riêng, không khởi tạo phiên đăng nhập hay nhật ký của Portal.

## Môi trường và cấu hình

Dự án duy trì hai môi trường:

- `.env.development`: phát triển trên máy cá nhân.
- `.env.production`: build và chạy production.

`server/config/environment.ts` nạp tệp theo `NODE_ENV`. Biến được cấp từ môi trường triển khai được ưu tiên. `server.ts` mặc định chạy development; lệnh `pnpm start` đặt production.

Các biến bắt đầu bằng `VITE_` được đưa vào trình duyệt lúc build. Thay đổi chúng cần build lại. Biến máy chủ được đọc khi tiến trình Node khởi động. Không đặt mật khẩu, khóa riêng hoặc bí mật dịch vụ trong `VITE_*`.

Các nhóm cấu hình chính:

- **Kết nối POS Portal:** `VITE_POS_PORTAL_API_URL` và `VITE_POS_PORTAL_TIMEOUT`; địa chỉ dự phòng chỉ phía máy chủ là `POS_PORTAL_API_URL`. Tùy chọn `POS_PORTAL_API_ALLOW_SELF_SIGNED` chỉ dành cho phát triển với API HTTPS cục bộ. Địa chỉ gốc không thêm đuôi `/api`.
- **Đăng nhập:** `VITE_OIDC_AUTHORITY`, `VITE_OIDC_CLIENT_ID`, `VITE_OIDC_SCOPE`, `VITE_OIDC_RESPONSE_TYPE` và các đường dẫn quay lại sau đăng nhập/đăng xuất.
- **Máy chủ web:** `PORT`, `HTTPS_ENABLED`, `HTTPS_PFX_PATH`, `HTTPS_PFX_PASSPHRASE`.
- **Phát triển:** `VITE_DEV_HMR_ENABLED` bật hoặc tắt cập nhật nóng.
- **DevTools:** `VITE_DEVTOOLS_BLOCK_ENABLED=true` bật cơ chế cản trở kiểm tra trên trình duyệt; `false` cho phép kiểm tra. Nhật ký vẫn được ghi. Cần build lại sau khi đổi; thao tác chọn, sao chép và dán vẫn được giữ.

Khi trình duyệt dùng `/api/...` cùng domain, Express chuyển tiếp tới địa chỉ nghiệp vụ đã cấu hình. `POS_PORTAL_API_URL` là địa chỉ dự phòng phía máy chủ khi không có `VITE_POS_PORTAL_API_URL`. Cần cấp các địa chỉ dịch vụ nhất quán cho cả lúc build và lúc chạy.

## Production: poscenter.bitisgroup.vn

Domain của Portal là **`https://poscenter.bitisgroup.vn`**. Đây là địa chỉ giao diện; địa chỉ máy chủ nghiệp vụ được cấu hình riêng.

Cấu hình origin và đường dẫn đăng nhập theo domain này:

```dotenv
NODE_ENV=production
VITE_APP_ORIGIN=https://poscenter.bitisgroup.vn
VITE_OIDC_CALLBACK_PATH=/signin-oidc
VITE_OIDC_SIGNOUT_CALLBACK_PATH=/signout-callback-oidc
VITE_OIDC_REDIRECT_URI=https://poscenter.bitisgroup.vn/signin-oidc
VITE_OIDC_POST_LOGOUT_REDIRECT_URI=https://poscenter.bitisgroup.vn/signout-callback-oidc
VITE_DEVTOOLS_BLOCK_ENABLED=true
```

Trên máy chủ đăng nhập, đăng ký các địa chỉ quay lại được sử dụng:

- Đăng nhập: `https://poscenter.bitisgroup.vn/signin-oidc`.
- Đăng xuất: `https://poscenter.bitisgroup.vn/signout-callback-oidc`.
- Gia hạn phiên: `https://poscenter.bitisgroup.vn/signin-silent-oidc`.

Máy chủ nghiệp vụ cần cho phép origin `https://poscenter.bitisgroup.vn` khi trình duyệt gọi trực tiếp khác domain. Cấu hình máy chủ web cũng cần cho phép kết nối tới đúng các dịch vụ đã chọn. Không dùng địa chỉ tạm hoặc `localhost` làm địa chỉ dịch vụ production.

Luồng đăng nhập ưu tiên origin đang mở trên trình duyệt. Việc này không thay thế bước đăng ký địa chỉ quay lại với máy chủ đăng nhập. Sau triển khai, bắt đầu lần đăng nhập mới; không dùng lại đường dẫn chứa mã đăng nhập cũ.

## Build và triển khai

```bash
pnpm typecheck
pnpm build
pnpm start
```

`predev` và `prebuild` tự tạo thông tin tại `src/generated/version.ts`. Không sửa thủ công tệp này để thay số bản build.

Kết quả build:

- `public/`: HTML đã xử lý, tài nguyên trình duyệt, ảnh, phông chữ và bộ cập nhật ứng dụng.
- `build/server.cjs`: máy chủ Node đã đóng gói.
- `build/server.cjs.map`: bản đồ mã nguồn của máy chủ để chẩn đoán, không phục vụ như tài nguyên công khai.

`index.html` và `vat.html` ở thư mục gốc là hai mẫu nguồn. Vite điền thông tin từ `metadata.json` và sinh bản triển khai vào `public/`. Sửa mẫu nguồn, không sửa bản sinh ra. `static/` giữ ảnh và phông chữ gốc; URL vẫn là `/images/...` và `/fonts/...`.

`public/`, `build/`, `dist/`, `node_modules/`, tệp chứng chỉ và kết quả phân tích cục bộ không được đưa lên SVN/Git. `pnpm clean` xóa đầu ra build (`public/`, `dist/`, `build/`) và báo cáo coverage cũ (`coverage/`); cần build lại trước khi chạy production.

### Node và Docker

Chạy từ thư mục chứa `package.json`. [Dockerfile](Dockerfile) build cả giao diện và máy chủ; container dùng cổng `3000`, nhận cấu hình qua biến môi trường của nơi triển khai.

```bash
docker build -t poscenter-portal .
```

Khi dùng Nginx hoặc cổng trung gian, chuyển tiếp toàn bộ website tới ứng dụng Node, gồm `/vat`, các đường dẫn đăng nhập, `/oidc-proxy` và `/api`. TLS có thể kết thúc tại cổng trung gian; khi đó Node chạy HTTP phía trong. Máy chủ cần kết nối được các dịch vụ nghiệp vụ và máy in nội bộ nếu sử dụng in mạng.

### Vercel

Dùng chế độ Express với thư mục gốc chứa `package.json` và điểm vào `app.ts`. Xóa thiết lập Vite hoặc thư mục đầu ra `dist` cũ trên dự án triển khai. Website được phục vụ từ ứng dụng Express sau khi build.

Dự án không duy trì `vercel.json`, `scripts/build.mjs` hay tệp cấu hình môi trường được sinh tự động. Cùng một ứng dụng Node xử lý định tuyến ở các môi trường; tên miền, TLS và cổng được cấu hình tại nơi triển khai.

Trong Build & Development Settings, dùng Install Command `pnpm install --frozen-lockfile` và Build Command `pnpm run build` theo phiên bản pnpm trong `package.json`.

Nếu runner cấp biến `npm_config_cache_dir` hoặc `NPM_CONFIG_CACHE_DIR` khiến npm báo `Unknown env config "cache-dir"`, bỏ riêng biến không được npm hỗ trợ khỏi môi trường của hai lệnh triển khai:

```sh
# Install Command
env -u npm_config_cache_dir -u NPM_CONFIG_CACHE_DIR pnpm install --frozen-lockfile

# Build Command
env -u npm_config_cache_dir -u NPM_CONFIG_CACHE_DIR pnpm run build
```

Đây là các lệnh cho môi trường Linux của Vercel. Biến cache hợp lệ của npm là `npm_config_cache`; không cần sửa cấu hình cache trên máy phát triển.

## Quy ước phát triển

- Trang mới đặt tại `features/<chức năng>/pages`; thành phần riêng và hook đặt cạnh trang trong chức năng đó.
- Khai báo dữ liệu gửi đi/nhận về trong `types/`, đường dẫn và phương thức gọi trong `api/groups/`, điều phối trong `services/`.
- Dùng `@/` khi nhập mã giữa các thư mục. Các phần chạy trực tiếp trên Node giữ đuôi nhập `.js` theo cấu hình đóng gói hiện tại.
- Dùng Ant Design và cấu hình giao diện chung. Các bảng sử dụng SmartTable; từng trang cung cấp hành động nghiệp vụ.
- Bản dịch Portal nằm tại `src/i18n/locales/en.ts` và `vi.ts`; trang hóa đơn công khai có `src/vat-invoice-portal/i18n.ts` riêng.
- Tái sử dụng `utils/clipboard.ts`, `utils/fileDownload.ts`, dịch vụ và kiểu dữ liệu sẵn có. Giữ đúng dữ liệu, tên tệp và quyền chức năng.
- Quyền hiển thị lấy từ hệ thống phân quyền. Kiểm tra trên giao diện không thay thế kiểm tra quyền ở máy chủ.
- Giữ trạng thái tải, không có dữ liệu, lỗi và quyền truy cập khi thêm chức năng hoặc chuyển mã nguồn.

Chi tiết tại [kiến trúc mã nguồn](docs/architecture.md), [cấu hình nghiệp vụ](docs/runtime-settings.md), [cập nhật ứng dụng](docs/web-updates.md) và [quy ước giao diện](docs/design-and-quality.md).

## Kiểm tra mã nguồn

```bash
pnpm typecheck
pnpm lint
pnpm sonar
```

`typecheck` và `lint` hiện cùng chạy TypeScript với kiểm tra nghiêm ngặt; không cần chạy lặp cả hai cho cùng thay đổi. Build lại khi đổi đường dẫn nhập, tài nguyên, định tuyến, worker hoặc cấu hình đóng gói.

Sonar đọc [sonar-project.properties](sonar-project.properties). Cần máy chủ SonarQube đang hoạt động và cấp `SONAR_TOKEN` qua môi trường chạy, không ghi token vào tệp dự án. Có thể cấp `SONAR_HOST_URL` để chọn máy chủ phù hợp.

Phạm vi quét gồm `src/`, `server/`, `app.ts`, `server.ts`, `vite.config.ts`, `scripts/`, `index.html` và `vat.html`. Dữ liệu mẫu, mã sinh tự động, mã nén và các phần Coming Soon được loại theo cấu hình hiện có.

Sonar hỗ trợ tìm lỗi, vấn đề bảo mật, mã khó bảo trì và trùng lặp. Kết quả phụ thuộc bộ quy tắc đang bật; cần kiểm tra thêm luồng sử dụng và giao diện. Chỉ số kiểm thử phải lấy từ báo cáo kiểm thử, không được suy ra từ việc build thành công.

## Xử lý sự cố

- **Không mở được máy chủ phát triển:** kiểm tra `PORT`, chứng chỉ và mật khẩu HTTPS.
- **Không đăng nhập được:** kiểm tra máy chủ đăng nhập, mã ứng dụng, quyền truy cập và địa chỉ quay lại đã đăng ký.
- **Làm mới trang bị 404:** kiểm tra nơi triển khai có chuyển yêu cầu về ứng dụng Express thay vì chỉ phục vụ tệp tĩnh.
- **Không gọi được nghiệp vụ:** kiểm tra kết nối máy chủ, địa chỉ lúc build/lúc chạy, cấu hình kết nối trình duyệt và CORS của máy chủ nghiệp vụ.
- **Trang hoặc nút bị ẩn:** kiểm tra cây chức năng, quyền tài khoản và phạm vi dữ liệu; không sửa quyền trong bộ nhớ trình duyệt để xử lý.
- **Chưa nhận bản cập nhật:** kiểm tra phiên bản triển khai, kết nối và bộ cập nhật ứng dụng; xem [tài liệu cập nhật](docs/web-updates.md).

Mã trình duyệt production được thu gọn, đặt tên tài nguyên theo hàm băm và không phát hành bản đồ mã nguồn công khai. Cơ chế DevTools và làm rối mã chỉ làm tăng công sức kiểm tra; bảo vệ dữ liệu, quyền truy cập và bí mật dịch vụ thuộc máy chủ.
