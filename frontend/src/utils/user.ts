export function getUserInitials(name: string): string {
  const primary = name.split(",")[0]?.trim() || name.trim();
  const parts = primary.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
