import { initials } from "@/lib/client-meta";

export function ClientAvatar({ name, color, logoUrl, size = 40 }: { name: string; color: string; logoUrl?: string | null; size?: number }) {
  if (logoUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt={name} width={size} height={size} className="shrink-0 rounded-xl bg-white object-contain ring-1 ring-black/5" style={{ width: size, height: size }} />;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-xl font-semibold text-white shadow-sm"
      style={{ width: size, height: size, background: `linear-gradient(135deg, ${color}, ${color}cc)`, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}
