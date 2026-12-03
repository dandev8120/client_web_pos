# Đơn hàng

Tra cứu chứng từ, kiểm tra thanh toán, xem hóa đơn VAT và đồng bộ dữ liệu đơn hàng.

## Mở danh sách đơn hàng

1. Đăng nhập Portal bằng tài khoản được cấp.
2. Chọn **Bán hàng → Đơn hàng**.
3. Mở phần **Tìm kiếm** và nhập điều kiện cần tra cứu.

Các nút, cột và dữ liệu hiển thị phụ thuộc quyền của tài khoản. Không thấy một chức năng thì liên hệ người quản trị để kiểm tra quyền; không cần đăng nhập lại bằng tài khoản khác.

## Tìm kiếm chứng từ

1. Chọn **Mã cửa hàng**. Có thể chọn nhiều giá trị nếu tài khoản được phép.
2. Nhập **Số chứng từ** nếu đã biết mã. Giữ nguyên các số 0 ở đầu mã và nhấn **Enter** để xác nhận giá trị trong ô chọn.
3. Chọn **Khoảng thời gian**. Có thể dùng gợi ý **Hôm nay**, **Hôm qua**, **7 ngày** hoặc tự chọn ngày bắt đầu và kết thúc.
4. Nếu cần, chọn nhân viên hoặc mở tìm kiếm nâng cao để lọc thêm theo hàng hóa, barcode và thông tin nghiệp vụ.
5. Bấm **Tìm kiếm** và chờ danh sách trả về.

**Đặt lại** đưa các ô lọc về mặc định. **Làm mới** tải lại danh sách theo điều kiện đang dùng. Có thể kết hợp nhiều điều kiện để thu hẹp kết quả; phạm vi được cấp vẫn được áp dụng.

### Khi không có kết quả

- Kiểm tra cửa hàng, số chứng từ và khoảng thời gian trước.
- Thử bỏ bớt điều kiện tìm kiếm nâng cao.
- Kiểm tra tài khoản có được xem dữ liệu cửa hàng đó hay không.
- Nếu có thông báo lỗi kết nối, chờ máy chủ hoạt động rồi thử lại; lỗi kết nối không có nghĩa là chứng từ đã bị xóa.

## Đọc danh sách

- **Cửa hàng/Chứng từ**: ghép mã cửa hàng và số chứng từ, ví dụ `1101/0001K7PN1281126`. Bấm vào giá trị để mở chi tiết.
- **Số hóa đơn**: bấm vào số hóa đơn để mở bản xem VAT. Biểu tượng bên cạnh thể hiện thông tin VAT; đưa chuột vào để xem nội dung.
- **Giao dịch/Thanh toán**: xem hình thức thanh toán, mã giao dịch và trạng thái. Đưa chuột vào biểu tượng hoặc thẻ để xem đầy đủ nội dung.
- **Khách hàng**, **Nhân viên**: nhận diện người mua và người xử lý chứng từ.
- **Lượng hàng**, **Chiết khấu**, **Thực thu**: đối chiếu số lượng và giá trị.
- **Giờ chứng từ**: thể hiện thời gian cùng thẻ của ca; đưa chuột vào để xem tên ca.
- **Trạng thái**: phân biệt trạng thái đồng bộ SAP và trạng thái của đơn hàng.

Biểu tượng sao chép bên cạnh một giá trị giúp chép đúng giá trị đó. Thông báo **Đã sao chép** kèm dữ liệu vừa chép để kiểm tra trước khi dán.

### Điều chỉnh bảng

- Bấm **Cột** để chọn các cột muốn hiển thị.
- Kéo mép tiêu đề cột để thay đổi độ rộng; bấm đúp mép cột để căn theo nội dung đang hiển thị.
- Dùng ô tìm kiếm và bộ lọc ở cột khi cần tra nhanh trong bảng.
- Trên màn hình nhỏ, cuộn ngang hoặc mở phần mở rộng của dòng nếu có. Các thao tác của dòng nằm trong nút **…**.
- Chuyển trang hoặc thay số dòng mỗi trang bằng phần phân trang bên dưới.

## Xem chi tiết

1. Bấm **Cửa hàng/Chứng từ** hoặc chọn **… → Xem chi tiết**.
2. Đối chiếu thông tin chứng từ, người mua, thông tin xuất hóa đơn, danh sách hàng và các khoản thanh toán.
3. Mở hoặc thu từng khối thông tin khi cần.
4. Dùng nút quay lại của trình duyệt để trở về danh sách.

**Số HĐ xuất** và **Số HĐ nhập (gốc)** mở hóa đơn tương ứng khi chứng từ có đủ thông tin. Trong khi tải, giá trị được bấm có biểu tượng chờ; đợi kết quả trước khi bấm lại.

