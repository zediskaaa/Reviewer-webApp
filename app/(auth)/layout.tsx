import * as React from "react";
import { AuthDesktopLayout } from "@/components/auth/auth-desktop-layout";

export default function AuthRouteLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <AuthDesktopLayout>{children}</AuthDesktopLayout>;
}
