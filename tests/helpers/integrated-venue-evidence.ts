/** Historical identity is immutable. The finite contact consumers are no
 * longer mounted in rebuilt scenes. Their old reports validate preserved source
 * snapshots, never authorize the new universal non-contact motion. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
const directory='docs/qa/integrated-venue';
const historical:Record<string,string>={
 'src/client/scene/environment/runtime.ts':'74918a8d2df75f27004619fcac7f8a5531c4da586af65c29f399e3211b6e32e7',
 'src/client/scene/environment/layout.ts':'9dd7d51090293ff1fdb4cea733d63c695e4d1c90a83a346e77cb2f2120e1780e',
 'src/client/scene/environment/floodlights.ts':'d62641418c9eebd3f40d04bdaacffa60c83c4cdc4b9af8d36293c36a0615d0df',
};
const sha=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex');
const json=(p:string)=>JSON.parse(readFileSync(p,'utf8'));

/** Phase 2A changed only the shipping GLBs at these paths. Each pair pins the
 * archived declaration and the reviewed replacement bytes, in that order.
 * The historical evidence retains its original scope. The decoded asset,
 * support, remap and controller tests cover the shipping models separately. */
const compressedOrDecimatedHistoricalGlbs: Record<string, readonly [string, string]> = {
 'public/models/environment-rebuilt-v2/bleachers.glb': ['af4d188c511ddf34dcdb6575f543c7baf0a8f6572c2def5a8cf115c8a422e967', 'cb7bc997529fae1883e0c325468c44ce31ad94436af191db215a3610e8e18e41'],
 'public/models/environment-rebuilt-v2/boardwalks_base.glb': ['f842becc1cfdce6c1d050f6ebec23c3463b796ee348d27c56215be600e3728e2', '8795fdf615d823a370585b2ba3e91be07fd8e8083639cb7b33d99265cc8e3938'],
 'public/models/environment-rebuilt-v2/boardwalks_furniture.glb': ['004404c2b23631801e0d2f5765af812a48793ce36b23be0998a24865d7fe7823', 'ced16b6345da598997e86d149551ae7200b039bfed25794f8d179f8e57b23870'],
 'public/models/environment-rebuilt-v2/boardwalks_landscape_reexport_v1.glb': ['60bf7edcac36fc300b06b3dd942c77d90003f4ea1b01987b57f69c048e7c687a', 'c2df7a7177909826344dc5166ab84cdc9739ba97ec83ee3a774754f4552483a2'],
 'public/models/environment-rebuilt-v2/bridges_base.glb': ['43024a1c49c108aeb487b4b797b3c6bb8864538bf54d0ba3b698bf852e0368fe', 'ea04cdd78f2a30a8a77299855515c9f08031f4fca982b9e2aed86cf523ed945b'],
 'public/models/environment-rebuilt-v2/bridges_furniture.glb': ['70e78bf169d74dc55302e7d69db21500e4329078a62532e7765f61a5d5867f61', 'd318543d47f3834160926166a3fcfd3cfa24fdd5e645560a1fad9110caa97b27'],
 'public/models/environment-rebuilt-v2/bridges_landscape_reexport_v1.glb': ['c3d74563b29aa8cb10605dbb5312cfdfc83dc79625db19e4b769b4c9f79be1fb', 'ed6809b8af8e98fe1038253a92cb9a15180b92fde69ede3971ba17f22e8e29a7'],
 'public/models/environment-rebuilt-v2/finish_gate.glb': ['c51312cac07f0743d1ca2377dae8355bfdbeabbcc9044e7d2d9765ac5012eb54', '02929c283cd82850c1358f633bbf7ccbd78577f2e84070043a5ca5394920ed50'],
 'public/models/environment-rebuilt-v2/grandstand_rostrum.glb': ['3891481f58a453a70d56bb6d36c55d5cce5c02a7cfcd2df9261f2bd6f44b475f', '1d6f4b529a8053b7558a0c1698e6f26fc207eac425459f6fd54a7c0432089472'],
 'public/models/environment-rebuilt-v2/official_rostrum.glb': ['ba867c174143cba8c7a2cb1ae8c749f698edec9447e42c67e3777de418ee04d4', '5458bb2bd1d9cecdf724ae8a5d0e20320daf65c53bf16c148b0fcc5998a60cc4'],
 'public/models/environment-rebuilt-v2/officials_kiosk.glb': ['f68de4cb4eac921518e8dfa78307b435cfd78ff8c0d20235ab1b242d726ab887', '646cdcff5e40d87154c1e271ccdd93d189dfa6f69273acbecc73a2e6ba90dd66'],
 'public/models/environment-rebuilt-v2/podium.glb': ['daac91ddfa81acd44013d6560e57cdccf39f87dd867d0737d3ebca190dec890f', 'ff1d4c4e89e16ca6ca655a25d047dc492df0986c5e3741749e4518edf715e247'],
 'public/models/environment-rebuilt-v2/podium_plinth.glb': ['df3165332120872f50ad1ffb325a52f302a98756d3b71967b28918403ddb3f69', 'ab4ef1bfcd7775baa5c37a29e7ec48e66c45879a298c60e3af0b614b847b1873'],
 'public/models/environment-rebuilt-v2/scoreboard.glb': ['019c4166ff445c5aff8ee74ebd9215d74a9efea9aa3746fb88cbdd9c81d7b549', 'e9b4b4dcf1f3058d82524f06fc31496d02aa839510a543b737024a7c64813926'],
 'public/models/environment-rebuilt-v2/spectators.glb': ['b60a7ddb7fdca1993f589e1f48617e5d314456045428f952d9f0ec5e7a198a66', '524cd7aaeb52982ba38587441fc76fee935b5694a28262788ddc4fddbe89a355'],
 'public/models/environment-rebuilt-v2/squiggle_base.glb': ['94b8d55dc02c8034838090102e1e6771e6dc4bf16b5402db25074cddf10f4793', 'f679b495d45ebb81d063436ca1322b3f547468bdae65144a2f43fddbfc9dd9fc'],
 'public/models/environment-rebuilt-v2/squiggle_furniture.glb': ['ffffbfca78e8d7a5da8a77d87d817d477eb1e6510560a96ec5c15e9c00e27596', '333c5217bf13e045994f8644e1fe9484fb9a1e3a64881ff2dc3d8b1eacc7beb1'],
 'public/models/environment-rebuilt-v2/squiggle_landscape_reexport_v1.glb': ['e4dfa74a8e9a1b5e6a58c22fd615b2cdbe5cc2af5a16f427596618f320ff1d08', '6cf83c3b32ca0f6cda7d808fb0b1fdffb3fc82d1a6ac4b468accf48e13b4d24e'],
 'public/models/environment-rebuilt-v2/start_gate.glb': ['76ca081e1fe1407d6b574b3aaee1ff409dff90e838dd0e251a4fdc00bb97831c', '519fd9e354e5b1d4f8c97ec3977c94d0b40b968e4c09d84eb7552c283b6f647f'],
 'public/models/environment-rebuilt-v2/tree_elm_rebuilt_lod2.glb': ['7de3c13954b48a0eb3f2763baaa5c16980a079c5ab5995a955f2a3a89456db58', '2d0f50faca8d4208514506ef1cb4f55e59f5e12c24dcc9b0a550fbaba300e400'],
 'public/models/environment-rebuilt-v2/tree_maple_rebuilt_lod2.glb': ['1bd23283396913472077482436d1493a81fe7ee8ff1edf7105886ca28643df1c', '3dc1ccd7d74a1147849c96fc68ddd45c3a775cf67bc41e25a7217dc518572823'],
 'public/models/environment-rebuilt-v2/tree_sapling_rebuilt_lod2.glb': ['913f328637d1b23bba8603a4cbf48028e0fb957abd3033c31bef0ebab3583f40', '87f8ba9709e86f3e0e6e77a495f345c64ff8679d715cb3a500968622619ece7e'],
 'public/models/floodlights-rebuilt-v3/base.glb': ['1104dfa5c5dbc4181448e43d84559f24bbb2b92334cf2ae3cd64e93466389309', 'e5dbf0dfb13577688fe04a73ade75fddaf62ab7a75ce69968e83dd710316eafa'],
 'public/models/floodlights-rebuilt-v3/housing.glb': ['0b4d0ccb58bc8a7fb4dec5efd4d531cf6dfd80945b5f71163b3cb4fa8fbeaf3a', '3c64bf3128d09eb4cf3ed5e0885bc35f66eb289fdf27f4b63dd9b7947987f1dc'],
 'public/models/floodlights-rebuilt-v3/lenses.glb': ['28cc5396e6e9c9f2b42a05d1a0976131654f92b2b426e5381963c3d6dd5efb32', '478d66239f77c2ace812d17bebd72df6d3909fd940db24036b5c685206c40eae'],
 'public/models/floodlights-rebuilt-v3/pole.glb': ['cbd7f2ee910e5a62ecba3bb229d5585082ca154a6a0b36d44e9ce01cffb46bcd', '12e499951f6c83117a31849c6d1b655586ab5ee29e5d3d20134eaafb4853c5ed'],
 'public/models/floodlights-rebuilt-v3/yoke.glb': ['04b130d8b4d2e12c14974b0485cb025eb364bbfcf2ba88f255db8c6eafad691e', '1628766f1412dbeb58b6b733d8b9579acbc94fed54735497d095596f35398bd7'],
 'public/models/mechanisms/approved_soft_track_tile.glb': ['7ca87e14c06e410144d2e5fbd66303605c2a442f4fae7c0928a62c5eef28c659', 'ec01d07cf47c9f56055fc47556d9b67fa1f88c6323e5352a2d064d40d958583c'],
 'public/models/mechanisms/approved_soft_track_tile_economy.glb': ['0d73be354867c51328be51b9b1028b97d0ed465530c002ee39448fe9b46f7355', '20d23494a149649760f473d230e5b76797f97d17f53642c8922d9a84f8856c89'],
 'public/models/mechanisms/gain_joint_action.glb': ['fcb164ad50bb52d22fa0b3aa66f63d515d40c9fef372060997ae3d62fa0a1fde', '7fba649d7b737380c7d62e798593e4e4685af30fad445f25dbd451c6515ce435'],
 'public/models/mechanisms/loss_joint_action.glb': ['0323a384103f271627786c5c8ef3ba98ac1b488a03e2096c26617442250df0f6', 'ae2fd2029b15f14670cfe563a764d55023f42cdcf1e25d004bc1521d046a7065'],
 'public/models/mechanisms/punch-rebuild-r1.glb': ['aef0b2f39adcbb29eaa3f449e22804093f5efe02e1d0113ca35500cd75cb25b6', '78c901ca30f9e7dacdab11f03150ea6a4b2d48f3eb0b523d7068962b873c008b'],
 'public/models/mechanisms/punch_outboard_joint.glb': ['ff8a8d4431fd08d4cc0111133ad9f0af1ea8abf3197131f5f6c6dfba0d6fa956', '975b04507df0fb24f2b6c905611e67884efe3140ddbd393cb68c9af0b2c1c1cb'],
 'public/models/mechanisms/trip_joint.glb': ['70c96cc02f6db99d9ec8650a81f519a39c526d8485231d632ce2908879165641', 'd3338eddfcde52bb4a19f120d4197b22e7779ea6832af5c5c62383d10e8b984f'],
 'public/models/mechanisms/trip_telescopic_v1.2f331432.glb': ['2f331432d72ef78d33c2aadd355885f25ca9f670d4d7f37b36e0c27b6db1046f', 'e624f4b279b9d4869d0e9e2da6745533ef115096b1916df690034c843f3629b1'],
 'public/models/mechanisms/warp_joint_action.glb': ['bd5122db40a1c86889ee423787d818f278765d0e48ce30cca9f2fcea935a1b19', 'e4b60ede77daf14b67877b827f2b34761ad4db10c972e0f859062a9307faf405'],
 'public/models/stadium-v7/athlete_bleachers.glb': ['ebb0e33254466f0fe2e0ac5ee7efa6f8e3335ebc822454c4f2c9de92757279ea', '77b68096f348e023f0f37edf2fa27afd31c4f18acdb05f8b4a634e59a945cba8'],
 'public/models/stadium-v7/athlete_bunting.glb': ['d3989d31d4cb5599341cebe899036f18b0d2db118eb3e35a67dbaff8c5de9203', '08cbfb221ec2134f75001aab8472e5aceeb99d653be5706e5e3d754b36c2a53f'],
 'public/models/stadium-v7/athlete_infield_plan.glb': ['30d270b36baf1c9ee0035de4852113e8a787b27ba589e50e440ff1f0ddca0f0f', '7ff4ded7de65cab7c6ac4da5adde868d72ebff09e736c28101eb6aa1594acd95'],
 'public/models/stadium-v7/athlete_officials_kiosk.glb': ['14dc284be1cc94c0cf314c51b5da312999c214f731b0a81634e387c50da1457b', '207917103a43b0a1cd71e70c55082eb4e4be1670862fb3308313169352f78f17'],
 'public/models/stadium-v7/athlete_planter.glb': ['f706b413f2744bfc05b6dd9b19a453e1594e7ef6c70f0bddc9e5e7b4332dc1fe', 'eb48e44a27c1efbcd1d8f5d88312ba4fa8e48931a4f3960d13d9bccb2a7de895'],
 'public/models/stadium-v7/athlete_podium.glb': ['e91d607b803de66c90b06a0159932978da97aff5256dc8b30ae57ba6095cea33', '29e03afc8932f93463468ef2ed3543ea563ff6a1d016af5cdaa9247a34c5d884'],
 'public/models/stadium-v7/athlete_scoreboard.glb': ['72f7abebffa864027bf39c1812b877f33365b4536ff2161b9af94b5e82f2c52b', 'f33bf1c260887407d5fc3f12c092a3af9f21344df982a04ebe6aa9eb5bd2b4e7'],
 'public/models/stadium-v7/athlete_spectators_strip.glb': ['b100952a24cc7624d3f3939c45ef57da92d70c5488909f039f35dbecc060b4a6', '2c401e60a796d67ae6ef8d018e47f20d812636f1bef4f5eb1698b88a10fae65a'],
 'public/models/stadium-v7/athlete_start_platform.glb': ['5a8c1701b3cbd1caa9165ebaf57407848570d984c86906a99b853c709524f7f4', 'bac5acc9679683cb3c5d75854a0f115bddb09c820735b66a0a0b1011a778040a'],
 'public/models/stadium-v7/athlete_tile_coral.glb': ['3472d8b6a333087f6c2b2796c3a7fb200a97f8692838b1b88fb8ca48c68c677f', '2bca26bbd00dc41c9486e82f5914275d8edb17df0820c5aa28acdf39dc3aa88a'],
 'public/models/stadium-v7/athlete_tile_neutral.glb': ['652ae6d1f3985ec3b8d285fe857e74c0705940a73b6edbe20a2db3dc43227723', '601d60e7d6bdf680116b1ac8494710ace67438082ef161be6c13e4e63ad915b2'],
 'public/models/stadium-v7/athlete_topiary.glb': ['934655249edbab40f4a6f2ebc4a9c159f07c6bb4417f8e303886b8dfe5e4df69', '0c1a539eaf46b273a7419758d5c17efb3eaab3ce99c217fe4d5654b60547d6be'],
};

