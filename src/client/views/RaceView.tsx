import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { GameAction } from '../../shared/types.js';
import type { RoomConfig } from '../../shared/room-config.js';
import { RoomMenuDrawer, type RoomMenuDrawerProps } from '../chrome/RoomMenuDrawer.js';
import { RoomMenuToggle, RoomShell } from '../chrome/RoomShell.js';
import type { EventLogFocusFilter } from '../EventLog.js';
import { LobbyReturnChip } from '../FamilyChrome.js';
import { Icon } from '../Icons.js';
import { readPendingCreation } from '../network.js';
import { publicDiceBatch, publicPredictions } from '../RaceMenuBoardInfo.js';
import { RoomContinuationNotice, type RaceVoteChip } from '../RoomContinuation.js';
import { TrackInfo } from '../TrackInfo.js';
import { useOverlay } from '../ui/overlay-manager.js';
import type { UsePresentationResult } from '../usePresentation.js';
import type { RaceHudSafeArea } from '../useRaceHudGeometry.js';
import { ResultsView, type SaveAndRematchResult } from './ResultsView.js';
import { Button } from './RoomSubpanels.js';
import { handleRaceKeyDown } from '../race-keyboard.js';
import type { RoomLightingClock } from '../scene-lighting-clock.js';
import { useQualitySuggestion } from '../QualitySuggestion.js';
import { RaceOrder } from '../RaceOrder.js';
import { RaceMinimap } from '../RaceMinimap.js';
import { RaceStatusSlot } from '../RaceStatusSlot.js';
import { Countdown, DisconnectNotice } from '../Countdown.js';
import type { BoardControls, BoardHudState } from '../scene/Board3D.js';
import { ChoiceDock, type ChoiceDockControls } from '../ChoiceDock.js';
import { choiceAction } from '../choice-dock.js';
import { AbilityReveal } from '../AbilityReveal.js';

const Board3D = lazy(() => import('../scene/Board3D.js').then(module => ({ default: module.Board3D })));
const INITIAL_BOARD_HUD: BoardHudState = { cameraMode: 'self', manualCamera: false, cameraUnavailable: true, assetIssue: null };

interface RaceViewProps {
  menu: Omit<RoomMenuDrawerProps, 'mode' | 'onReturnToChoice' | 'act'> & { act: (action: GameAction) => Promise<boolean> };
  onSaveAndRematch: (config: RoomConfig) => Promise<SaveAndRematchResult>;
  onOpenEventLog: (focus?: EventLogFocusFilter | null) => void;
  lobbyURL: string;
  onRequestLobby: () => void;
  reconnect: () => void;
  lightingClock: RoomLightingClock;
  lightingRunning: boolean;
  presentation: UsePresentationResult;
  hudSafeArea: RaceHudSafeArea;
}

