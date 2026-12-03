import { Icon } from './Icons.js';

export function LobbyReturnChip({ href, disabled, inRoom, compact, onConfirmRequest, className }: {
  href: string;
  disabled?: boolean;
  inRoom?: boolean;
  compact?: boolean;
  onConfirmRequest?: () => void;
  className?: string;
}) {
  return <a className={`lobby-return-chip${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`} href={href} aria-label="返回游戏大厅" title="返回游戏大厅" aria-disabled={disabled || undefined} onClick={event => {
    if (disabled || inRoom) event.preventDefault();
    if (!disabled && inRoom) onConfirmRequest?.();
  }} onAuxClick={event => { if (disabled || inRoom) event.preventDefault(); }}>
    <Icon kind="back" size={20} />
    <svg className="lobby-family-mark" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      <rect x="0" y="0" rx="1.2" width="4" height="4" fill="#326e57" />
      <rect x="6" y="0" rx="1.2" width="4" height="4" fill="#9ebd9d" />
      <rect x="0" y="6" rx="1.2" width="4" height="4" fill="#dfca72" />
      <rect x="6" y="6" rx="1.2" width="4" height="4" fill="#25464c" />
    </svg>
  </a>;
}

export function RoomCodeChip({ code, compact, onCopy, className }: {
  code: string;
  compact?: boolean;
  onCopy: (code: string) => void;
  className?: string;
}) {
  return <button type="button" className={`room-code-chip${compact ? ' is-compact' : ''}${className ? ` ${className}` : ''}`} aria-label="复制房间码" title="复制房间码" onClick={() => onCopy(code)}>
    <span>{code}</span><Icon kind="copy" size={16} />
  </button>;
}
