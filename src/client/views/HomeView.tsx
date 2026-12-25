import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Identity, RoomRole, RoomSummary, RoomView } from '../../shared/types.js';
import { legacyRoomConfig, legacyPoolForConfig, roomConfigError } from '../../shared/room-config.js';
import { competitionConfig, expandedSchedule, PRESETS, presetCompetition } from '../../shared/competition.js';
import { IS_CN_SITE, SITE_BACKEND_ID, FOREIGN_INVITATION_ERROR, randomNickname } from '../site-edition.js';
import { randomId } from '../random-id.js';
import { RoomConfigFields } from '../RoomConfig.js';
import type { CustomCompetitionDraft } from '../CompetitionFields.js';
import { Avatar } from '../avatars.js';
import { Icon, IconButton } from '../Icons.js';
import { Modal } from '../Modal.js';
import {
  checkOwnedRoom, enterRoom, listRoomDirectory, ownedRoomSnapshots, OWNED_ROOMS_CHANGED,
  readIdentity, readPendingCreation, rememberOwnedRoom,
} from '../network.js';
import {
  applyOwnedRoomProbeResults, hasUnverifiedOwnedRooms, seedOwnedRoomEntries, type OwnedRoomEntry, type OwnedRoomProbeResult,
} from '../owned-room-state.js';
import { BackendSelector, backendLabel, useBackendSelection } from '../BackendSelector.js';
import { formatRoomCode, parseRoomCode, spectatorInvite, type BackendId } from '../backends.js';
import { SceneBoundary } from '../scene/SceneBoundary.js';
import { SHOWCASE_SQUADS, pickNextShowcaseSquad } from '../scene/home-showcase.js';
import type { ShowcaseTicker } from '../scene/HomeStage3D.js';
import { Button, LandscapeControl, ProjectLinks, characterName, phaseLabels, type EntryConnection, type ShowCharacter } from './RoomSubpanels.js';

const HomeStage3D = lazy(() => import('../scene/HomeStage3D.js'));
type EntryMode = 'create' | 'join' | 'practice' | 'ai';