export function assertPhase2HistoricalGlb(path: string, expected: unknown, root = '.') {
 const entry = compressedOrDecimatedHistoricalGlbs[path];
 if (!entry) return false;
 const [archive, shipping] = entry;
 assert.equal(expected, archive, 'Unexpected archived GLB digest: ' + path);
 const actual = sha(resolve(root, path));
 assert.ok(actual === archive || actual === shipping, 'Unreviewed GLB bytes: ' + path + ' (' + actual + ')');
 return true;
}

// Appearance builders intentionally evolve independently of these archived
// contact reports. Keep the reports/assets immutable; current route solids,
// retained anchors, visibility and non-contact guards have direct runtime tests.
// This allowlist grants no current geometric or physical-contact authorization.
const presentationChangedInputs=new Set([
 'src/client/scene/environment/runtime.ts','src/client/scene/environment/layout.ts',
 'src/client/scene/environment/seating.ts','src/client/scene/environment/tile-finish.ts',
 'src/client/scene/environment/deck-runtime.ts','src/client/scene/environment/RebuiltScenery.tsx',
]);
const retiredMotionInputs=new Set([
 'src/client/scene/environment/full-coverage.ts',
 'src/client/scene/environment/FullCoverageMechanismLayer.tsx',
 'src/client/scene/Board3D.tsx',
 'tests/helpers/integrated-venue-evidence.ts',
]);
// Keep the pre-Phase 6 actor GLBs that the venue and contact proofs measured.
export const historicalCoachAsset = 'tests/fixtures/integrated-venue-pre-phase6/toy-racers.glb';
export const historicalRacerAssets: Record<string, string> = {
 'public/models/banana/banana.glb':'tests/fixtures/integrated-venue-pre-phase6/banana.glb',
 'public/models/banana/banana-economy.glb':'tests/fixtures/integrated-venue-pre-phase6/banana-economy.glb',
 'public/models/leaf/leaf-race-car.glb':'tests/fixtures/integrated-venue-pre-phase6/leaf-race-car.glb',
 'public/models/second-wind/bite-mark-were.glb':'tests/fixtures/integrated-venue-pre-phase6/bite-mark-were.glb',
 'public/models/second-wind/hog-knight-hog.glb':'tests/fixtures/integrated-venue-pre-phase6/hog-knight-hog.glb',
 'public/models/toy-racers.glb':historicalCoachAsset,
 'public/models/wurstii/wurstii-frogger.glb':'tests/fixtures/integrated-venue-pre-phase6/wurstii-frogger.glb',
};

