/** `next/link` for the standalone demo: a plain anchor with a hash href. */
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { pathToHash, setPendingFragment } from "../routes";

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string | { pathname?: string }; prefetch?: boolean; replace?: boolean; scroll?: boolean };

const Link = forwardRef<HTMLAnchorElement, Props>(function Link({ href, prefetch: _p, replace: _r, scroll: _s, onClick, ...rest }, ref) {
  const raw = typeof href === "string" ? href : (href.pathname ?? "/");
  const target = pathToHash(raw);
  if (!target) return <a ref={ref} href={raw} target="_blank" rel="noreferrer" onClick={onClick} {...rest} />;
  return (
    <a
      ref={ref}
      href={`#${target.hash}`}
      onClick={(e) => {
        onClick?.(e);
        setPendingFragment(target.fragment);
        if (window.location.hash === `#${target.hash}`) {
          // Same view: still honour the fragment.
          e.preventDefault();
          window.dispatchEvent(new HashChangeEvent("hashchange"));
        }
      }}
      {...rest}
    />
  );
});
export default Link;
