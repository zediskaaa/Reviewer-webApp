import { AppShell } from "@/components/layout/app-shell";
import { CatalogProvider } from "@/components/providers/catalog-provider";

export default function StudyLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <CatalogProvider>
      <AppShell>{children}</AppShell>
    </CatalogProvider>
  );
}