### Xem tồn kho từ đơn hàng

1. Trong danh sách chi tiết mặt hàng, bấm **Mã hàng/SKU** hoặc **Barcode**.
2. Chờ bảng chi tiết tồn kho mở từ bên phải.
3. Kiểm tra mã hàng, barcode và các thông tin tồn kho trong bảng chi tiết.
4. Đóng bảng chi tiết để tiếp tục xem đơn hàng.

Tra cứu nhanh từ chi tiết đơn hàng hiện sử dụng kho **3000**. Để xem kho khác, mở trang [Sản phẩm](/docs/products).

## Xem hóa đơn VAT

1. Bấm số hóa đơn trong danh sách, **Số HĐ xuất/Số HĐ nhập (gốc)** trong chi tiết, hoặc nút **Hóa đơn VAT**.
2. Chờ bản xem PDF xuất hiện.
3. Kiểm tra đúng cửa hàng, chứng từ và nội dung hóa đơn.
4. Dùng nút tải trong bản xem nếu cần lưu file. Việc mở bản xem không tự tải file về máy.

**Mở cổng VAT** là thao tác riêng để mở trang thông tin xuất hóa đơn. Thao tác này không thay thế bản xem PDF và có thể chỉ xuất hiện khi tài khoản đủ quyền.

## In chứng từ

1. Chọn **In** trong chi tiết hoặc thao tác in ở dòng.
2. Chọn mẫu **Nhiệt K80** hoặc **VAT A4** theo nhu cầu.
3. Xem trước nội dung; kiểm tra máy in và thiết lập trước khi in.
4. Chọn **PDF** nếu muốn lưu bản in, hoặc **In nhanh** khi máy in đã được cấu hình.

Trên điện thoại, nên xoay ngang khi cần đọc nhiều cột. Việc in hoặc lưu PDF còn tùy trình duyệt và thiết bị đang dùng.

## Đồng bộ chứng từ hoặc SAP

1. Tìm đúng dòng cần xử lý.
2. Bấm **… → Đồng bộ chứng từ** hoặc **Đồng bộ SAP**.
3. Chờ thao tác hoàn tất. Hệ thống thông báo **Đã đồng bộ chứng từ** hoặc **Đã đồng bộ SAP** tương ứng.
4. Kiểm tra lại dòng vừa xử lý; hệ thống cập nhật dòng đó, giữ nguyên các dòng khác và vị trí đang xem.

Không bấm liên tục khi biểu tượng đang chờ. Hai thao tác hiện dùng chung bước lấy lại dữ liệu chứng từ; cần đối chiếu trạng thái sau khi hoàn tất, không chỉ dựa vào màu thông báo.

## Xuất và sao chép dữ liệu

- **Xuất dữ liệu** của bảng sử dụng các cột đang hiển thị và thứ tự đang xem. Chọn định dạng được cung cấp như Excel hoặc CSV.
- Khi đánh dấu các dòng, kiểm tra số mục đã chọn trước khi xuất.
- **Sao chép dòng** trong nút **…** chép thông tin của riêng dòng đó; biểu tượng sao chép cạnh mã chỉ chép giá trị tương ứng.

Xuất ở bảng không đồng nghĩa với lấy toàn bộ kết quả của mọi trang từ máy chủ. Muốn đổi tập dữ liệu xuất, điều chỉnh bộ lọc, số dòng và lựa chọn trong bảng trước.

## Xem thống kê

Khối **Thống kê đơn hàng** mặc định thu gọn. Mở khối này khi cần xem tổng đơn, doanh thu, hàng hóa và chiết khấu; hệ thống chỉ bắt đầu tính thống kê khi được mở.

## Các tình huống thường gặp

- **Không thấy nút hoặc cột**: kiểm tra quyền được cấp và lựa chọn trong **Cột**.
- **Hóa đơn không mở được**: kiểm tra chứng từ có số hóa đơn và dữ liệu liên quan; ghi lại cửa hàng/số chứng từ cùng thông báo lỗi để hỗ trợ kiểm tra.
- **Trạng thái chưa đổi sau đồng bộ**: chờ thao tác kết thúc, đối chiếu lại dữ liệu nguồn hoặc thử **Làm mới**.
- **Không có quyền**: gửi tên thao tác và mã chứng từ cho người quản trị. Không sửa dữ liệu quyền lưu trong trình duyệt.
- **Mất kết nối**: giữ nguyên điều kiện tìm kiếm, kiểm tra mạng và thử lại sau. Không tạo thao tác lặp để bù cho một yêu cầu đang chờ.