export function Home({ code, onBackend, onBusy, onConnection, onEnter, onResume, onHome, onDetail, paused, settingsOpen, onCloseSettings, preferences }: {
  code: string;
  onBackend: (backend: BackendId) => void;
  onBusy: (busy: boolean) => void;
  onConnection: (status: EntryConnection) => void;
  onEnter: (reply: { identity: Identity; room: RoomView }) => void;
  onResume: (identity: Identity) => void;
  onHome: () => void;
  onDetail: ShowCharacter;
  paused: boolean;
  settingsOpen: boolean;
  onCloseSettings: () => void;
  preferences: {
    lowQuality: boolean; setLowQuality: (value: boolean) => void;
    reduceMotion: boolean; setReduceMotion: (value: boolean) => void;
    muted: boolean; setMuted: (value: boolean) => void;
  };
}) {
  const pendingCreation = readPendingCreation();
  // Home is only mounted without an active identity. A pending receipt also
  // stays here until its original idempotent request has been resolved.
  const servers = useBackendSelection(pendingCreation ? '' : code);
  useEffect(() => { if (servers.selected) onBackend(servers.selected); }, [servers.selected, onBackend]);
  const entryConnection = servers.checking ? 'checking' : servers.available ? 'ready' : 'error';
  useEffect(() => onConnection(entryConnection), [entryConnection, onConnection]);
  const [fixedNickname, setFixedNickname] = useState(randomNickname);
  const [name, setName] = useState(() => { if(IS_CN_SITE){try{localStorage.removeItem('magical-athlete:name');}catch{} return '';} try { return localStorage.getItem('magical-athlete:name') ?? ''; } catch { return ''; } });
  const [joinCode, setJoinCode] = useState(code);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [timeoutSeconds, setTimeoutSeconds] = useState(120);
  const [aiCount, setAiCount] = useState(3);
  const [configDrafts, setConfigDrafts] = useState(() => ({
    create: { ...legacyRoomConfig('original'), competition: presetCompetition() },
    practice: { ...legacyRoomConfig('mixed'), competition: presetCompetition() },
    ai: { ...legacyRoomConfig('original'), competition: presetCompetition() },
  }));
  const [customCompetitionDrafts, setCustomCompetitionDrafts] = useState<Partial<Record<keyof typeof configDrafts, CustomCompetitionDraft>>>({});
  const creationRequest = useRef<{signature:string;id:string}|null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);
  const [error, setError] = useState('');
  const [retryError, setRetryError] = useState('');
  const [entry, setEntry] = useState<'create' | 'join' | 'practice' | null>(code ? 'join' : null);
  const [practiceMode, setPracticeMode] = useState<'practice' | 'ai'>('practice');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const directory = useRoomDirectory();
  const [role, setRole] = useState<RoomRole>(() => spectatorInvite() ? 'spectator' : 'player');
  const mode: EntryMode = entry === 'practice' ? practiceMode : entry ?? 'create';
  const draftKind = mode === 'join' ? 'create' : mode;
  const roomConfig = configDrafts[draftKind];
  const playerCount = mode === 'practice' ? 1 : mode === 'ai' ? aiCount + 1 : maxPlayers;
  const setRoomConfig = (config: ReturnType<typeof legacyRoomConfig>) => setConfigDrafts(previous => ({ ...previous, [draftKind]: config }));
  useEffect(() => {
    if (code) { setJoinCode(code); setEntry('join'); setRole(spectatorInvite() ? 'spectator' : 'player'); }
  }, [code]);
  function openEntry(next: typeof entry) {
    setError('');
    setEntry(next);
  }
  function closeEntry() {
    openEntry(null);
    if (code) onHome();
  }
  async function enterSelected(entryMode: EntryMode = mode, enteredCode = joinCode, entryRole = role) {
    if (busy || servers.checking || (entryMode !== 'join' && pendingCreation)) return;
    setBusy(true);
    setError('');
    try {
      const joining = entryMode === 'join';
      const solo = entryMode === 'practice' || entryMode === 'ai';
      const targetCode = joining ? enteredCode : null;
      if (joining && !targetCode) throw new Error('请选择列表中的房间，或输入朋友发来的房间码。');
      const parsed = targetCode ? parseRoomCode(targetCode) : null;
      if (targetCode && !parsed) throw new Error('请输入完整房间码，例如 C-ABC234 或 A-XYZ678。');
      if (parsed?.backendId && parsed.backendId !== SITE_BACKEND_ID) throw new Error(FOREIGN_INVITATION_ERROR);
      const targetBackend = SITE_BACKEND_ID;
      const saved = targetCode ? readIdentity(targetCode, entryRole, targetBackend) : null;
      if (saved) { onResume(saved); return; }
      const nickname = IS_CN_SITE ? fixedNickname.name : name.trim() || (solo ? '胡闹选手' : '');
      if (!nickname) {
        document.getElementById('modal-entry-name')?.focus();
        throw new Error('先给自己取个昵称，再选择房间。');
      }
      if (!servers.statuses.some(status => status.backend.id === targetBackend && status.state === 'available')) {
        throw new Error(`${backendLabel(targetBackend)}连接失败或尚未开放，请重新检测后重试。`);
      }
      const config = configDrafts[joining ? 'create' : entryMode];
      const creation = {
        name: nickname,
        ...(IS_CN_SITE ? { nicknameId: fixedNickname.id } : {}),
        backendId: targetBackend,
        maxPlayers,
        timeoutSeconds: solo ? 0 : timeoutSeconds,
        mode: solo ? entryMode : 'multiplayer' as const,
        aiCount,
        characterPool: legacyPoolForConfig(config),
        config,
        ...(joining ? { role: entryRole } : {}),
      };
      const signature = JSON.stringify(creation);
      if (creationRequest.current?.signature !== signature) creationRequest.current = { signature, id: randomId() };
      const reply = await enterRoom(targetCode, { ...creation, requestId: creationRequest.current.id });
      try { if (!IS_CN_SITE) localStorage.setItem('magical-athlete:name', nickname); } catch { /* Optional. */ }
      onEnter(reply);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法进入房间，请重试。');
    } finally {
      setBusy(false);
    }
  }
  async function retryPendingCreation() {
    if (busy || !pendingCreation) return;
    setBusy(true);
    setError('');
    setRetryError('');
    try {
      onEnter(await enterRoom(null, { name: name.trim() || '胡闹选手', backendId: pendingCreation.backendId, requestId: pendingCreation.requestId }));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '建房结果尚未确认，请重试。';
      setRetryError(message);
      if (entry) setError(message);
    } finally {
      setBusy(false);
    }
  }

  const joinTarget = parseRoomCode(joinCode);
  const foreignCode = !!joinTarget?.backendId && joinTarget.backendId !== SITE_BACKEND_ID;
  const returning = entry === 'join' && !!joinTarget && !foreignCode && !!readIdentity(joinCode, role, SITE_BACKEND_ID);
  const nicknameInput = (id: string, required = false) => <input id={id} name="name" placeholder="比如：跑不动同学" autoComplete="nickname" maxLength={20} value={name} onChange={event => { setName(event.target.value); setError(''); }} required={required} disabled={busy} />;
  const blocked = busy || !!pendingCreation;
  const unavailable = entryConnection === 'error';
  const retryConnection = unavailable && <div className="form-error" role="status">
    连接失败，请重新检测。 <Button type="button" secondary disabled={busy} onClick={() => void servers.refresh()}>重新检测</Button>
  </div>;

  const [squadIndex, setSquadIndex] = useState(0);
  const showcaseSquad = SHOWCASE_SQUADS[squadIndex];
  const [stageMode, setStageMode] = useState<'2d' | '3d'>(() => typeof WebGL2RenderingContext === 'undefined' ? '2d' : '3d');
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'lost' | 'failed'>(() => typeof WebGL2RenderingContext === 'undefined' ? 'failed' : 'loading');
  const [hovered, setHovered] = useState<string | null>(null);
  const [ticker, setTicker] = useState<ShowcaseTicker | null>(null);
  const stagePaused = paused || settingsOpen || !!entry || directoryOpen;
  const showing3D = stageMode === '3d' && availability === 'ready';
  const activeTicker = showing3D && ticker && showcaseSquad.some(id => id === ticker.spotlightCharacterId) ? ticker : null;
  const activeTickerCharacterId = hovered ?? activeTicker?.spotlightCharacterId ?? showcaseSquad[0];
  const activeName = characterName(activeTickerCharacterId);
  const handleReady = useCallback(() => setAvailability('ready'), []);
  const handleLost = useCallback(() => { setAvailability('lost'); setHovered(null); }, []);
  const handleFailure = useCallback(() => { setAvailability('failed'); setStageMode('2d'); setHovered(null); }, []);
  function toggleStage() {
    setHovered(null);
    setTicker(null);
    setAvailability('loading');
    setStageMode(current => current === '3d' ? '2d' : '3d');
  }

  return <main className="home home-stage-shell">
    <section className={`hero carnival-stage${stagePaused ? ' is-paused' : ''}`} data-stage-mode={showing3D ? '3d' : '2d'}>
      {stageMode === '3d' && <div className="home-stage-layer" aria-hidden="true" data-hovered={!!hovered}>
        <SceneBoundary resetKey={0} retry={handleFailure} onFailure={handleFailure} fallback={null}>
          <Suspense fallback={null}><HomeStage3D squad={showcaseSquad} lowQuality={preferences.lowQuality}
            reduceMotion={preferences.reduceMotion} paused={stagePaused || availability === 'lost'} hovered={hovered}
            onDetail={onDetail} onHover={setHovered} onTicker={setTicker} onReady={handleReady} onUnavailable={handleLost} onFailure={handleFailure} /></Suspense>
        </SceneBoundary>
      </div>}
      {showing3D ? <><div className="stage-scrim-top" /><div className="stage-scrim-bottom" /></> :
        <div className="carnival-stage-backdrop" aria-hidden="true">
          <div className="stage-bunting">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</div>
          <div className="hero-orbit" /><div className="stage-start-line" />
          <div className="hero-finish"><Icon kind="flag" size={58} /></div>
        </div>}
      <div className="hero-title">
        <div className="hero-title-row"><h1>胡闹运动会</h1><span className="hero-stamp"><strong>1–8人</strong></span></div>
        <button type="button" className="stage-live-ticker" aria-haspopup="dialog" onClick={() => onDetail(activeTickerCharacterId)}>
          <Avatar id={activeTickerCharacterId} />
          <span>{hovered ? `查看 ${activeName} 的技能 ›` : activeTicker?.tickerText ?? `${activeName} 在起跑线就位！`}</span>
          {!hovered && <small>看技能 ›</small>}
        </button>
      </div>
      <div className="stage-controls">
        <button type="button" aria-label="换一批赛道选手" onClick={() => { setHovered(null); setSquadIndex(pickNextShowcaseSquad); }}>
          <Icon kind="dice" size={16} /><span>换阵容</span>
        </button>
        <button type="button" aria-label="3D 舞台" aria-pressed={stageMode === '3d' && availability !== 'lost'}
          disabled={availability === 'failed' || availability === 'lost'} onClick={toggleStage}>
          {stageMode === '3d' && availability !== 'lost' ? '3D' : '2D'}
        </button>
      </div>
      <div className={showing3D ? 'stage-skill-shortcuts' : 'hero-art stage-racers'}>
        {showcaseSquad.map((id, index) => <button key={id} type="button" className={showing3D ? 'stage-skill-shortcut' : `stage-racer stage-racer-${index}`}
          onClick={() => onDetail(id)} aria-haspopup="dialog" aria-label={`查看${characterName(id)}的技能`}>
          {showing3D ? <span className="sr-only">查看{characterName(id)}的技能</span> :
            <><span className="stage-racer-figure"><Avatar id={id} /></span><span className="stage-racer-name">{characterName(id)}</span></>}
        </button>)}
      </div>
    </section>
    <div className="home-dock-column">
      <OwnedRoomReturn onResume={onResume} disabled={busy}>
        {pendingCreation && <button type="button" className="home-meta-link is-alert" data-testid="retry-pending-creation" disabled={busy} onClick={() => void retryPendingCreation()}>{retryError ? `确认上次建房 · ${retryError}` : busy ? '正在确认上次建房…' : '确认上次建房 · 点击重试'}</button>}
      </OwnedRoomReturn>
      <section className="home-action-dock" aria-label="进入游戏">
        {IS_CN_SITE ? <div className="dock-nickname dock-nickname-cn">
          <span className="dock-nickname-label">昵称</span><strong className="dock-nickname-value">{fixedNickname.name}</strong>
          <button type="button" className="dock-reroll-button" disabled={blocked} aria-label="更换随机昵称" title="更换随机昵称" onClick={() => setFixedNickname(previous => { let next = randomNickname(); while (next.id === previous.id) next = randomNickname(); return next; })}><Icon kind="dice" size={20} /></button>
        </div> : <div className="dock-nickname dock-nickname-global"><label className="dock-nickname-label" htmlFor="entry-name">昵称</label>{nicknameInput('entry-name')}</div>}
        <div className="home-dock-actions">
          {([['create', '创建房间', 'flag'], ['join', '加入房间', 'people'], ['practice', '单人练习', 'dice']] as const).map(([kind, label, icon]) =>
            <button key={kind} id={`${kind}-tab`} type="button" className={`home-dock-tile${kind === 'create' ? ' home-dock-primary' : ''}`} disabled={busy || (kind !== 'join' && !!pendingCreation)} aria-haspopup="dialog" onClick={() => openEntry(kind)}>
              <span className="dock-tile-icon"><Icon kind={icon} size={24} /></span><strong>{label}</strong>
            </button>)}
        </div>
      </section>
      <div className="home-meta-strip">
        <button type="button" className="home-meta-link" aria-haspopup="dialog" onClick={() => { setError(''); setDirectoryOpen(true); }}>公开房间 <span className="home-meta-count">{directory.rooms.length}</span></button>
        {unavailable && <button type="button" className="home-meta-link is-alert" disabled={busy} onClick={() => void servers.refresh()}>连接失败 · 重新检测</button>}
      </div>
    </div>
    {entry && <Modal key={entry} title={entry === 'create' ? '创建房间' : entry === 'join' ? '加入房间' : '单人练习'} busy={busy} fitVisualViewport onClose={closeEntry}>
      <form className="home-modal-form" onSubmit={event => { event.preventDefault(); void enterSelected(); }}>
        {entry === 'practice' && (() => {
          const comp = competitionConfig(roomConfig);
          const presetName = comp.preset === 'custom' ? '自定义赛程' : PRESETS[comp.preset].name;
          const raceTotal = expandedSchedule(comp).length;
          return <>
            <div className="practice-mode-switch" role="group" aria-label="练习模式">
              {([['practice', '纯单人练习'], ['ai', '人机对战']] as const).map(([kind, label]) => <button type="button" className="practice-mode-option" data-modal-focus={practiceMode === kind ? '': undefined} key={kind} aria-pressed={practiceMode === kind} disabled={busy} onClick={() => { setPracticeMode(kind); setError(''); }}><strong>{label}</strong></button>)}
            </div>
            <p className="practice-quick-hint" role="note">{practiceMode === 'practice' ? `当前方案：${raceTotal} 场${presetName} · 自由选人，直接点下方「开始游戏」即可开玩。` : `已配好 ${aiCount} 位电脑对手的 ${raceTotal} 场${presetName}，可直接开跑或在下方调整方案。`}</p>
          </>;
        })()}
        {entry === 'join' ? <>
          <fieldset className="join-role" disabled={busy}><legend>加入身份</legend>{([['player', '参赛'], ['spectator', '观战']] as const).map(([value, label]) => <label key={value}><input type="radio" name="roomRole" value={value} checked={role === value} onChange={() => setRole(value)} /><span>{label}</span></label>)}</fieldset>
          <label>房间码<input name="roomCode" className="room-code-input" data-modal-focus="" placeholder="输入朋友发来的房间码" autoCapitalize="characters" maxLength={12} value={joinCode} onChange={event => { setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); setError(''); }} required disabled={busy} /></label>
          {foreignCode && <p className="form-error" role="alert">{FOREIGN_INVITATION_ERROR}</p>}
          {joinTarget && !joinTarget.backendId && <p className="target-backend-note">这是六位旧房间码，将在{IS_CN_SITE ? '国内站' : '海外站'}查询。请与房主确认所属站点。</p>}
        </> : mode === 'ai' ? <label>AI 人数<select aria-label="AI 人数" value={aiCount} disabled={busy} onChange={event => setAiCount(Number(event.target.value))}>{Array.from({ length: 7 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} 位 AI{n === 1 ? ' · 两人双角色' : n >= 6 ? ' · 扩展规则' : ''}</option>)}</select></label>
          : mode === 'create' && <>
            <div className="form-split">
              <label>房间人数上限<select data-modal-focus="" value={maxPlayers} disabled={busy} onChange={event => setMaxPlayers(Number(event.target.value))}>{Array.from({ length: 7 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n} 人{n >= 7 ? ' · 扩展规则' : n === 2 ? ' · 双角色' : ' · 标准'}</option>)}</select></label>
              <label>每次操作时限<select value={timeoutSeconds} disabled={busy} onChange={event => setTimeoutSeconds(Number(event.target.value))}><option value={0}>不限时</option><option value={60}>60 秒</option><option value={90}>90 秒</option><option value={120}>120 秒</option><option value={180}>180 秒</option></select></label>
            </div>
            <label>房间可见性<select value={roomConfig.visibility ?? 'public'} disabled={busy} onChange={event => setRoomConfig({ ...roomConfig, visibility: event.target.value as 'public' | 'private' })}><option value="public">公开 · 房间列表可见</option><option value="private">私密 · 凭邀请或房间码加入</option></select></label>
          </>}
        {!IS_CN_SITE && entry !== 'practice' && <label htmlFor="modal-entry-name">昵称{nicknameInput('modal-entry-name', !returning)}</label>}
        {entry !== 'join' && <RoomConfigFields key={draftKind} config={roomConfig} onChange={setRoomConfig} disabled={busy} players={playerCount} practice={mode === 'practice'} tiered customDraft={customCompetitionDrafts[draftKind]} onRememberCustom={draft => setCustomCompetitionDrafts(previous => ({ ...previous, [draftKind]: draft }))} />}
        {retryConnection}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="home-modal-submit">
          {entry !== 'join' && pendingCreation
            ? <Button type="button" disabled={busy} onClick={() => void retryPendingCreation()}>{busy ? '正在确认上次建房…' : '重试上次建房'}</Button>
            : <Button type="submit" disabled={busy || servers.checking || (entry === 'join'
              ? foreignCode || (unavailable && !returning)
              : unavailable || !!roomConfigError(roomConfig, playerCount, mode === 'practice'))}>
              {busy ? '正在进入…' : servers.checking ? '正在检测连接…' : entry === 'create' ? '创建房间'
                : entry === 'practice' ? '开始游戏' : returning ? '返回房间' : role === 'spectator' ? '观战' : '加入房间'}
            </Button>}
        </div>
      </form>
    </Modal>}
    {directoryOpen && <Modal title="公开房间" busy={busy} onClose={() => setDirectoryOpen(false)}>
      <div className="home-directory-modal">
        <RoomDirectory {...directory} busy={busy || servers.checking} onJoin={(roomCode, nextRole) => {
          if (IS_CN_SITE || name.trim() || readIdentity(roomCode, nextRole, SITE_BACKEND_ID)) {
            void enterSelected('join', roomCode, nextRole);
          } else {
            setJoinCode(roomCode);
            setRole(nextRole);
            setDirectoryOpen(false);
            openEntry('join');
          }
        }} />
        {retryConnection}
        {error && <p className="directory-error" role="alert">{error}</p>}
      </div>
    </Modal>}
    {settingsOpen && <Modal title="设置" onClose={onCloseSettings}>
      <div className="home-settings-body">
        <section className="home-settings-section">
          <h3>线路连接</h3>
          <BackendSelector statuses={servers.statuses} selected={servers.selected} checking={servers.checking} disabled={blocked} onSelect={servers.choose} onRefresh={() => void servers.refresh()} />
          {servers.available && !servers.checking && <Button secondary disabled={blocked} onClick={() => void servers.refresh()}>重新检测</Button>}
        </section>
        <section className="home-settings-section">
          <h3>画面与声音</h3>
          <label className="home-settings-toggle"><input type="checkbox" checked={preferences.lowQuality} onChange={event => preferences.setLowQuality(event.target.checked)} />低画质</label>
          <label className="home-settings-toggle"><input type="checkbox" checked={preferences.reduceMotion} onChange={event => preferences.setReduceMotion(event.target.checked)} />减少动效</label>
          <label className="home-settings-toggle"><input type="checkbox" checked={!preferences.muted} onChange={event => preferences.setMuted(!event.target.checked)} />提示音</label>
          <LandscapeControl className="button button-secondary" />
        </section>
        <div className="home-settings-footer"><ProjectLinks settings /></div>
      </div>
    </Modal>}
  </main>;
}

