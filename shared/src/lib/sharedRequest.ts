export function createSharedRequest<T>(load: () => Promise<T>, maxAge = 0) {
  let pending: Promise<T> | undefined;
  let cached: { value: T; expires: number } | undefined;

  return (refresh = false): Promise<T> => {
    if (pending) return pending;
    if (!refresh && cached && cached.expires > Date.now()) return Promise.resolve(cached.value);

    cached = undefined;
    pending = load().then(value => {
      if (maxAge > 0) cached = { value, expires: Date.now() + maxAge };
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

// A page can leave without cancelling a request also used by the site shell.
export function readSharedRequest<T>(request: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    void request.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
