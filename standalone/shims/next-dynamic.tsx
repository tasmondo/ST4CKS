/** `next/dynamic` for the standalone demo: React.lazy with the loading fallback. */
import { lazy, Suspense, type ComponentType } from "react";

export default function dynamic<P extends object>(loader: () => Promise<ComponentType<P> | { default: ComponentType<P> }>, opts: { loading?: () => React.ReactNode; ssr?: boolean } = {}) {
  const Lazy = lazy(async () => {
    const m = await loader();
    return "default" in m ? m : { default: m };
  });
  return function Dynamic(props: P) {
    return (
      <Suspense fallback={opts.loading?.() ?? null}>
        <Lazy {...props} />
      </Suspense>
    );
  };
}
