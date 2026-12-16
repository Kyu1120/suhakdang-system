import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { GraduationCap } from "lucide-react";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "수학당",
  description: "수학 학원 개인화 적응형 AI 관리 시스템 (선생님 전용)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="border-b border-slate-200 bg-white print:hidden">
          <nav className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
            <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
              <GraduationCap className="size-5 text-indigo-600" aria-hidden />
              수학당
            </Link>
            <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
              대시보드
            </Link>
            <Link href="/schedule" className="text-sm text-slate-600 hover:text-slate-900">
              시간표
            </Link>
            <Link href="/students" className="text-sm text-slate-600 hover:text-slate-900">
              학생 관리
            </Link>
            <Link href="/insights" className="text-sm text-slate-600 hover:text-slate-900">
              예측 정확도
            </Link>
            <Link href="/backup" className="ml-auto text-sm text-slate-500 hover:text-slate-900">
              백업
            </Link>
          </nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 print:max-w-none print:p-0">{children}</main>
      </body>
    </html>
  );
}
