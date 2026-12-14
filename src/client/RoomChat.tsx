import { randomId } from './random-id.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChatSend, RoomView } from '../shared/types.js';
import { prepareChatSubmission, settleChatSubmission } from './chat-draft.js';
import type { RoomConnection } from './network.js';
import type { CommunityState } from './community.js';
import { CHAT_NOTICE_CONFIG, ChatNoticeBubble, advanceChatNotices, appendChatNotices, pauseChatNotices, resumeChatNotices, type ChatNotice } from './chat-notices.js';
import { STATIONMASTER_CONTACT } from '../shared/security.js';
import { Icon } from './Icons.js';

export function RoomChat({ room, community, connection, immersive, suppressNotices = false, onRename }: { room: RoomView; community: CommunityState; connection: RoomConnection | null; immersive: boolean; suppressNotices?: boolean; onRename: () => void }) {
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [sending, setSending] = useState(false), [error, setError] = useState('');
  const readKey = `magical-athlete:chat-read:${room.backendId ?? 'cloudflare'}:${room.code}`;
  const [seen, setSeen] = useState(() => { try { return Number(sessionStorage.getItem(readKey)) || community.latestId; } catch { return community.latestId; } });
  const [newBelow, setNewBelow] = useState(false);
  const [notices,setNotices]=useState<ChatNotice[]>([]);
  const [hovering, setHovering] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(() => document.hidden);
  const paused = hovering || focused || hidden;
  const portal = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const noticed=useRef(community.liveRevision??0);
  // One coalesced preview stays next to the trigger; all messages remain in history.
  const noticedMessage=useRef(community.liveMessages?.at(-1)?.id??0);
  const list = useRef<HTMLDivElement>(null), bottom = useRef(true), initial = useRef(true);
  const retry = useRef<ChatSend | null>(null);
  const composingRef = useRef(false);
  const sendingRef = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;
  const unread = community.messages.filter(message => message.id > seen && message.senderId !== room.selfId).length;
  const markRead = () => { setSeen(community.latestId); try { sessionStorage.setItem(readKey, String(community.latestId)); } catch { /* Optional read marker. */ } };
  const scrollBottom = () => { if (list.current) list.current.scrollTop = list.current.scrollHeight; bottom.current = true; setNewBelow(false); markRead(); };
  const closeChat = () => {
    setOpen(false);
    toggle.current?.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    if (open) panel.current?.focus({ preventScroll: true });
  }, [open]);
  useLayoutEffect(() => {
    if (!immersive) return;
    const root = document.documentElement;
    root.dataset.raceChatOpen = String(open);
    return () => { delete root.dataset.raceChatOpen; };
  }, [immersive, open]);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  useEffect(() => {
    const revision = community.liveRevision ?? 0;
    if (open || !community.connected || suppressNotices) setNotices([]);
    else if (revision > noticed.current) {
      const fresh = (community.liveMessages ?? []).filter(message => message.id > noticedMessage.current && !message.hidden);
      const now = Date.now();
      setNotices(previous => {
        const next = appendChatNotices(previous, fresh, room.selfId, now, 1);
        return paused ? pauseChatNotices(next, now) : next;
      });
    }
    noticed.current = revision;
    noticedMessage.current = community.liveMessages?.at(-1)?.id ?? noticedMessage.current;
  }, [community.liveRevision, community.liveMessages, community.connected, open, suppressNotices, room.selfId, paused]);
  useLayoutEffect(() => {
    const now = Date.now();
    setNotices(current => paused ? pauseChatNotices(current, now) : resumeChatNotices(current, now));
  }, [paused]);
  const notice = notices[0];
  const message = community.messages.find(value => value.id === notice?.message.id) ?? notice?.message;
  const showPreview = !open && !suppressNotices && community.connected && !!notice && !!message && !message.hidden;
  useEffect(() => {
    if (showPreview) return;
    setHovering(false);
    setFocused(false);
  }, [showPreview]);
  useEffect(() => {
    if (!notice || notice.remainingMs !== undefined) return;
    const next = notice.expiresAt + (notice.leaving ? CHAT_NOTICE_CONFIG.exitMs : 0);
    const timer = setTimeout(() => {
      const now = Date.now();
      setNotices(current => advanceChatNotices(current, now, 1));
    }, Math.max(0, next - Date.now()));
    return () => clearTimeout(timer);
  }, [notice]);
  useLayoutEffect(() => {
    if (!open) return;
    if (initial.current || bottom.current) { scrollBottom(); initial.current = false; }
    else setNewBelow(community.latestId > seen);
  }, [open, community.latestId]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => {
      const height=viewport?.height??innerHeight,offset=Math.max(0,innerHeight-height-(viewport?.offsetTop??0));
      document.documentElement.style.setProperty('--chat-keyboard-offset',`${offset}px`);
      document.documentElement.style.setProperty('--chat-viewport-height',`${height}px`);
      document.documentElement.dataset.chatKeyboard=String(offset>80);
      document.documentElement.dataset.chatCompact=String(offset>80&&height<480);
    };
    viewport?.addEventListener('resize', update); viewport?.addEventListener('scroll',update); window.addEventListener('resize',update); update();
    return () => { viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll',update); window.removeEventListener('resize',update); document.documentElement.style.removeProperty('--chat-keyboard-offset'); document.documentElement.style.removeProperty('--chat-viewport-height');delete document.documentElement.dataset.chatKeyboard;delete document.documentElement.dataset.chatCompact; };
  }, []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!portal.current?.contains(event.target)) setOpen(false);
      else for (const details of portal.current.querySelectorAll<HTMLDetailsElement>('.chat-report[open]')) if (!details.contains(event.target)) details.open = false;
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const send = async (resend = false) => {
    if (composingRef.current || sendingRef.current || !community.connected || !connection?.sendChat) return;
    if (!resend && textRef.current.trim().length > 500) { setError('消息最多 500 个字符。'); return; }
    const submission = prepareChatSubmission({ draft: textRef.current, retry: retry.current, composing: composingRef.current, resend }, randomId);
    if (!submission) return;
    const { request } = submission;
    const fail = (message: string) => {
      setError(message);
      setText(current => settleChatSubmission(current, request, false).draft);
    };
    sendingRef.current = true;
    setSending(true); setError('');
    retry.current = request;
    if (!resend) {
      textRef.current = submission.draft;
      setText(submission.draft);
    }
    try {
      const reply = await connection.sendChat(request);
      if (!reply.ok) { fail(reply.error ?? '发送失败，请重试。'); return; }
      retry.current = settleChatSubmission(textRef.current, request, true).retry;
      bottom.current = true;
    } catch (cause) { fail(cause instanceof Error ? cause.message : '尚未确认发送，请重试。'); }
    finally { sendingRef.current = false; setSending(false); }
  };
  // A viewport overlay must not inherit any ancestor's transform/containment:
  // those turn fixed coordinates into page-local coordinates during scenes.
  return createPortal(<aside ref={portal} className={`room-community ${immersive ? 'in-race' : ''} ${open ? 'is-open' : ''}`} data-testid="room-community" data-chat-open={open ? 'true' : 'false'} onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape' && open) closeChat(); }}>
    <button ref={toggle} type="button" className="chat-toggle" title={open ? '收起聊天' : '房间聊天'}
      aria-label={`房间聊天${!open && unread ? `，${unread} 条未读` : ''}`} aria-expanded={open}
      aria-controls="room-chat-panel" onClick={() => setOpen(value => !value)}>
      <Icon kind="chat" size={25} />
      {!open && unread > 0 && <b className="chat-unread" aria-hidden="true">{unread > 99 ? '99+' : unread}</b>}
    </button>
    {showPreview && <div className="chat-notice-region" aria-live="polite" aria-relevant="additions text" aria-label="新聊天消息"
      onPointerEnter={() => setHovering(true)} onPointerLeave={() => setHovering(false)} onPointerCancel={() => setHovering(false)}
      onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <ChatNoticeBubble notice={{ ...notice, message }} onOpen={() => setOpen(true)} />
    </div>}
    {open && <section ref={panel} tabIndex={-1} className="room-chat" id="room-chat-panel" aria-label="房间聊天" data-testid="room-chat">
      <header><div><strong>房间聊天</strong><small>{community.connected ? '在线' : '连接中…'}</small></div><button type="button" aria-label="收起聊天" onClick={closeChat}><Icon kind="close" /></button></header>
      <details className="chat-report"><summary>举报 / 联系站长</summary><p><a href={`mailto:${STATIONMASTER_CONTACT}?subject=${encodeURIComponent('运动会举报 '+(room.backendId??'cloudflare')+' '+room.code)}`}>举报 / 联系站长</a> · 请提供服务器、房间码、发送者、时间和原因，勿发送密码或令牌。</p></details>
      <div className="chat-personal"><span>{community.name ?? room.players.find(player => player.id === room.selfId)?.name ?? room.spectators?.find(viewer => viewer.id === room.selfId)?.name}</span>{room.role !== 'spectator' && <button disabled={room.phase === 'lobby'} title={room.phase === 'lobby' ? '开局后可修改一次昵称' : undefined} onClick={onRename}>修改昵称 · {community.renameRemaining ?? room.renameRemaining ?? 1} 次</button>}</div>
      <div className="chat-messages" ref={list} role="log" aria-label="聊天记录" aria-live="polite" aria-relevant="additions" onScroll={() => { const el = list.current; bottom.current = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 36; if (bottom.current) { setNewBelow(false); markRead(); } }}>
        {community.messages.length === 0 && <p className="chat-empty">暂无消息</p>}
        {community.messages.map(message => <article key={message.id} className={`chat-message ${message.kind === 'system' ? 'is-system' : ''} ${message.senderId === room.selfId ? 'is-self' : ''}`} data-message-id={message.id}>
          <div><strong>{message.kind === 'system' ? '系统' : message.senderName}</strong><time dateTime={new Date(message.sentAt).toISOString()}>{new Date(message.sentAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time></div><p>{message.text}</p>
        </article>)}
      </div>
      {newBelow && <button className="chat-new" onClick={scrollBottom}>查看新消息 ↓</button>}
      {error && <div className="chat-error"><span role="alert">{error}</span>{retry.current && text.trim() && text.trim() !== retry.current.text && <button type="button" className="chat-retry" disabled={sending || !community.connected} onClick={() => void send(true)}>重发上一条</button>}</div>}
      <form onSubmit={event => { event.preventDefault(); void send(); }}>
        <label className="sr-only" htmlFor="room-chat-input">聊天消息</label>
        <textarea id="room-chat-input" rows={1} maxLength={500} value={text} placeholder="说点什么…"
          onChange={event => { textRef.current = event.target.value; setText(event.target.value); }}
          onCompositionStart={() => { composingRef.current = true; }}
          onCompositionEnd={() => { composingRef.current = false; }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && !composingRef.current && event.keyCode !== 229) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }} />
        <button disabled={sending || !community.connected || !text.trim()}>{sending ? '发送中' : '发送'}</button>
      </form>
    </section>}
  </aside>,document.body);
}

