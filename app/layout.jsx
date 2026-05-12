import './globals.css';

export const metadata = {
  title: 'A 股市场热力图',
  description: 'Next.js server API + UI 的 A 股市场热力图，支持实时行情、复盘、市场统计和截图。',
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