export function RaceView({ menu, onSaveAndRematch, onOpenEventLog, lobbyURL, onRequestLobby, reconnect,
  lightingClock, lightingRunning, presentation, hudSafeArea }: RaceViewProps) {
  const { vm, room, showingRoom: showing, leavingBusy, act, onDetail, onEnd, onCopyCode, unreadLogs,
    lowQuality, setLowQuality, reduceMotion, muted, appearanceMode, autoWatch, onOpenTrack } = menu;
  const overlay = useOverlay();
  const settingsOpen = overlay.drawer === 'room-menu';
  const { resultsVisible, decisionContract: contract } = vm;
  const { online, error: connectionError } = vm.connectionState;
  const { activeDisplayRacerId: displayedActiveId, isReplaying } = vm.clockAlignment;
  const { publicStatus, canRoll, isMyLiveTurn, isMyActionableTurn, deadline } = vm.turnAuthority;
  const ownChoice = contract?.choice;
  const busy = !isMyActionableTurn;
  const liveRaceTurn = isMyLiveTurn && (vm.turnAuthority.actionKind === 'roll' || vm.turnAuthority.actionKind === 'choice');
  const shortcut = liveRaceTurn && isReplaying;
  const { beat, playing } = presentation;
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [exploring, setExploring] = useState(false);
  const [boardHud, setBoardHud] = useState(INITIAL_BOARD_HUD);
  const boardControls = useRef<BoardControls>(null);
  const [dismissedAssetIssue, setDismissedAssetIssue] = useState<string | null>(null);
  const assetIssue = boardHud.assetIssue === dismissedAssetIssue ? null : boardHud.assetIssue;
  useEffect(() => setDismissedAssetIssue(null), [boardHud.assetIssue]);
  const cameraNeedsReset = boardHud.manualCamera || boardHud.cameraMode === 'overview';
  useLayoutEffect(() => {
    document.documentElement.dataset.stageExploring = exploring && !resultsVisible ? 'true' : '';
    return () => { delete document.documentElement.dataset.stageExploring; };
  }, [exploring, resultsVisible]);
  useEffect(() => {
    if (resultsVisible || (ownChoice && !dockCollapsed && overlay.boardPopover === 'order')) {
      if (overlay.boardPopover) overlay.closeBoardPopover();
    }
  }, [resultsVisible, ownChoice, dockCollapsed, overlay]);
  const [preselection, setPreselection] = useState<{ choiceId: string; optionId: string } | null>(null);
  const [cellPicker, setCellPicker] = useState<{ choiceId: string; node: number } | null>(null);
  const [cameraCommand, setCameraCommand] = useState<{ id: number; kind: 'self' | 'overview' }>();
  const dockControls = useRef<ChoiceDockControls>(null);
  const commandCamera = (kind: 'self' | 'overview') => {
    if (resultsVisible || boardHud.cameraUnavailable) return;
    setCameraCommand(previous => ({ id: (previous?.id ?? 0) + 1, kind }));
  };
  useEffect(() => {
    setPreselection(null);
    setCellPicker(null);
  }, [ownChoice?.id, room.code, room.round]);
  const selectedOptionId = preselection && ownChoice?.id === preselection.choiceId && ownChoice.options.some(option => option.id === preselection.optionId) ? preselection.optionId : undefined;
  const cellPickerNode = cellPicker && ownChoice?.id === cellPicker.choiceId ? cellPicker.node : undefined;
  const changeCellPicker = (node: number | undefined) => setCellPicker(node !== undefined && ownChoice ? { choiceId: ownChoice.id, node } : null);
  const selectOption = (optionId: string | undefined) => {
    if (optionId === undefined) {
      setPreselection(null);
      changeCellPicker(undefined);
      return;
    }
    if (!ownChoice || !choiceAction(room, busy, optionId)) return;
    changeCellPicker(undefined);
    setPreselection({ choiceId: ownChoice.id, optionId });
    dockControls.current?.showOptions();
  };
  const selectBoardOption = (optionId: string) => {
    if (contract?.optionById.get(optionId)?.commitMode === 'instant') {
      const action = choiceAction(room, busy, optionId);
      if (action) void act(action);
    } else selectOption(optionId);
  };
  const onRaceKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (settingsOpen || resultsVisible || overlay.modalDepth) return;
    handleRaceKeyDown(event, {
      canRoll, busy, pendingChoice: ownChoice, selectedOptionId, settingsOpen,
      modalOpen: !!document.querySelector('dialog[open], [aria-modal="true"]'),
      act, selectOption,
      focusOption: id => dockControls.current?.focusOption(id),
      closeCellPicker: () => {
        if (cellPickerNode === undefined) return false;
        changeCellPicker(undefined);
        return true;
      },
      closeDockDetail: () => dockControls.current?.closeDetail() ?? false,
      collapseDock: () => dockControls.current?.collapse() ?? false,
      commandCamera,
    });
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onRaceKeyDown(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
  const boardRoom = showing.pending === ownChoice ? showing : { ...showing, pending: ownChoice };
  const qualitySuggestion = useQualitySuggestion({
    enabled: !lowQuality && !reduceMotion && online && showing.phase === 'race',
    blocked: settingsOpen || overlay.modalDepth > 0 || !!room.pending || presentation.paused
      || beat?.kind === 'dice' || beat?.kind === 'duel-dice' || beat?.kind === 'intro' || !!beat?.abilityReveal,
    setLowQuality,
  });
  const renderContinuation = (raceChip?: RaceVoteChip) => vm.continuationState.active && <RoomContinuationNotice
    key={room.continuation?.id} room={room} busy={leavingBusy || !online} modalCount={overlay.modalDepth}
    resultsVisible={vm.continuationState.resultsVisibleForContinuation} raceChip={raceChip} act={act} />;
  const predictionCount = showing.phase === 'race' ? publicPredictions(showing.racers).length : 0;
  const hasPublicDice = showing.phase === 'race' && !playing && !!publicDiceBatch(showing, showing.racers);
  const changePopover = (kind: 'minimap' | 'order', open: boolean) => {
    if (open) overlay.openBoardPopover(kind);
    else if (overlay.boardPopover === kind) overlay.closeBoardPopover();
  };
  // The drawer and a possible discard dialog must both release focus first.
  const focusChoice = useRef<string | undefined>(undefined);
  const returnToChoice = () => {
    focusChoice.current = ownChoice?.id;
    dockControls.current?.showOptions();
  };
  useEffect(() => {
    if (settingsOpen || overlay.modalDepth || !focusChoice.current) return;
    const first = selectedOptionId ?? ownChoice?.options[0]?.id;
    if (first && focusChoice.current === ownChoice?.id) dockControls.current?.focusOption(first);
    focusChoice.current = undefined;
  }, [settingsOpen, overlay.modalDepth, ownChoice, selectedOptionId]);
  return <RoomShell vm={vm} exploring={exploring && !resultsVisible}
    resultsChrome={{ room, leavingBusy, act, lobbyURL, onRequestLobby, unreadLogs, onCopyCode, reconnect }}
    drawer={<RoomMenuDrawer {...menu} mode={vm.resultsVisible ? 'results' : 'race'} onReturnToChoice={returnToChoice} />}
    results={<ResultsView room={showing} busy={busy} closeDisabled={!vm.roleState.canCloseRoom} onEnd={onEnd}
      act={act} onSaveAndRematch={onSaveAndRematch} onDetail={onDetail} onInspectScore={onOpenEventLog}
      continuationNotice={!vm.continuationState.isVoting && renderContinuation()} />}>
    <Suspense fallback={<div className="scene-loading">立体赛场正在就位…</div>}>
      <Board3D ref={boardControls} interactive={!resultsVisible} autoWatch={autoWatch}
        onHudStateChange={setBoardHud} onExploringChange={setExploring}
        lightingClock={lightingClock} lightingRunning={lightingRunning} appearanceMode={appearanceMode}
        clock={presentation.clock} paused={presentation.paused} room={boardRoom} racers={presentation.racers}
        beat={beat} queue={presentation.state?.queue} startedAt={presentation.startedAt} durationMs={presentation.durationMs}
        lowQuality={lowQuality} onQualitySuggestion={qualitySuggestion.onSuggestion} reducedMotion={reduceMotion} muted={muted} onDetail={onDetail}
        onSkipIntro={presentation.skipStep} onIntroReady={presentation.startIntro} onDiceSettled={presentation.onDiceSettled}
        introReady={presentation.introReady} choiceBusy={busy} hudSafeArea={hudSafeArea} selectedOptionId={selectedOptionId}
        onSelectOption={ownChoice ? selectBoardOption : undefined} cellPickerNode={cellPickerNode}
        onCellPickerChange={changeCellPicker} cameraCommand={cameraCommand} />
    </Suspense>
    {beat?.abilityReveal && <AbilityReveal key={beat.key} reveal={beat.abilityReveal} onDetail={onDetail} />}
    {!resultsVisible && <>
      <div className="race-hud-shell" data-testid="race-hud-shell">
        <div className="race-corner-tl"><LobbyReturnChip inRoom compact onConfirmRequest={onRequestLobby} disabled={leavingBusy || !!readPendingCreation()} href={lobbyURL} /></div>
        <RaceStatusSlot online={online} connectionError={connectionError} reconnect={reconnect}
          frozenMs={vm.turnAuthority.frozenMs}
          disconnectNotice={<DisconnectNotice status={vm.turnAuthority.disconnect} act={act} busy={leavingBusy} />}
          paused={vm.pauseState.paused} resume={vm.roleState.canResume ? () => void act({ type: 'resume' }) : undefined} busy={leavingBusy}
          error="" dismissError={() => {}} nonBlockingDiagnostics assetIssue={assetIssue}
          retryAssets={assetIssue === '绊倒演出省略' ? undefined : () => boardControls.current?.retryAssets()}
          dismissAssetIssue={() => setDismissedAssetIssue(assetIssue)} qualitySuggestion={qualitySuggestion}
          continuationNotice={vm.continuationState.isVoting ? renderContinuation : undefined}
          showAction={playing || showing.phase === 'race'} characterId={publicStatus.portraitId}
          status={publicStatus.shortText} fullStatus={publicStatus.fullText}
          deadline={deadline} presentation={presentation} liveTurn={liveRaceTurn} />
        <div className="race-corner-tr">
          <TrackInfo room={showing} queue={presentation.state?.queue} onDetails={onOpenTrack} />
          {(predictionCount > 0 || hasPublicDice) && <button type="button" className="race-tactical-chip"
            aria-haspopup="dialog" onClick={onOpenTrack}>
            {predictionCount > 0 && <span>预测 {predictionCount}</span>}{hasPublicDice && <span>六骰</span>}
          </button>}
          <RaceMinimap key={`${room.code}:${showing.round}`} room={boardRoom} racers={presentation.racers} active={displayedActiveId}
            open={overlay.boardPopover === 'minimap'} onOpenChange={open => changePopover('minimap', open)}
            deferAutoOpen={settingsOpen || overlay.modalDepth > 0}
            clock={presentation.clock} paused={presentation.paused} beat={beat} startedAt={presentation.startedAt} durationMs={presentation.durationMs}
            reducedMotion={reduceMotion} selectedOptionId={selectedOptionId} choiceBusy={busy} onSelectOption={selectBoardOption} />
          <RoomMenuToggle unreadLogs={unreadLogs} />
        </div>
        {(!ownChoice || dockCollapsed) && <RaceOrder key={`${room.code}:${showing.round}`} room={showing}
          open={overlay.boardPopover === 'order'} onOpenChange={open => changePopover('order', open)}
          racers={showing.racers} order={showing.baseTurnOrder} activeId={displayedActiveId} onDetail={onDetail} />}
        <div className="race-corner-br">
          {(shortcut || canRoll) && <div className={`floating-roll${shortcut ? ' is-turn-shortcut' : ''}`} data-your-turn="true">
            <Button className="race-roll-button" data-testid={shortcut ? 'enter-turn-now' : 'roll-button'}
              disabled={!!shortcut && presentation.paused} onClick={shortcut ? presentation.fastForward : () => void act({ type: 'roll' })}>
              <Icon kind={shortcut ? 'bolt' : 'dice'} size={20} /><span>{shortcut ? '立即操作' : '掷骰子'}</span><Countdown compact deadline={room.deadline} />
            </Button>
          </div>}
          <button type="button" className={`camera-quick-btn${cameraNeedsReset ? ' is-highlighted' : ''}`} data-testid="camera-quick-btn"
            disabled={boardHud.cameraUnavailable} aria-label={cameraNeedsReset ? '回到焦点' : '总览全图'}
            title={cameraNeedsReset ? '回到焦点 (R)' : '总览全图 (O)'} onClick={() => commandCamera(cameraNeedsReset ? 'self' : 'overview')}>
            <Icon kind={cameraNeedsReset ? 'focus' : 'overview'} size={20} />
          </button>
        </div>
      </div>
      {contract && <ChoiceDock room={room} busy={busy} act={act} onDetail={onDetail} isMyTurn={isMyActionableTurn}
        decisionContract={contract} onCollapsedChange={setDockCollapsed} selectedOptionId={selectedOptionId}
        onSelectOption={selectOption} controlsRef={dockControls} />}
    </>}
  </RoomShell>;
}
