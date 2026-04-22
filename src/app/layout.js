import "./globals.css";

export const metadata = {
  title: "aws-vector-demo",
  description: "Amazon S3 Vectors と Bedrock の Next.js デモ",
};

export default function RootLayout({ children }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
