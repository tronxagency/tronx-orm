/** Pure rule used by the credentials authorize step: may this client login sign in on `portal`? */
export function clientMayUsePortal(
  own: { slug: string; status: string } | null | undefined,
  group: { slug: string; status: string } | null | undefined,
  portal: string,
) {
  if (!portal) return true; // generic /login
  const effective = group ?? own;
  if (!effective || effective.status === "DISABLED") return false;
  return effective.slug === portal || own?.slug === portal;
}
