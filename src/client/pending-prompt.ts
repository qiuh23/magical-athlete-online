import { CHARACTERS } from '../shared/characters.js';
import type { RoomView } from '../shared/types.js';

const actionLabels: Record<string, string> = {
    'em-cletus-target':'Cletus：选择对掷目标','em-cletus-roll':'Cletus：掷对抗骰',
    'em-gift-roll':'圣诞老人送礼：掷技能骰并移动','em-witch-self':'女巫：分配前进与后退','em-witch-target':'女巫：选择一名后退目标',
    'em-fox':'狐狸先生：决定是否阻止技能','em-heads':'硬币头：保留或翻转骰面','em-bully-recover':'校园恶霸：掷起身技能骰',
    'em-honey-roll':'蜜罐：掷技能骰取蜜','em-toddler-roll':'熊孩子：掷技能范围骰','em-marksman-roll':'神射手：追加技能骰',
    'leaf-gift-die':'巨嘴鸟赠骰：选择本次主移动骰','leaf-philanthropist-target':'慈善家：选择受赠选手','leaf-philanthropist-die':'慈善家赠骰：选择本次主移动骰',
    'leaf-film-card':'电影角色：秘密选择展示与复制的卡牌',
    reroll: '决定是否重掷', critic: '决定是否要求重掷', 'thirds-pay': '决定是否付分重掷',
    'track-branch': '选择路线', 'track-place': '选择放置格',
    'flip-flop': '选择换位目标', 'twist-swap': '决定是否替换角色',
    hypnotist: '选择召唤目标', duelist: '选择决斗对手', mastermind: '选择预测目标',
    copycat: '选择复制目标', twin: '选择冠军技能', egg: '选择要复制的技能', 'third-wheel': '选择传送格',
    'em-mark': '选择标记格', 'thirds-trampoline': '选择蹦床格', 'em-whisper': '选择传送格',
    suckerfish: '决定是否跟随', 'thirds-fish': '选择同行选手', cheerleader: '决定是否助威',
    legs: '决定是否以5格移动', mole: '决定是否以6格移动', alchemist: '决定是否以4格移动',
    'em-echo': '决定是否复制移动距离', 'em-moneybags': '选择是否付分及移动距离',
    'leaf-race-car': '决定是否付分加速', 'leaf-toucan': '选择调整后的骰面',
    genius: '预测主骰点数', cheatah: '选择秘密骰面', 'cheatah-guess': '猜测秘密骰面',
    'thirds-guess': '秘密猜测点数或奇偶', 'thirds-secret': '选择秘密移动距离', 'em-scout': '选择传送方向',
    'show-off': '决定是否继续掷骰', 'mr-dice-pick': '选择重复骰面', 'mr-dice-reroll': '重掷整组骰子',
    'mr-dice-roll': '掷六颗骰子', 'em-bet-target': '选择下注目标', 'em-bet-amount': '选择下注积分',
    'thirds-scooch': '选择绊倒目标', nemesis: '决定是否跟掷',
    'thirds-swap-first': '选择第一名换位选手', 'thirds-swap-second': '选择第二名换位选手',
    'thirds-reroll': '决定是否重掷', 'thirds-past': '选择此前出赛角色的技能', 'thirds-duel': '选择对抗点数',
    'thirds-rocket': '决定是否掷两颗骰子', 'rocket-scientist': '决定是否加倍移动',
    'leaf-zombie': '选择失利角色的技能', 'em-reshuffle': '决定是否重新分配技能', 'the-hose-roll': '掷水管技能骰',
    'main-ability': '选择主移动技能',
    diva: '选择换位目标', kingtripper: '选择绊倒目标', kraken: '决定是否发动海怪技能',
    tail: '选择跟随传送目标', soulmate: '选择灵魂伴侣', understudy: '选择复制目标',
    switcharoo: '选择交换控制权的选手', 'magical-warp': '选择传送与绊倒目标',
    'em-thief': '秘密选择盗窃目标', 'em-lazy-lead': '选择传送目标',
    'em-doctor': '选择协助目标', 'em-marksman': '选择射击目标',
    'wurstii-burt': '预测主骰点数', 'wurstii-dr-wily': '预测亚军',
    'wurstii-lakitu': '选择召唤目标', 'wurstii-lizzie': '选择传送格', 'wurstii-pitfall-harry': '选择传送目标',
};

export function pendingActionLabel(kind:string) {
  if(Object.hasOwn(actionLabels,kind))return actionLabels[kind];
  if(/cletus.*roll|duel-roll/.test(kind))return '掷对抗骰';
  if(/roll|dice|die/.test(kind))return '掷技能骰或选择骰子';
  if(/witch|split|allocat/.test(kind))return '分配前进与后退';
  if(/fox|react|cancel|block/.test(kind))return '决定是否阻止技能';
  return '选择技能目标或选项';
}

export function pendingStatusPillText(room: RoomView): string | undefined {
  const prompt = room.waitingPrompt ?? room.pending;
  if (!prompt) return;
  const action = pendingActionLabel(prompt.kind);
  if (prompt.playerId === room.selfId && room.role !== 'spectator') return `你来选 · ${action}`;
  const player = room.players.find(value => value.id === prompt.playerId);
  return `等 ${player ? `${player.seat + 1} 号` : '选手'}${prompt.kind === 'cheerleader' ? '助威' : action}`;
}
/** Only public identity, kind and racer data. Private titles/options stay private. */
export function pendingPrompt(room:RoomView):string|undefined {
  const prompt=room.waitingPrompt??room.pending;
  if(!prompt)return room.waitingFor?`等待 ${room.players.find(player=>player.id===room.waitingFor)?.name??'其他玩家'} 响应技能`:undefined;
  const player=room.players.find(player=>player.id===prompt.playerId),racer=room.racers.find(racer=>racer.id===prompt.racerId);
  const name=CHARACTERS.find(character=>character.id===racer?.characterId)?.nameZh;
  return `${prompt.playerId===room.selfId&&room.role!=='spectator'?'请你操作':'等待 '+(player?.name??'选手')} · ${player?player.seat+1+'号 · ':''}${name?name+' · ':''}${pendingActionLabel(prompt.kind)}`;
}