export function OwnedRoomReturn({ onResume, disabled, children }: { onResume: (identity: Identity) => void; disabled: boolean; children?: ReactNode }) {
  const [entries, setEntries] = useState(() => seedOwnedRoomEntries(ownedRoomSnapshots(), []));
  const [checking, setChecking] = useState(false);
  const [returning, setReturning] = useState('');
  const [revision, setRevision] = useState(0);
  const mounted = useRef(false);
  const resumeDisabled = useRef(disabled);
  resumeDisabled.current = disabled;
  const returnInFlight = useRef(false);
  const probes = useRef(new Map<string, Promise<OwnedRoomProbeResult>>());
  const nonOwnerTokens = useRef(new Map<string, string>());

  const probe = useCallback(({ key, identity }: OwnedRoomEntry) => {
    const requestKey = `${key}:${identity.token}`;
    const existing = probes.current.get(requestKey);
    if (existing) return existing;
    const request = checkOwnedRoom(identity).then(
      (room): OwnedRoomProbeResult => room ? { key, outcome: 'verified', room } : { key, outcome: 'removed' },
      (cause: unknown): OwnedRoomProbeResult => ({
        key, outcome: 'failed',
        error: cause instanceof Error ? cause.message : '暂时无法返回原房间，请稍后重试。',
      }),
    ).finally(() => probes.current.delete(requestKey));
    probes.current.set(requestKey, request);
    return request;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    let fetching = false;
    let refreshQueued = false;
    const refresh = async () => {
      if (fetching) { refreshQueued = true; return; }
      const snapshots = ownedRoomSnapshots();
      const candidates = seedOwnedRoomEntries(snapshots, []);
      const visibleSnapshots = snapshots.filter(snapshot => {
        const key = formatRoomCode(snapshot.identity.roomCode, snapshot.identity.backendId ?? 'cloudflare');
        return nonOwnerTokens.current.get(key) !== snapshot.identity.token;
      });
      setEntries(previous => seedOwnedRoomEntries(visibleSnapshots, previous));
      setChecking(visibleSnapshots.length > 0);
      if (!candidates.length) return;
      fetching = true;
      const results = await Promise.all(candidates.map(probe));
      fetching = false;
      if (!active) return;
      const candidateByKey = new Map(candidates.map(entry => [entry.key, entry]));
      const activeResults: OwnedRoomProbeResult[] = [];
      const rediscovered: { identity: Identity; saved?: OwnedRoomEntry['room'] }[] = [];
      for (const result of results) {
        const candidate = candidateByKey.get(result.key);
        if (!candidate) continue;
        if (result.outcome === 'verified') {
          nonOwnerTokens.current.delete(result.key);
          rediscovered.push({ identity: candidate.identity, saved: result.room });
          activeResults.push(result);
        } else if (result.outcome === 'removed') {
          nonOwnerTokens.current.set(result.key, candidate.identity.token);
          activeResults.push(result);
        } else if (nonOwnerTokens.current.get(result.key) !== candidate.identity.token) {
          activeResults.push(result);
        }
      }
      setEntries(previous => {
        const seeded = rediscovered.length
          ? seedOwnedRoomEntries([
              ...previous.map(entry => ({ identity: entry.identity, saved: entry.room })),
              ...rediscovered,
            ], previous)
          : previous;
        return applyOwnedRoomProbeResults(seeded, activeResults.filter(result => {
          const candidate = candidateByKey.get(result.key);
          return !!candidate && seeded.some(entry => entry.key === result.key && entry.identity.token === candidate.identity.token);
        }));
      });
      setChecking(false);
      if (refreshQueued) { refreshQueued = false; void refresh(); }
    };
    const changed = () => void refresh();
    void refresh();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') changed(); }, 10_000);
    addEventListener('focus', changed);
    addEventListener('storage', changed);
    addEventListener(OWNED_ROOMS_CHANGED, changed);
    return () => {
      active = false;
      clearInterval(timer);
      removeEventListener('focus', changed);
      removeEventListener('storage', changed);
      removeEventListener(OWNED_ROOMS_CHANGED, changed);
    };
  }, [probe, revision]);

  async function resume(entry: OwnedRoomEntry) {
    if (returnInFlight.current || disabled) return;
    returnInFlight.current = true;
    setReturning(entry.key);
    const result = await probe(entry);
    returnInFlight.current = false;
    if (!mounted.current) return;
    setReturning('');
    setEntries(previous => previous.some(current => current.key === entry.key && current.identity.token === entry.identity.token)
      ? applyOwnedRoomProbeResults(previous, [result]) : previous);
    if (result.outcome === 'verified' && !resumeDisabled.current) {
      const identity = readIdentity(entry.identity.roomCode, 'player', entry.identity.backendId);
      if (identity?.token !== entry.identity.token) return;
      rememberOwnedRoom({ ...result.room, hostId: result.room.playerId, ownerId: result.room.playerId }, identity, true);
      onResume(identity);
    }
  }

  const unverified = hasUnverifiedOwnedRooms(entries);
  const error = entries.find(entry => entry.error)?.error;
  if (!children && !entries.length) return null;
  return <div className={`home-recovery-bar${unverified ? ' is-unverified' : ''}`}>
    {children}
    {entries.slice(0, 2).map(entry => <button key={entry.key} type="button" className="home-meta-link is-resume" data-testid={`owned-room-${entry.key}`} disabled={disabled || !!returning} onClick={() => void resume(entry)}>
      {returning === entry.key ? '正在返回…' : `继续上次房间 ${entry.key}`}
      {entry.status === 'unverified' && <span className="home-recovery-status">未核实</span>}
    </button>)}
    {(unverified || error) && <button type="button" className="home-meta-link is-alert" data-testid="owned-room-retry" disabled={disabled || checking} title={error || '暂无法核实上次房间，点击重试'} onClick={() => setRevision(value => value + 1)}>{checking ? '正在核实上次房间…' : '暂无法核实 · 点击重试'}</button>}
  </div>;
}

