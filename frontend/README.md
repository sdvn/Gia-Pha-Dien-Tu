# Frontend Gia Phả Điện Tử

Ứng dụng Next.js 16 App Router kết nối Supabase. Hướng dẫn đầy đủ về cài đặt, database và triển khai nằm tại [README cấp repository](../README.md).

## Chạy local

```bash
npm ci
cp .env.local.example .env.local
npm run dev
```

Yêu cầu Node.js 20.9 trở lên. Không commit `.env.local` hoặc service-role key.

## Kiểm tra trước khi push

```bash
npm run lint
npm run build
```