/** Archived inputs identified by the immutable venue report. */
const archivedSourceInputs:Record<string,string>={
 ...historicalRacerAssets,
 'src/client/scene/pawn-materials.ts':'tests/fixtures/integrated-venue-pre-phase6/pawn-materials.ts.txt',
 // Historical R1 contact proofs measured the centered route before overtaking arcs.
 'src/client/scene/pawn-motion.ts':'tests/fixtures/integrated-venue-pre-phase6/pawn-motion.ts.txt',
 // Pre-turf presentation from d0df757a68519b8499f21ee4e8707b559b2ea9ca.
 'src/client/scene/environment/stadium-turf.ts':'tests/fixtures/integrated-venue-pre-turf/stadium-turf.ts.txt',
 'src/client/scene/DioramaStadium.tsx':'tests/fixtures/integrated-venue-pre-turf/DioramaStadium.tsx.txt',
 // Sources pinned by the venue identity and the older contact certificates.
 'src/client/scene/TopologyStadium.tsx':'tests/fixtures/integrated-venue-pre-phase2/TopologyStadium.tsx.txt',
 'src/client/scene/environment/floodlights.ts':'tests/fixtures/integrated-venue-pre-phase2/floodlights.ts.txt',
 'src/client/scene/toy-model-instance.ts':'tests/fixtures/integrated-venue-pre-phase2/toy-model-instance.ts.txt',
 'src/client/scene/ToyCharacter.tsx':'tests/fixtures/integrated-venue-pre-phase2/ToyCharacter.tsx.txt',
 'scripts/recovery/audit-floodlight-row-sightlines.ts':'tests/fixtures/integrated-venue-pre-phase2/audit-floodlight-row-sightlines.ts.txt',
 // Pre-Phase 2A proof check. The live test now also checks the shipping rig.
 'tests/punch-r1-evidence.test.ts':'tests/fixtures/integrated-venue-pre-phase2/punch-r1-evidence.ts.txt',
 // Pre-Phase 4 safe-area camera framing update; historical venue reports keep original camera bytes.
 'src/client/scene/camera.ts':'tests/fixtures/integrated-venue-pre-phase4/camera.ts.txt',
 'src/client/scene/CameraRig.tsx':'tests/fixtures/integrated-venue-pre-phase4/CameraRig.tsx.txt',
 // Phase 5 adds route-option metadata to the presentation helper.
 'src/client/scene/math.ts':'tests/fixtures/integrated-venue-pre-phase5/math.ts.txt',
};
function archivedInputDigest(path:string,root:string){
 return sha(resolve(root,archivedSourceInputs[path]??path));
}
export function validateIntegratedVenueEvidence(root='.'){
 root=resolve(root);
 const identityPath=resolve(root,directory,'identity-link.json');
 assert.equal(sha(identityPath),'32a72ef757cc9604e7150c55863c5ab92ab00c646d61a961d24149379a6b7c26',identityPath);
 const p=json(identityPath);
 assert.equal(p.schema,'integrated-venue-finite-delta-v1');
 assert.equal(p.historicalR1CurrentContactAuthorization,false);
 assert.deepEqual(p.excludedContactAnchors,['wild:23','wild:24','boardwalks:19','boardwalks:23']);
 assert.equal(p.retainedTripFixtures,20);
 assert.deepEqual(Object.keys(p.sourceDelta).sort(),Object.keys(historical).sort());
 for(const [path,expected] of Object.entries(historical)){
  const entry=p.sourceDelta[path];assert.equal(entry.historicalSHA256,expected);
  assert.equal(sha(resolve(root,entry.historicalSnapshot)),expected);
  if(!presentationChangedInputs.has(path))assert.equal(archivedInputDigest(path,root),entry.currentSHA256);
  assert.equal(p.currentInputs[path],entry.currentSHA256);
 }
 const immutableArtifacts:Record<string,string>={
  'src/client/scene/environment/scene-mechanisms-manifest.json':'95f7d262a34c66d711d3c6ee16dfe4a7e041e120a96e6095990a179681da1705',
  'src/client/scene/environment/parked-fallbacks/manifest.json':'e512144445bde520e9e75c7f684674863bea6e91d625ae0db73cf1c1c7b446a2',
  'docs/qa/punch-r1-contact/release-evidence.json':'015de96de01b9658682e79eea24ca5683609cdc19b9c1a8b4162bb0a6033696d',
 };
 for(const [path,expected] of Object.entries(immutableArtifacts))assert.equal(p.historicalArtifacts[path],expected,path);
 assert.equal(p.evidence.length,17);for(const kind of ['finishes','lights','sightlines'])assert.equal(p.evidence.filter((e:any)=>e.kind===kind).length,1,kind);
 for(const [path,expected] of Object.entries(p.historicalArtifacts))assert.equal(sha(resolve(root,path)),expected,path);
 for(const path of ['src/client/scene/environment/scene-mechanisms-manifest.json','src/client/scene/environment/parked-fallbacks/manifest.json','docs/qa/punch-r1-contact/release-evidence.json'])assert.ok(p.historicalArtifacts[path],path);
 const toyCharacter='src/client/scene/ToyCharacter.tsx';
 const punch=json(resolve(root,'docs/qa/punch-r1-contact/release-evidence.json'));
 assert.equal(archivedInputDigest(toyCharacter,root),punch.inputs[toyCharacter],toyCharacter);
 const board=readFileSync(resolve(root,'src/client/scene/Board3D.tsx'),'utf8');
 assert.doesNotMatch(board,/SceneMechanismController|RevalidatedMechanismLayer|RevalidatedTripLayer|R1PunchLayer/,'Archived certificates must not be reused as current contact authorization');
 for(const [path,expected] of Object.entries(p.currentInputs)){
  const input=retiredMotionInputs.has(path)?`docs/qa/mechanism-motion/historical-main-1e08851/${path}.txt`:path;
  if(assertPhase2HistoricalGlb(path,expected,root))continue;
  if(!presentationChangedInputs.has(path))assert.equal(archivedInputDigest(input,root),expected,path);
 }
 for(const path of ['src/client/scene/environment/seating-clearance.ts','src/client/scene/environment/full-coverage.ts','src/client/scene/environment/tile-finish.ts'])assert.ok(p.currentInputs[path],path);
 const sceneKeys=new Set<string>();let tripFixtures=0;
 for(const item of p.evidence){
  assert.equal(sha(resolve(root,item.path)),item.sha256,item.path);const evidence=json(resolve(root,item.path));
  for(const [key,value] of Object.entries(evidence.inputs))assert.equal(p.currentInputs[key.replace(/^(lighting|environment)\//,'')],value,key);
  if(item.kind==='foundations'){
   const key=evidence.track+':'+evidence.lowQuality;assert.ok(!sceneKeys.has(key));sceneKeys.add(key);
   assert.equal(evidence.failures.length,0,key);assert.equal(evidence.review.length,0,key);assert.deepEqual(evidence.changedDuringRun,[]);
   assert.equal(evidence.auditProtocolSHA256,p.currentInputs['scripts/recovery/audit-integrated-venue-foundations.ts']);
   for(const r of evidence.retainedDomains){assert.ok(['excluded-moved-anchor','aabb-excluded','actual-envelope-volume-excluded','finite-targeted-replay-clear'].includes(r.status),r.key);assert.equal(r.fixedSupportHits?.length??0,0);assert.equal(r.targetedHits?.length??0,0);if(r.status==='finite-targeted-replay-clear')assert.equal(r.targetedSamples,51);}
  }else if(item.kind==='finishes'){
   assert.equal(evidence.solidHits.length,0);tripFixtures=evidence.reports.filter((r:any)=>r.scope==='old-trip-finite').length;assert.equal(tripFixtures,20);
  }else if(item.kind==='lights'){
   assert.equal(evidence.failures.length,0);assert.equal(evidence.support.length,112);assert.deepEqual(evidence.changedDuringRun,[]);
  }else if(item.kind==='sightlines'){
   assert.equal(evidence.blocked.length,0);assert.equal(evidence.reports.length,14);assert.deepEqual(evidence.changedDuringRun,[]);
  }else assert.fail('Unknown evidence kind');
 }
 assert.equal(sceneKeys.size,14);assert.equal(tripFixtures,20);
 for(const map of ['mild','twisty-twirl','bridges','squiggle','boardwalks','whirly-world','wild'])for(const low of [false,true])assert.ok(sceneKeys.has(map+':'+low));
}
export function assertHistoricalVenueInput(path:string,expected:unknown,root='.'){
 if(assertPhase2HistoricalGlb(path,expected,root)){validateIntegratedVenueEvidence(root);return;}
 if(archivedSourceInputs[path] && expected!==historical[path]){
  assert.equal(archivedInputDigest(path,root),expected,path);
  validateIntegratedVenueEvidence(root);return;
 }
 if(!archivedSourceInputs[path] && sha(resolve(root,path))===expected)return;
 if(presentationChangedInputs.has(path)){
  const record=json(resolve(root,directory,'identity-link.json'));
  assert.ok(expected===record.currentInputs[path]||expected===record.sourceDelta[path]?.historicalSHA256,'Input must match an existing archived declaration: '+path);
  validateIntegratedVenueEvidence(root);return;
 }
 assert.equal(expected,historical[path],'Only explicit historical environment inputs may use a delta: '+path);
 assert.ok(historical[path],path);validateIntegratedVenueEvidence(root);
}
