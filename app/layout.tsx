import "./style.css";
import { cookies } from "next/headers";
export const metadata = {
  metadataBase: new URL(process.env.WATCH_ZONE_PUBLIC_ORIGIN||'http://localhost:3000'),
  title: {
    default: "Watch Zone — The Watch Edit",
    template: "%s | Watch Zone",
  },
  description:
    "Explore the Watch Zone collection of automatic, dress, field and chronograph watches in Bangladesh.",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const c = await cookies();
  return (
    <html lang={c.get("wz_lang")?.value === "bn" ? "bn" : "en"}>
      <body>{children}</body>
    </html>
  );
}
