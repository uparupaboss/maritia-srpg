/* ============================================================
   main.js — 起動: 検証用フック（window.GAME）＋初期化
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
window.addEventListener("resize", relayout);
window.addEventListener("orientationchange", relayout);
if (window.matchMedia) {
  var landscapeMq = window.matchMedia(LANDSCAPE_MQ);
  if (landscapeMq.addEventListener) landscapeMq.addEventListener("change", relayout);
  else if (landscapeMq.addListener) landscapeMq.addListener(relayout);
}
if (window.visualViewport) window.visualViewport.addEventListener("resize", relayout);

/* 検証用フック（状態参照のみ） */
window.GAME = {
  get units() { return units; },
  get bases() { return BASES; },
  get supply() { return supply; },
  get turn() { return turn; },
  get over() { return over; },
  get busy() { return busy; },
  get campaign() { return campaign; },
  get nodes() { return NODES; },
  get screenMode() { return screenMode; },
  get battleNode() { return battleNode; },
  resetCampaign: resetCampaign, startBattle: startBattle,
  attackNode: startBattle, concludeBattle: concludeBattle,
  restCampaign: restCampaign, canAttack: canAttack,
  endPlayerPhase: endPlayerPhase,
  aiPlan: aiPlan, homeDefenseFor: homeDefenseFor,
  homeThreatList: homeThreatList, callReinforcement: callReinforcement,
  doAttack: doAttack, canReinforce: canReinforce,
  checkCaptures: checkCaptures, computeSupply: computeSupply,
  terrainAt: terrainAt, baseAt: baseAt, field: field, cellOf: cellOf,
  showGuide: showGuide, hideGuide: hideGuide, layout: layout,
  showStory: showStory, showTitle: showTitle, openTalk: openTalk,
  startStoryReplay: startStoryReplay, finishStoryReplay: finishStoryReplay,
  get storyReplay() { return storyReplay; },
  closeTalk: closeTalk, get prologueActive() { return prologueActive; },
  get talkState() { return talkState; },
  playMarch: playMarch, finishMarch: finishMarch,
  get marchState() { return marchState; },
  pulseLegitimacy: pulseLegitimacy, presentEndOverlay: presentEndOverlay,
  showBattleResult: showBattleResult, showDebugResult: showDebugResult,
  presentResultOverlay: presentResultOverlay, finishResultFx: finishResultFx,
  projectedLegit: projectedLegit,
  get seenGuides() { return seenGuides; },
  get W() { return W; }, get H() { return H; }, get SH() { return SH; },
  get landscapeMode() { return landscapeMode; },
  get YS() { return YS; }, zocR: zocR, unitLabel: unitLabel,
  finishUnit: finishUnit, checkEnd: checkEnd, syncUI: syncUI,
  matchOf: matchOf, gainExp: gainExp, expNeed: expNeed, radiusForTroops: radiusForTroops,
  selectUnit: selectUnit, damageOf: damageOf,
  attackReach: attackReach, inAttackRange: inAttackRange,
  hasLastStand: hasLastStand,
  get sel() { return sel; }, get intentEnemy() { return intentEnemy; },
  coinWantsFace: coinWantsFace, classIconImg: classIconImg,
  get levelUpLog() { return levelUpLog; },
  draw: draw, drawStrategy: drawStrategy, nodeXY: nodeXY,
  updateStrategyUI: updateStrategyUI, positionNodeInfo: positionNodeInfo,
  get SY() { return SY; }, get nodeIconsReady() { return nodeIconsReady; },
  get flagAllyReady() { return flagAllyReady; },
  get flagEnemyReady() { return flagEnemyReady; },
  get fieldBgSrc() { return fieldBgSrc; }, hasPaintedField: hasPaintedField,
  allocHp: allocHp, toggleDeploy: toggleDeploy, dispatchScout: dispatchScout,
  get SKILLS() { return SKILLS; }, get SP_PER_LV() { return SP_PER_LV; },
  skillRankOf: skillRankOf, unitSkill: unitSkill, skillSpent: skillSpent,
  spTotalForLv: spTotalForLv, rosterSpRemaining: rosterSpRemaining,
  totalSpRemaining: totalSpRemaining, rosterSkills: rosterSkills,
  rosterStats: rosterStats, rosterMax: rosterMax,
  computeUnitStats: computeUnitStats, verifyUnitStats: verifyUnitStats,
  mkUnit: mkUnit, get baselineRoute() { return BASELINE_ROUTE; },
  acquireSkill: acquireSkill, resetSkills: resetSkills, toggleEquip: toggleEquip,
  openSkill: openSkill, closeSkill: closeSkill, renderSkill: renderSkill,
  get CLASSES() { return CLASSES; }, get CLASS_CHANGE_LV() { return CLASS_CHANGE_LV; },
  rosterClass: rosterClass, equipSlots: equipSlots,
  classChangeCount: classChangeCount, skillCost: skillCost,
  rosterEquipped: rosterEquipped, equippedSkills: equippedSkills,
  equippedIds: equippedIds, activeSkills: activeSkills,
  classAbilityIds: classAbilityIds, isClassSkill: isClassSkill,
  openClass: openClass, closeClass: closeClass, renderClass: renderClass,
  classChange: classChange, fxFor: fxFor, unitFx: unitFx,
  terrainCostFor: terrainCostFor, terrainDefFor: terrainDefFor,
  rosterRadiusAt: rosterRadiusAt, enemySkillsFor: enemySkillsFor,
  get levelUpQueue() { return levelUpQueue; },
  get levelUpCurrent() { return levelUpCurrent; },
  tryShowLevelUp: tryShowLevelUp, closeLevelUp: closeLevelUp,
  revealLevelUp: revealLevelUp, queueLevelUp: queueLevelUp,
  get formationSelIndex() { return formationSelIndex; },
  selectFormationUnit: selectFormationUnit,
  get LEGIT_INIT() { return LEGIT_INIT; },
  changeLegitimacy: changeLegitimacy, legitimacyEnding: legitimacyEnding,
  legitStats: legitStats, updateLegitUI: updateLegitUI,
  intelKnown: intelKnown, scoutTurnsFor: scoutTurnsFor,
  saveGame: saveGame, loadGame: loadGame, hasSave: hasSave,
  openFormation: openFormation, closeFormation: closeFormation,
  openHelp: openHelp, closeHelp: closeHelp, helpCats: helpCats,
  say: say, confirmTwice: confirmTwice, disarmConfirm: disarmConfirm,
  se: se, SE: SE, get seOn() { return seOn; }, get seLog() { return seLog; },
  BGM: BGM, get bgmOn() { return bgmOn; },
  bgmSetScene: bgmSetScene, bgmSyncScene: bgmSyncScene,
  bgmSceneForState: bgmSceneForState,
  bgmStartResult: bgmStartResult, bgmReleaseResult: bgmReleaseResult,
  get resultBgmHold() { return resultBgmHold; },
  get resultBgmKind() { return resultBgmKind; },
  get enemyTurnActive() { return enemyTurnActive; },
  get seNames() { return SE.names(); },
  get armState() { return armState; },
  renderFormation: renderFormation, deployedIndices: deployedIndices,
  isRecruited: isRecruited, rosterAvailable: rosterAvailable,
  availableRosterIndices: availableRosterIndices,
  availableRosterCount: availableRosterCount,
  nodeHasRecruit: nodeHasRecruit, grantRecruit: grantRecruit,
  showRecruit: showRecruit, closeRecruit: closeRecruit,
  recruitIndex: recruitIndex, recruitName: recruitName,
  get ALLY_ROSTER() { return ALLY_ROSTER; },
  normalizeCampaign: normalizeCampaign, migrateOldRoster: migrateOldRoster,
  get DEPLOY_MAX() { return DEPLOY_MAX; },
  deployMaxFor: deployMaxFor, separateInitialUnits: separateInitialUnits,
  startChapter2: startChapter2, setChapter: setChapter,
  get gim() { return gim; }, gimActionFor: gimActionFor,
  gimDoAction: gimDoAction, gimVisible: gimVisible,
  inPursuit: inPursuit, deployCap: deployCap,
  get ALLY_SLOTS() { return ALLY_SLOTS; },
  get ENEMY_SLOTS() { return ENEMY_SLOTS; },
  get battleDeployed() { return battleDeployed; },
  get debugMode() { return debugMode; },
  get debugTainted() { return debugTainted; },
  setDebugMode: setDebugMode, toggleDebugPanel: toggleDebugPanel,
  debugStartBattle: debugStartBattle, debugSetLv: debugSetLv,
  debugSaveBlocked: debugSaveBlocked,
  grid: grid, clear: clear
};

layout();
resetCampaign(true);   /* 起動時はタイトル画面から（はじめから／つづきから） */
showTitle();
renderFormation();
/* シェルの表示領域が後から確定する端末でも下部バーを覆わないよう再計算 */
setTimeout(relayout, 350);
window.addEventListener("load", relayout);
