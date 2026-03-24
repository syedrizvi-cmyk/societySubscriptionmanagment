import "./globals.css";
import MainLayout from "../components/layout/MainLayout";

export const metadata = {
  title: "Society Subscription",
  description: "Society Subscription Management"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