export function useRoomDirectory() {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [backends, setBackends] = useState<NonNullable<Awaited<ReturnType<typeof listRoomDirectory>>['backends']>>([]);
  const [capacity,setCapacity]=useState<{used:number;limit:number}|undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    let fetching = false;
    const refresh = async () => {
      if (fetching) return;
      fetching = true;
      if (current) setLoading(true);
      try {
        const next = await listRoomDirectory();
        if (!current) return;
        setRooms(next.rooms.filter(room => room.mode !== 'practice'));
        setCapacity(next.capacity);
        setBackends(next.backends ?? []);
        setError('');
      } catch (cause) {
        if (current) setError(cause instanceof Error ? cause.message : '房间列表暂时无法加载，可使用房间码加入。');
      } finally {
        fetching = false;
        if (current) setLoading(false);
      }
    };
    void refresh();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 10_000);
    const focus = () => void refresh();
    addEventListener('focus', focus);
    return () => { current = false; clearInterval(timer); removeEventListener('focus', focus); };
  }, [revision]);
  return { rooms, backends, capacity, loading, error, refresh: () => setRevision(value => value + 1) };
}

export function RoomDirectory({ busy, onJoin, rooms, backends, capacity, loading, error, refresh }: ReturnType<typeof useRoomDirectory> & {
  busy: boolean;
  onJoin: (code: string, role: RoomRole) => void;
}) {
  const failed = backends.filter(backend => !backend.available);
  const emptyText = loading ? '正在寻找赛场…' : error || failed.length
    ? '房间列表暂时不可用，请刷新或通过房间码加入。' : '暂无公开房间';
  return <section className="room-directory" aria-label="房间列表" aria-busy={loading}>
    <div className="room-directory-heading">
      <div>{capacity && <p className={`room-capacity${capacity.used >= capacity.limit ? ' is-full' : ''}`} role="status">
        对战房间 {capacity.used} / {capacity.limit}
      </p>}</div>
      <IconButton icon="refresh" label="刷新列表" disabled={loading} onClick={refresh} />
    </div>
    {failed.map(backend => <p key={backend.backendId} className="directory-error" role="status">
      {backendLabel(backend.backendId)}：{backend.error || '暂不可用，房间列表读取失败'}
    </p>)}
    {error && <p className="directory-error" role="alert">{error}</p>}
    {!rooms.length ? <p className="directory-empty" role="status">{emptyText}</p> : <div className="room-directory-list">
      {rooms.map(room => {
        const backend = room.backendId ?? SITE_BACKEND_ID;
        const external = formatRoomCode(room.code, backend);
        const returning = !!readIdentity(room.code, 'player', backend);
        const personal = room.mode === 'practice' || room.mode === 'ai';
        const full = room.playerCount >= room.maxPlayers;
        const canJoin = returning || (room.phase === 'lobby' && !personal && !full && room.authorityOnline !== false);
        const action = returning ? '返回房间' : personal ? '专属赛场' : room.phase !== 'lobby' ? '已开赛' : full ? '已满员' : '加入房间';
        return <article className="directory-room" key={external} data-testid={`directory-room-${external}`}>
          <div className="directory-room-main">
            <div>
              <strong>{room.hostName} 的房间</strong>
              <span className={`directory-phase ${room.phase === 'lobby' ? 'is-lobby' : ''}`}>{phaseLabels[room.phase]}</span>
            </div>
            <p>
              <b>{external}</b>
              <span aria-label={`${room.playerCount} / ${room.maxPlayers} 位选手`}><Icon kind="people" size={17} />{room.playerCount}/{room.maxPlayers}</span>
              <span aria-label={`${room.spectatorCount} 人观战`}><Icon kind="eye" size={17} />{room.spectatorCount}</span>
            </p>
            {room.authorityOnline === false && <small>等待房主重连</small>}
          </div>
          <div className="directory-room-actions">
            <Button type="button" disabled={busy || !canJoin} onClick={() => onJoin(external, 'player')}>{action}</Button>
            <Button type="button" secondary disabled={busy} onClick={() => onJoin(external, 'spectator')}>观战</Button>
          </div>
        </article>;
      })}
    </div>}
  </section>;
}

export { Home as HomeView };
