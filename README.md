# File Converter

Chuyển đổi và nén ảnh, âm thanh, video trên Windows. Electron + FFmpeg (gói sẵn qua `ffmpeg-static`) + `heic-convert` cho ảnh HEIC.

## Chạy thử
```powershell
npm install
npm start
```

## Định dạng hiện có
**Do app tự xử lý (FFmpeg đóng gói sẵn):**
- Hình ảnh: PNG, JPG, WEBP, AVIF, BMP, TIFF, ICO, GIF, TGA, PCX, JP2, PPM (đọc thêm HEIC/HEIF)
- Âm thanh: MP3, WAV, OGG, OPUS, M4A, FLAC, AAC, AIFF, WMA, AC3, MP2, AMR, MKA
- Video: MP4, WEBM, MOV, AVI, MKV, WMV, FLV, MPEG, 3GP, M4V, TS, OGV, SWF (video sang âm thanh hoặc GIF cũng được)

**Cần cài thêm công cụ miễn phí (app tự dò, cài xong dùng được ngay, không cần mở lại app):**
- Tài liệu, cần [LibreOffice](https://www.libreoffice.org/download/download-libreoffice/): DOC, DOCX, ODT, RTF, TXT, HTML, PDF. Ngoài ra ảnh (PNG, JPG, BMP, TIFF, GIF, WEBP) sang PDF.
- EBook, cần [Calibre](https://calibre-ebook.com/download_windows): EPUB, MOBI, AZW3, FB2, PDB, LRF, RB, SNB, TCR. Từ ebook còn chuyển được sang PDF, DOCX, TXT, RTF; từ PDF sang ebook, TXT, DOCX, RTF (chất lượng PDF sang văn bản tùy file).
- Vector, CAD: đang hiện "Sắp có" (giai đoạn 3).

Muốn thêm định dạng: sửa `converters.js` (danh sách `GROUPS`, bảng `*_ARGS` và hàm `routeTable`).

## Dọn danh sách
Trên danh sách có thanh công cụ: **Xóa file đã xong**, **Xóa tất cả** (hỏi lại nếu còn file chưa chuyển xong; chỉ xóa khỏi danh sách, không xóa file trên máy), và ô tích **Tự xóa file đã xong khi thêm file mới** (app nhớ lựa chọn này).

## Nén ảnh (ngay trong bước chuyển đổi)
Mỗi dòng có nút **Nén**: bật nén, chỉnh chất lượng (30-95%) và giới hạn cạnh dài, hoặc tích "Áp dụng cho tất cả ảnh". Chỉ dùng được khi nguồn là ảnh và đích là JPG, PNG hoặc WEBP (muốn chỉ nén thì chọn lại cùng định dạng). Ảnh nén có hậu tố `-nen`, không ghi đè ảnh gốc, bị xóa EXIF. PNG dưới 95% sẽ giảm số màu (giữ nền trong suốt).

## Bộ nhận diện
- `brand/brand-guidelines.html`: hướng dẫn thương hiệu (mở bằng trình duyệt).
- `brand/logo/*.svg`: mark, logo ngang, biểu tượng ứng dụng. `brand/png/*`: PNG 16 đến 1024. `brand/icon.ico`: biểu tượng Windows.
- `brand/colors.json`, `brand/tokens.css`: mã màu (cam logo #EB4300, vàng logo #F8BD00, cam hành động #C93A00).
- Font Inter (giấy phép SIL OFL) đã đóng gói trong `renderer/fonts`.
- Đổi tên app: sửa `productName` trong `package.json`, chữ trong `renderer/index.html`, và `NAME` trong script tạo logo ngang nếu cần dựng lại.

## Đóng gói bộ cài
```powershell
npm run dist
```
Ra thư mục `dist/` (bộ cài NSIS có ảnh sidebar và header theo thương hiệu).

## Cập nhật online qua GitHub

App kiểm tra bản mới trên GitHub Releases khi mở (sau vài giây) và khi bấm "Kiểm tra cập nhật". Có bản mới thì hiện thanh vàng ở đầu cửa sổ: **Cập nhật ngay** (tải), rồi **Khởi động lại để cập nhật**. Nếu bỏ qua, bản đã tải sẽ tự cài khi thoát app. Chỉ hoạt động với app đã cài từ bộ cài `.exe`, không hoạt động khi chạy `npm start`.

### Thiết lập một lần
1. Tạo repo **public** trên GitHub, ví dụ `file-converter` (bản phát hành phải công khai thì app mới tải được mà không cần token).
2. Mở `package.json`, đổi `"repository": "github:YOUR_USERNAME/file-converter"` thành tên người dùng và repo của bạn.
3. Đẩy code lên:
```powershell
git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/file-converter.git
git push -u origin main
```
4. Trên GitHub: Settings > Actions > General > Workflow permissions, chọn **Read and write permissions**.

### Phát hành mỗi phiên bản mới
Cách 1, tự động bằng GitHub Actions (đã có sẵn `.github/workflows/release.yml`):
```powershell
npm version patch          # 0.1.0 -> 0.1.1, tự tạo tag v0.1.1 (dùng minor/major nếu cần)
git push --follow-tags
```
GitHub sẽ tự build bộ cài trên Windows và tạo bản phát hành kèm `latest.yml`. Chờ vài phút là máy đã cài app sẽ thấy cập nhật.

Cách 2, build ngay trên máy bạn:
```powershell
$env:GH_TOKEN = "ghp_xxx"   # token cá nhân, quyền repo
npm run release
```

### Lưu ý
- Số phiên bản trong `package.json` phải tăng mỗi lần phát hành, nếu không app không nhận ra bản mới.
- Chưa ký số (code signing) nên Windows SmartScreen có thể cảnh báo khi cài lần đầu; cập nhật tự động vẫn chạy bình thường.
- Không đổi `appId` trong `package.json` sau khi đã phát hành, vì sẽ làm hỏng đường cập nhật.

## Lưu ý khác
- Ảnh trong suốt sang JPG sẽ có nền đen. GIF động sang PNG/JPG chỉ lấy khung hình đầu.
- Tài liệu .doc cũ không chuyển thẳng sang ebook được (Calibre không đọc .doc): hãy chuyển sang DOCX trước.
- Xuất PDF từ ebook bằng Calibre cần máy có Calibre cài đầy đủ (không chạy được khi dùng quyền admin trên Linux).
