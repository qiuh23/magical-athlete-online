type ToastHostProps = { toast: string | null } & (
  | { actionError?: undefined; onDismissError?: never }
  | { actionError: string | null; onDismissError: () => void }
);

/** Pass actionError only for immersive views. Keep turn status independent of feedback. */
export function ToastHost({ toast, actionError, onDismissError }: ToastHostProps) {
  if (!toast && !actionError) return null;
  return <div className="toast-host">
    {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
    {actionError && <div className="action-error-toast" role="alert">
      <span>{actionError}</span>
      <button type="button" className="close-button" aria-label="关闭错误提示" onClick={onDismissError}>×</button>
    </div>}
  </div>;
}
