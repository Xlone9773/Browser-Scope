import React, { lazy } from "react";

export function lazyWithRetry<
  T extends React.ComponentType<React.ComponentProps<T>>,
>(
  importFn: () => Promise<{ default: T }>,
  retries = 2,
  delay = 400,
): React.ComponentType<React.ComponentProps<T>> {
  let cachedLazy: React.LazyExoticComponent<T> | null = null;

  const createLazyComponent = (): React.LazyExoticComponent<T> =>
    lazy(async (): Promise<{ default: T }> => {
      let lastError: unknown;
      for (let attempt = 0; attempt <= retries; attempt += 1) {
        try {
          return await importFn();
        } catch (err: unknown) {
          lastError = err;
          if (attempt < retries) {
            await new Promise((resolve) =>
              setTimeout(resolve, delay * (attempt + 1)),
            );
          }
        }
      }
      // Clear poisoned React.lazy cache so subsequent ErrorBoundary retries re-fetch.
      cachedLazy = null;
      throw lastError;
    });

  const LazyWrapper: React.FC<React.ComponentProps<T>> = (props) => {
    if (!cachedLazy) {
      cachedLazy = createLazyComponent();
    }
    const LazyComponent = cachedLazy as unknown as React.FunctionComponent<
      Record<string, unknown>
    >;
    return React.createElement(
      LazyComponent,
      props as unknown as Record<string, unknown>,
    );
  };

  return LazyWrapper;
}