export function RenameForm({ room, community, connection, onSuccess }: { room: RoomView; community: CommunityState; connection: RoomConnection | null; onSuccess: (name: string) => void }) {
  const current = community.name ?? room.players.find(player => player.id === room.selfId)?.name ?? '';
  const [name, setName] = useState(current), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const request = useRef<{ requestId: string; name: string } | null>(null);
  const remaining = community.renameRemaining ?? room.renameRemaining ?? 1;
  return <form className="rename-form" data-unsaved={name !== current} data-submitting={busy} onSubmit={async event => {
    event.preventDefault(); if (busy || !remaining || !connection?.rename) return;
    setBusy(true); setError('');
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 20) { setError('昵称需要 1～20 个字符。'); setBusy(false); return; }
    if (request.current?.name !== trimmed) request.current = { requestId: randomId(), name: trimmed };
    try { const reply = await connection.rename(request.current!); if (reply.ok && reply.name) onSuccess(reply.name); else { setError(reply.error ?? '修改未成功，请重试。'); request.current = null; } }
    catch (cause) { setError(cause instanceof Error ? cause.message : '尚未确认修改，请重试。'); }
    finally { setBusy(false); }
  }}><p>当前昵称：<strong>{current}</strong></p><p>{remaining ? '每局完整对局可修改一次，全部场次共用。重名时自动追加最小可用数字。' : '本局已修改过昵称'}</p><label>新昵称<input autoComplete="nickname" autoFocus maxLength={20} disabled={!remaining || busy} value={name} onChange={event => setName(event.target.value)} /></label>{error && <p role="alert" className="form-error">{error}</p>}<button className="button" disabled={!remaining || busy || !name.trim() || name.trim() === current}>{busy ? '修改中…' : '确认修改昵称'}</button></form>;
}
