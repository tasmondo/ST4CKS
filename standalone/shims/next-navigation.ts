/** `next/navigation` for the standalone demo (only what the shared components use). */
import { parseHash, routePath, useHash, pathToHash } from "../routes";

export function usePathname(): string {
  return routePath(parseHash(useHash()));
}
export function useRouter() {
  const go = (href: string) => {
    const t = pathToHash(href);
    if (t) window.location.hash = t.hash;
  };
  return { push: go, replace: go, refresh() {}, back: () => history.back(), forward: () => history.forward(), prefetch() {} };
}
export function notFound(): never {
  throw new Error("not found");
}
