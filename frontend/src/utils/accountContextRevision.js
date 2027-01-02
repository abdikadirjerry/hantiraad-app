export function captureAccountContextRevision(context) {
  return {
    accountId: context?.selectedAccountId || null,
    revision: context?.revision,
  };
}

export function isAccountContextRevisionCurrent(context, snapshot) {
  return Boolean(
    snapshot?.accountId &&
      context?.selectedAccountId === snapshot.accountId &&
      context?.revision === snapshot.revision,
  );
}

export function isDashboardContextRevisionCurrent(context, snapshot) {
  return Boolean(
    context &&
      (context.selectedAccountId || null) === snapshot?.accountId &&
      context.revision === snapshot?.revision,
  );
}

export async function runRevisionGuardedMutation({
  contextRef,
  task,
  onSuccess,
  onError,
  onFinally,
}) {
  const snapshot = captureAccountContextRevision(contextRef?.current);
  if (!contextRef?.current) return { status: "missing-context", snapshot };

  try {
    const result = await task(snapshot);
    const current = isDashboardContextRevisionCurrent(contextRef.current, snapshot);
    if (current) onSuccess?.(result, snapshot);
    return { status: current ? "success" : "stale", snapshot, result };
  } catch (error) {
    const current = isDashboardContextRevisionCurrent(contextRef.current, snapshot);
    if (current) onError?.(error, snapshot);
    return { status: current ? "error" : "stale", snapshot, error };
  } finally {
    onFinally?.({
      current: isDashboardContextRevisionCurrent(contextRef.current, snapshot),
      snapshot,
    });
  }
}

export async function runAccountScopedMutation({
  contextRef,
  task,
  onSuccess,
  onError,
  onFinally,
}) {
  const snapshot = captureAccountContextRevision(contextRef?.current);
  if (!snapshot.accountId) return { status: "missing-account", snapshot };

  try {
    const result = await task(snapshot);
    const current = isAccountContextRevisionCurrent(contextRef.current, snapshot);
    if (current) onSuccess?.(result, snapshot);
    return { status: current ? "success" : "stale", snapshot, result };
  } catch (error) {
    const current = isAccountContextRevisionCurrent(contextRef.current, snapshot);
    if (current) onError?.(error, snapshot);
    return { status: current ? "error" : "stale", snapshot, error };
  } finally {
    onFinally?.({
      current: isAccountContextRevisionCurrent(contextRef.current, snapshot),
      snapshot,
    });
  }
}
