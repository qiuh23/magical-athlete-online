# Leaf designs: repository SVGs actually viewed, plus registered traits.
# Original author's gamepiece PNG archive was unavailable for this rebuild.
def leaf_ref(text):return 'Repository SVG actually viewed; registered traits: '+text+'. Original author PNG not obtained during this rebuild; depth, underside/back and tailoring are project design.'
def leaf_catfish():
 body=union([O('blue',(0,.24,0),(.18,.20,.13)),O('blue',(0,.42,0),(.17,.14,.12))],'rounded-catfish',.008,.3)
 O('paper',(0,.20,.11),(.13,.14,.025),'pale-belly')
 for d in [-1,1]:
  loft('blue',[(d*.11,.48,0,.05,.04),(d*.16,.64,-.01,.003,.003)],'catfish-ear-fin',14);eye(d*.065,.44,front_at(body,d*.065,.44)+.001,.033)
  for y,dy in [(.30,.04),(.26,-.035)]:L('paper',[(d*.045,y,.13),(d*.17,y+dy,.17),(d*.27,y+dy*1.3,.14)],.007,'long-white-whisker',taper=[1,.9,.04])
 O('pink',(0,.34,.14),(.028,.019,.018),'pink-catfish-nose')
 L('blue',[(0,.16,-.10),(.17,.17,-.19),(.20,.38,-.20),(.14,.58,-.15)],.045,'upright-curled-tail',taper=[1.3,1.2,.85,.5])
 fin('blue',[(.14,.54,-.15),(.08,.72,-.14),(.27,.71,-.17),(.20,.60,-.17)],'split-tail-fin',.035)
 for d in [-1,1]:fin('blue',[(d*.07,.12,.01),(d*.15,.015,.065),(d*.04,.025,.11)],'grounded-ventral-fin',.025)
 return leaf_ref('blue catfish with cream belly, catlike head, long white whiskers and upright curled tail')
def leaf_dummy():
    for d, hip, knee, ankle in [
        (-1,(-.07,.33,0),(-.123,.203,.069),(-.15,.064,.117)),
        (1,(.07,.33,0),(.148,.22,-.053),(.17,.064,-.13)),
    ]:
        sole(ankle[0],z=ankle[2]+.024,color='dark',w=.057,length=.079)
        satin(L('yellow',[hip,knee],.05,'segmented-thigh'))
        matte(O('ink',knee,(.048,.049,.047),'knee-ball-joint'))
        satin(L('yellow',[knee,ankle],.037,'shin-guard',taper=[.90,1.12]))
        gloss(O('grey',(knee[0]+d*.041,knee[1],knee[2]),(.014,.025,.025),'knee-pin'))
    satin(loft('yellow',[(0,.26,0,.096,.074),(0,.33,0,.14,.09),(0,.47,0,.159,.101),
                         (-.023,.55,.019,.13,.083),(-.033,.57,.02,.07,.055)],'mannequin-torso',24))
    matte(band('ink','waist-suspension',(0,.346,0),.129,.088,.014))
    h=satin(O('yellow',(-.06,.704,.026),(.128,.138,.10),'crash-test-head'))
    matte(O('ink',(-.042,.576,.019),(.05,.045,.047),'neck-joint'))
    gloss(O('dark',(-.069,.696,.115),(.104,.035,.028),'instrument-visor'))
    for x in [-.116,-.021]:
        gloss(O('aqua',(x,.700,.137),(.025,.013,.008),'visor-reflection'))
    face_grin(h,-.062,.640,.048,.008,corners=.003)
    for x,y,z,r in [(-.009,.446,.106,.073),(-.06,.779,.116,.044)]:
        gloss(O('ink',(x,y,z),(r,r,.018),'quadrant-medallion'))
        for a0 in [0,math.pi]:
            sector=[(x,y,z+.019)]+[(x+r*.86*math.cos(a0+i*math.pi/16),
                                     y+r*.86*math.sin(a0+i*math.pi/16),z+.019) for i in range(9)]
            gloss(fin('yellow',sector,'yellow-quadrant',.009))
    for shoulder, elbow, wrist in [((-.155,.51,.016),(-.22,.62,.108),(-.101,.683,.217)),
                                    ((.128,.502,-.01),(.234,.385,-.089),(.287,.334,-.012))]:
        for joint in [shoulder,elbow]:
            matte(O('ink',joint,(.05,.05,.05),'arm-ball-joint'))
        satin(L('yellow',[shoulder,elbow],.040,'upper-arm'))
        satin(L('yellow',[elbow,wrist],.034,'forearm',taper=[.93,1.14]))
        satin(O('yellow',wrist,(.045,.040,.039),'bracing-hand'))
    return leaf_ref('segmented crash mannequin with a shielding arm, staggered feet, visor and two quadrant targets')

def leaf_horse():
 O('blue',(0,.30,-.04),(.15,.13,.22),'horse-barrel')
 for d in [-1,1]:
  for z in [-.17,.10]:L('blue',[(d*.11,.30,z),(d*.12,.14,z),(d*.12,.045,z+.015)],.025,'horse-leg');O('ink',(d*.12,.03,z+.025),(.038,.03,.045),'black-hoof')
 loft('blue',[(0,.32,.10,.09,.07),(0,.50,.11,.095,.075),(0,.66,.12,.075,.065)],'upright-horse-neck',22)
 h=loft('blue',[(0,.49,.14,.08,.07),(0,.60,.15,.11,.10),(0,.73,.13,.10,.08),(0,.77,.12,.06,.05)],'long-horse-head',22)
 O('grey',(0,.515,.22),(.09,.06,.07),'grey-horse-muzzle')
 for d in [-1,1]:
  O('ink',(d*.035,.52,.282),(.01,.018,.005),'horse-nostril');eye(d*.055,.66,front_at(h,d*.055,.66)+.001,.024);loft('blue',[(d*.065,.72,.10,.025,.02),(d*.085,.86,.08,.002,.002)],'horse-ear',12)
 for y in [.42,.48,.54,.60,.66,.72]:L('ink',[(0,y,.045),(0,y+.02,-.025)],.027,'black-mane-lock',taper=[1,.1])
 L('ink',[(0,.35,-.23),(.08,.31,-.30),(.10,.15,-.30)],.035,'horse-tail',taper=[.8,1,.1])
 return leaf_ref('blue four-legged horse, long face, black mane/tail, grey muzzle and dark hooves')
def leaf_filmmaker():
 for d in [-1,1]:sole(d*.08,color='yellow');loft('blue',[(d*.08,.04,0,.045,.05),(d*.08,.26,0,.055,.055)],'jeans-leg',16)
 loft('paper',[(0,.23,0,.13,.09),(0,.43,0,.13,.085),(0,.50,0,.08,.055)],'white-film-shirt',22)
 h=loft('pink',[(0,.47,0,.06,.05),(0,.54,0,.11,.08),(0,.66,0,.12,.085),(0,.72,0,.065,.05)],'filmmaker-head',22);eyes_on(h,.63,.043,.023);O('pink',(0,.575,.095),(.028,.027,.025),'film-nose')
 for i in range(6):x=-.10+i*.04;L('green',[(x,.70,0),(x-.02,.81+.02*(i%2),-.01),(x+.025,.78,.01)],.025,'spiky-green-hair',taper=[1,1,.1])
 for d in [-1,1]:L('paper',[(d*.10,.44,0),(d*.18,.36,.03),(d*.17,.51,.12)],.027,'camera-holding-sleeve');O('pink',(d*.17,.51,.12),(.027,.03,.025),'camera-hand')
 B('grey',(.17,.59,.13),(.18,.17,.10),'held-movie-camera')
 for x in [.115,.225]:O('ink',(x,.71,.13),(.06,.06,.025),'held-camera-reel');O('grey',(x,.71,.157),(.036,.036,.006),'held-reel-center')
 K('ink',(.17,.59,.205),.04,.045,.06,'held-lens',rot=(math.pi/2,0,0))
 return leaf_ref('green-haired pink filmmaker, white shirt/light-blue jeans, yellow boots and volumetric grey twin-reel movie camera')
def leaf_kangaroo():
 body=loft('orange',[(0,.11,0,.11,.09),(0,.28,-.02,.16,.12),(0,.43,0,.12,.09),(0,.56,0,.07,.06)],'kangaroo-torso',24)
 O('cream',(0,.28,.09),(.105,.11,.025),'cream-pouch');L('brown',[(-.08,.32,.112),(0,.30,.13),(.08,.32,.112)],.005,'pouch-opening')
 h=O('orange',(0,.62,0),(.115,.12,.09),'kangaroo-head');O('cream',(0,.565,.09),(.08,.04,.05),'kangaroo-muzzle');O('ink',(0,.59,.13),(.027,.022,.02),'kangaroo-nose');eyes_on(h,.65,.043,.022)
 for d in [-1,1]:
  loft('orange',[(d*.065,.70,0,.035,.027),(d*.10,.92,-.01,.025,.018),(d*.11,.97,-.01,.003,.003)],'long-kangaroo-ear',14);L('cream',[(d*.075,.75,.025),(d*.10,.92,.01)],.01,'pale-inner-ear')
  O('orange',(d*.12,.15,-.015),(.08,.10,.08),'haunch');O('orange',(d*.13,.035,.08),(.055,.035,.14),'long-kangaroo-foot');L('orange',[(d*.10,.44,0),(d*.15,.35,.06),(d*.075,.32,.12)],.022,'short-kangaroo-arm')
 L('orange',[(0,.19,-.08),(.05,.10,-.21),(.17,.025,-.30),(.24,.02,-.28)],.042,'long-support-tail',taper=[1.4,1,.6,.03])
 return leaf_ref('orange kangaroo with long upright ears, cream pouch, powerful haunches, long feet and support tail')
def leaf_shark():
    satin(loft('blue',[(0,.015,-.014,.076,.076),(0,.13,0,.135,.115),
                       (0,.39,-.013,.155,.13),(0,.55,-.017,.13,.115)],'shark-body',24))
    matte(loft('ink',[(0,.139,.001,.156,.137),(0,.28,-.003,.178,.150),
                      (0,.397,-.011,.177,.152),(0,.475,-.016,.157,.137),
                      (0,.492,-.015,.143,.124)],'pinstripe-waistcoat',22))
    for dx in (-.103,-.057,.057,.103):
        matte(L('grey',[(dx,.191,.142-abs(dx)*.18),(dx*1.12,.315,.151-abs(dx)*.26),
                         (dx,.443,.136-abs(dx)*.24)],.004,'tailored-pinstripe'))
    for d in (-1,1):
        matte(fin('dark',[(d*.109,.481,.102),(d*.02,.439,.138),(d*.063,.376,.135),
                          (d*.123,.448,.105)],'rolled-suit-lapel',.018))
    gloss(fin('red',[(0,.454,.135),(.023,.426,.14),(.011,.417,.141),(.029,.30,.145),
                     (0,.267,.151),(-.027,.30,.145),(-.011,.417,.141),(-.022,.43,.14)],'red-silk-tie',.017))
    head=satin(loft('blue',[(0,.462,.027,.102,.102),(0,.545,.018,.174,.142),
                           (0,.637,.003,.162,.152),(0,.715,-.024,.112,.104),
                           (0,.748,-.045,.038,.052)],'sleek-shark-head',26))
    satin(loft('aqua',[(0,.549,.077,.155,.074),(0,.579,.134,.145,.103),
                       (0,.624,.109,.102,.124),(0,.649,.047,.045,.09)],'triangular-upper-snout',22))
    satin(O('blue',(0,.477,.117),(.147,.044,.112),'sculpted-lower-jaw'))
    mouth_volume(0,.535,.167,.129,.045,corners=.033,
                 follow=lambda x,y:.182-.56*abs(x),name='closed-jaw-interior')
    for i in range(7):
        x=(i-3)*.029
        y=.568+1.35*x*x
        z=.208-.50*abs(x)
        gloss(fin('paper',[(x-.014,y,z),(x+.014,y+.002,z),(x+.002,y-.03,z+.004)],'upper-jaw-tooth',.013))
    for i in range(5):
        x=(i-2)*.035
        y=.505+1.3*x*x
        z=.217-.37*abs(x)
        gloss(fin('paper',[(x-.014,y,z),(x+.015,y,z),(x+.003,y+.021,z+.003)],'lower-jaw-tooth',.012))
    for d in (-1,1):
        eye(d*.087,.645,front_at(head,d*.087,.645)+.011,.031,pupilx=-d*.004)
    satin(fin('blue',[(0,.38,-.10),(0,.64,-.264),(0,.59,-.14),(0,.57,-.066)],'swept-dorsal-fin',.043))
    satin(L('blue',[(0,.13,-.075),(.019,.113,-.193),(-.045,.184,-.259)],.057,'curving-shark-tail',taper=[1.25,.8,.5]))
    satin(fin('blue',[(-.044,.161,-.245),(-.084,.32,-.267),(.034,.239,-.3),
                      (.083,.203,-.278),(.046,.104,-.312)],'forked-tail-fin',.039))
    satin(fin('blue',[(.115,.44,-.005),(.231,.295,.026),(.197,.252,.092),(.118,.334,.09)],'resting-pectoral-fin',.045))
    satin(fin('blue',[(-.13,.416,.017),(-.246,.371,.10),(-.303,.424,.128),(-.213,.445,.067)],'ledger-holding-fin',.042),bone='body')
    matte(round_box('brown',(-.307,.470,.115),(.156,.185,.068),'held-leather-ledger',.019),bone='body')
    matte(B('cream',(-.307,.47,.137),(.139,.152,.048),'ledger-page-block'),bone='body')
    gloss(B('yellow',(-.358,.475,.163),(.045,.034,.018),'gold-ledger-clasp'),bone='body')
    return leaf_ref('blue shark financier with tailored waistcoat, layered toothy jaw, forked tail and held gold-clasp ledger')

def leaf_wolf():
 O('grey',(0,.27,-.035),(.13,.12,.19),'wolf-torso')
 for d in [-1,1]:
  for z in [-.15,.09]:L('grey',[(d*.10,.27,z),(d*.10,.06,z+.015)],.023,'wolf-leg');O('grey',(d*.10,.035,z+.035),(.035,.035,.055),'wolf-paw')
 h=loft('grey',[(0,.31,.10,.075,.06),(0,.44,.12,.10,.075),(0,.55,.11,.10,.075),(0,.60,.10,.06,.045)],'wolf-head',22)
 O('grey',(0,.425,.20),(.07,.045,.08),'wolf-long-muzzle');O('ink',(0,.44,.272),(.03,.023,.02),'wolf-nose')
 for d in [-1,1]:
  loft('grey',[(d*.065,.54,.09,.04,.03),(d*.10,.73,.07,.003,.003)],'pointed-wolf-ear',12);eye(d*.05,.52,front_at(h,d*.05,.52)+.001,.024)
  L('paper',[(d*.075,.37,.14),(d*.12,.29,.14),(d*.055,.24,.13)],.028,'pale-chest-ruff',taper=[1,1,.1])
 L('grey',[(0,.31,-.20),(.12,.35,-.29),(.18,.48,-.27)],.033,'raised-wolf-tail',taper=[1,1.2,.1])
 return leaf_ref('grey four-legged wolf with pointed ears, pale chest ruff, black nose and curled raised tail')
def leaf_nepo():
 for x in [-.07,.07]:sole(x,color='pink',w=.04,length=.06)
 loft('paper',[(0,.05,0,.09,.075),(0,.17,0,.14,.10),(0,.24,0,.12,.09)],'leaf-baby-diaper',22)
 torso=loft('pink',[(0,.20,0,.11,.08),(0,.35,0,.12,.09),(0,.43,0,.075,.055)],'leaf-baby-torso',22)
 h=O('pink',(0,.52,0),(.15,.14,.10),'leaf-baby-head');eyes_on(h,.55,.055,.031)
 for d in [-1,1]:O('pink',(d*.145,.52,0),(.035,.04,.025),'baby-ear');L('pink',[(d*.10,.35,0),(d*.19,.29,.03)],.024,'baby-arm')
 O('cream',(0,.465,.105),(.06,.04,.012),'pacifier-shield');L('orange',[(math.cos(i*math.pi/12)*.027,.46+math.sin(i*math.pi/12)*.027,.13)for i in range(25)],.007,'pacifier-ring')
 cap=loft('pink',[(0,.61,0,.15,.105),(0,.65,0,.15,.105),(0,.71,0,.11,.08),(0,.75,0,.04,.03)],'pink-knit-cap',24)
 for x in [-.10,-.05,0,.05,.10]:L('violet',[(x,y,front_at(cap,x,y)+.006)for y in [.63,.66,.68]],.006,'knit-rib')
 L('yellow',[(x,y,front_at(torso,x,y)+.008)for x,y in [(-.09,.38),(-.06,.33),(0,.29),(.06,.33),(.09,.38)]],.009,'gold-necklace');O('yellow',(0,.29,.115),(.027,.027,.01),'gold-medallion')
 return leaf_ref('Leaf-specific pink baby, pink ribbed knit cap, orange pacifier, gold necklace and white diaper; not Second Wind Nepo Baby')
BUILDERS.update({'leaf-catfish':leaf_catfish,'leaf-crash-dummy':leaf_dummy,'leaf-dark-horse':leaf_horse,'leaf-filmmaker':leaf_filmmaker,'leaf-kangaroo':leaf_kangaroo,'leaf-loan-shark':leaf_shark,'leaf-lonely-wolf':leaf_wolf,'leaf-nepo-baby':leaf_nepo})
def leaf_philanthropist():
 for x in [-.065,.065]:sole(x,color='ink');loft('blue',[(x,.04,0,.04,.045),(x,.24,0,.045,.05)],'narrow-trouser',16)
 loft('blue',[(0,.20,0,.11,.075),(0,.39,0,.12,.08),(0,.48,0,.08,.055)],'powder-blue-waistcoat',22)
 fin('paper',[(-.05,.47,.06),(.05,.47,.06),(0,.33,.09)],'shirt-front',.012)
 h=loft('brown',[(0,.46,0,.05,.04),(0,.54,0,.075,.06),(0,.67,0,.075,.065),(0,.73,0,.05,.04)],'narrow-benefactor-head',22);eyes_on(h,.64,.031,.02)
 L('ink',[(-.035,.56,.063),(0,.545,.074),(.035,.56,.063)],.004,'kind-smile')
 loft('blue',[(0,.70,0,.13,.10),(0,.73,0,.13,.10),(0,.75,0,.08,.06),(0,.91,0,.085,.065)],'blue-top-hat',22)
 L('pink',[(-.085,.77,.02),(0,.77,.067),(.085,.77,.02)],.015,'pink-hat-band')
 for d in [-1,1]:L('brown',[(d*.10,.40,0),(d*.18,.32,.025),(d*.23,.40,.07)],.019,'giving-arm');O('brown',(d*.23,.40,.07),(.028,.02,.025),'open-hand')
 O('yellow',(.23,.45,.07),(.04,.045,.012),'held-gold-coin')
 extruded_outline('pink',[(-.23,.415),(-.28,.465),(-.28,.495),(-.25,.515),(-.23,.485),(-.21,.515),(-.18,.495),(-.18,.465)],.025,'held-heart',.07)
 return leaf_ref('narrow brown philanthropist, powder-blue waistcoat/top hat, pink band and held heart/coin')
def leaf_car():
 B('dark',(0,.065,0),(.28,.115,.45),'undercarriage-skid')
 B('red',(0,.168,0),(.29,.16,.405),'formula-chassis')
 loft('red',[(0,.12,.15,.102,.095),(0,.19,.13,.115,.105),(0,.25,.02,.105,.14),(0,.31,-.065,.09,.078)],'race-nose-cone',24)
 B('red',(0,.098,.242),(.44,.041,.084),'front-wing')
 tag_part(B('red',(0,.45,-.212),(.43,.042,.097),'rear-spoiler'),material_tier=MAT_TIER_SATIN)
 for d in [-1,1]:
  L('dark',[(d*.094,.19,-.16),(d*.105,.447,-.215)],.018,'spoiler-strut')
  tag_part(B('red',(d*.213,.452,-.211),(.018,.069,.11),'wing-endplate'),material_tier=MAT_TIER_GLOSSY)
  O('cream',(d*.072,.18,.224),(.027,.022,.018),'headlight')
  for rear,z in enumerate([.15,-.151]):
   wheel=1+int(d>0)+2*rear
   def wheel_part(obj,tier):
    return tag_part(obj,wheel_id=wheel,material_tier=tier,preserve_detail=True)
   wheel_part(K('ink',(d*.191,.11,z),.11,.11,.093,'car-wheel-tire',rot=(0,0,math.pi/2)),MAT_TIER_MATTE)
   wheel_part(K('grey',(d*.239,.11,z),.08,.08,.010,'car-wheel-rim',rot=(0,0,math.pi/2)),MAT_TIER_GLOSSY)
   wheel_part(K('dark',(d*.245,.11,z),.063,.063,.006,'car-wheel-inset',rot=(0,0,math.pi/2)),MAT_TIER_MATTE)
   for i in range(5):
    a=i*math.tau/5
    wheel_part(L('grey',[(d*.25,.11,z),(d*.25,.11+.068*math.cos(a),z+.068*math.sin(a))],.006,'car-wheel-spoke'),MAT_TIER_GLOSSY)
 O('ink',(0,.291,-.055),(.107,.052,.091),'cockpit')
 O('paper',(0,.354,-.057),(.084,.088,.078),'driver-helmet')
 O('dark',(0,.362,.009),(.078,.032,.020),'driver-visor')
 fin('yellow',[(-.024,.25,.13),(.024,.25,.13),(.014,.198,.213),(-.014,.198,.213)],'hood-stripe',.01)
 return leaf_ref('red open-wheel racer with rubber tires, metal spokes, high rear wing, helmeted driver and front headlights')
def leaf_survivor():
    for x,z,y in [(-.124,.078,.212),(.091,-.066,.232)]:
        satin(O('orange',(x,.039,z+.037),(.066,.035,.088),'bare-castaway-foot'))
        satin(L('orange',[(x,.06,z),(x*1.04,.15,z+.014),(x*.7,y,0)],.037,'muscular-castaway-leg'))
    satin(loft('orange',[(0,.21,0,.093,.075),(0,.33,0,.126,.084),
                         (-.021,.436,.012,.152,.103),(-.029,.492,.01,.073,.063)],'weathered-castaway-torso',22))
    matte(band('brown','woven-skirt-belt',(0,.253,0),.106,.079,.017))
    for i in range(13):
        a=i*math.tau/13
        p=Vector((math.cos(a),0,math.sin(a)))
        q=Vector((-p.z,0,p.x))
        verts=[tuple(p*.10+q*.022+Vector((0,.266,0))),tuple(p*.109-q*.023+Vector((0,.255,0))),
               tuple(p*(.16+.012*(i%2))+q*.013+Vector((0,.108+.022*(i%3),0)))]
        matte(fin('green' if i%3 else 'olive',verts,'tattered-grass-leaf',.016))
    h=satin(O('orange',(-.038,.613,.011),(.122,.134,.105),'sun-tanned-castaway-head'))
    eyes_on(h,.633,.045,.022,cx=-.038)
    gloss(O('orange',(-.045,.598,.114),(.034,.029,.032),'weathered-nose'))
    for i in range(7):
        x=-.141+i*.033
        flare=.016*(i-3)/3
        matte(L('brown',[(x,.557+.015*abs(i-3),.091),(x+flare,.513,.119),
                         (x*.69-.021,.462+.006*abs(i-3),.076)],
                .031,'layered-beard-lock',taper=[.71,1,.07]))
    mouth_volume(-.042,.541,.133,.053,.012,corners=.006,name='castaway-grin')
    for d in [-1,1]:
        matte(L('brown',[(-.043+d*.012,.568,.117),(-.045+d*.055,.572,.128),
                         (-.046+d*.084,.547,.111)],.019,'divided-moustache',taper=[.6,1,.07]))
    for i in range(7):
        a=i*math.tau/8
        x=-.039+.11*math.cos(a);z=.074*math.sin(a)-.034
        matte(L('brown',[(x,.695,z),(x*1.1,.631,z-.04),(x*1.05-.02,.535+(i%3)*.019,z-.06)],
                .039,'shaggy-hair-lock',taper=[.72,1,.10]))
    matte(band('green','woven-leaf-headband',(-.038,.695,.005),.116,.099,.016,phase=.013))
    for x in [-.118,-.058,.004,.061]:
        matte(fin('olive',[(x-.025,.694,.093),(x+.011,.725,.085),(x+.032,.705,.096)],'headband-leaf',.013))
    arm_pose('orange','orange',[(-.15,.424,.013),(-.229,.342,.061),(-.227,.369,.173)],.038,'forward-castaway-arm',cloth=False)
    arm_pose('orange','orange',[(.113,.428,0),(.179,.350,.059),(.239,.475,.086)],.036,'spear-gripping-arm',grip=True,cloth=False)
    matte(L('brown',[(.115,.09,.113),(.239,.475,.086),(.338,.808,.06)],.015,'held-spear-wood'),bone='body')
    gloss(fin('grey',[(.327,.783,.06),(.31,.828,.062),(.366,.925,.053),
                    (.381,.824,.06)],'held-stone-spearhead',.027),bone='body')
    matte(band('cream','spear-binding',(.338,.811,.06),.021,.02,.007),bone='body')
    return leaf_ref('sun-tanned castaway with layered beard, woven leaves and an outward tilted spear')

def leaf_sore():
    for x,z,end in [(-.11,.086,.196),(.101,-.083,.265)]:
        sole(x,z=z,color='red',w=.072,length=.102)
        matte(L('blue',[(x,.052,z),(x*1.2,.15,z*.76),(x*.7,end,0)],.055,'stomping-trouser'))
    matte(loft('blue',[(.019,.18,0,.131,.103),(.027,.29,.018,.175,.118),
                        (-.006,.438,.029,.161,.105),(-.053,.48,.035,.10,.065)],'stomping-jacket',24))
    h=satin(O('orange',(-.061,.596,.058),(.154,.137,.126),'leaning-sulk-head'))
    for x in [-.118,-.007]:
        eye(x,.623,front_at(h,x,.623)+.004,.028,pupilx=.004)
    for d in [-1,1]:
        satin(L('brown',[(-.06+d*.117,.667,.12),(-.06+d*.066,.661,.172),(-.06+d*.011,.632,.182)],
                .022,'heavy-V-brow',taper=[.70,1,.94]),detail=True)
    satin(O('orange',(-.057,.586,.18),(.064,.041,.055),'jutting-nose'))
    face_grin(h,-.063,.536,.086,.018,corners=-.019)
    satin(O('pink',(-.065,.513,.173),(.081,.029,.033),'pouting-lower-lip'),detail=True)
    matte(L('cream',[(-.109,.46,.11),(.003,.408,.154),(.096,.452,.111)],.017,'folded-jacket-collar'))
    arm_pose('blue','orange',[(-.144,.433,.028),(-.195,.336,.134),(.003,.355,.182)],.05,'arm-crossed-over-chest')
    arm_pose('blue','orange',[(.15,.423,.023),(.225,.318,.043),(.246,.221,.101)],.046,'low-clenched-arm',grip=True)
    gloss(fin('yellow',[(.238,.177,.143),(.302,.183,.136),(.326,.124,.153),
                      (.286,.080,.164),(.245,.115,.161),(.266,.136,.16)],'held-broken-medal',.023),bone='body')
    matte(L('red',[(.254,.218,.128),(.264,.182,.153),(.289,.163,.149)],.013,'torn-medal-ribbon'),bone='body')
    return leaf_ref('stomping sulk with crossed arm, heavy V-brows, a jutting lip and a broken medal')

def leaf_spirit():
    matte(loft('violet',[(0,0,0,.153,.104),(-.018,.023,-.014,.218,.141),
                          (-.01,.062,-.023,.192,.128),(.036,.094,-.03,.106,.091)],'smoky-base-plinth',28))
    for x,z,r in [(-.149,.02,.081),(-.079,-.06,.10),(.117,.014,.084),(.06,.067,.066)]:
        matte(O('ink',(x,.052,z),(r,.045,r*.76),'low-smoke-billow'))
    body=satin(loft('orange',[(.068,.047,-.033,.05,.039),(.102,.132,-.025,.069,.053),
                              (.032,.23,-.008,.10,.076),(-.049,.35,0,.151,.109),
                              (-.026,.505,.006,.168,.114),(.007,.642,-.016,.104,.084),
                              (.072,.741,-.052,.064,.052),(.066,.835,-.061,.019,.017)],'swirling-phantom-cloak',26))
    for color,points,w in [
        ('orange',[(-.068,.465,-.052),(-.143,.681,-.072),(-.123,.819,-.068),(-.067,.879,-.047)],.060),
        ('red',[(.029,.50,-.065),(.142,.66,-.098),(.191,.77,-.072),(.161,.872,-.057)],.048),
        ('yellow',[(-.074,.466,.028),(-.107,.58,.041),(-.039,.698,.012),(.007,.814,-.024)],.044),
        ('red',[(.042,.672,-.045),(.082,.835,-.055),(.033,.936,-.051),(-.008,.944,-.047)],.042),
    ]:
        satin(L(color,points,w,'layered-flame-tendril',taper=[1.2,1,.63,.025]))
    for d in [-1,1]:
        x=-.027+d*.066
        z=front_at(body,x,.497)
        satin(O('red',(x,.504,z+.001),(.061,.038,.014),'sunken-eye-surround'),detail=True)
        gloss(fin('cream',[(x+d*.053,.526,z+.021),(x-d*.049,.498,z+.025),
                           (x-d*.014,.467,z+.023)],'scowling-ectoplasm-eye',.015))
        gloss(O('dark',(x-d*.005,.494,z+.033),(.012,.021,.009),'ectoplasm-pupil'))
    face_grin(body,-.025,.402,.089,.026,corners=.018,skew=.016)
    satin(L('red',[(-.109,.415,.089),(-.066,.384,.118),(.002,.397,.117),(.067,.431,.108)],
            .012,'wavy-ectoplasm-lip'),detail=True)
    for d, path in [(-1,[(-.143,.397,.009),(-.241,.482,.022),(-.273,.583,.059)]),
                    (1,[(.096,.371,.015),(.197,.313,.058),(.274,.367,.131)])]:
        satin(L('orange',path,.046,'ghost-claw-forearm',taper=[1.3,.87,.67]))
        x,y,z=path[-1]
        for i in range(3):
            dy=(i-1)*.032
            satin(L('yellow',[(x,y+dy*.52,z),(x+d*(.047+i*.011),y+.028+dy,z+.007),
                              (x+d*(.076+i*.008),y-.008+dy,z+.045)],.015,'curling-ghost-talon',taper=[1,.68,.03]),detail=True)
    return leaf_ref('layered haunted flame with asymmetric claws, scowling eyes and a smoky ground plinth')

def leaf_thespian():
    sole(-.083,z=.054,color='ink')
    sole(.077,z=-.028,color='ink')
    matte(loft('violet',[(0,.055,0,.10,.076),(0,.24,.007,.143,.09),
                         (-.014,.415,.018,.121,.085),(-.027,.469,.02,.077,.058)],'actor-doublet',22))
    matte(loft('red',[(.026,.061,-.095,.186,.061),(.015,.201,-.074,.177,.074),
                      (-.007,.356,-.068,.155,.081),(-.026,.475,-.022,.104,.069)],'velvet-stage-cape',22))
    matte(ruff((-.027,.472,.020),.055,.133))
    h=satin(O('orange',(-.035,.613,.021),(.117,.139,.097),'stage-actor-head'))
    eyes_on(h,.636,.045,.023,cx=-.035)
    satin(O('orange',(-.044,.598,.117),(.033,.03,.035),'stage-actor-nose'))
    face_grin(h,-.036,.552,.051,.023,skew=.013,teeth=True)
    matte(loft('violet',[(-.033,.713,.008,.118,.098),(-.068,.751,.008,.146,.107),
                         (-.081,.786,.006,.106,.074),(-.082,.796,.006,.055,.045)],'slanted-feathered-beret',24))
    matte(L('yellow',[(-.144,.748,0),(-.207,.825,-.021),(-.181,.897,-.028)],
            .026,'beret-feather',taper=[.57,1,.07]))
    arm_pose('violet','orange',[(-.135,.422,0),(-.19,.327,.063),(-.08,.333,.164)],.041,'hand-to-heart')
    arm_pose('violet','orange',[(.089,.417,.015),(.183,.361,.079),(.283,.512,.121)],.041,'presenting-mask-arm',grip=True)
    matte(L('brown',[(.278,.451,.124),(.292,.614,.134)],.012,'held-mask-handle'),bone='body')
    gloss(O('paper',(.304,.628,.123),(.086,.108,.027),'held-porcelain-comedy-mask'),bone='body')
    for d in [-1,1]:
        gloss(O('ink',(.304+d*.038,.653,.146),(.022,.013,.008),'mask-eye-recess'),bone='body')
    mouth_volume(.302,.597,.139,.046,.018,corners=.021,name='porcelain-mask-smile',bone='body')
    gloss(O('paper',(.302,.627,.15),(.015,.02,.014),'mask-sculpted-nose'),bone='body')
    return leaf_ref('ruffled actor with a plumed beret, hand to heart and raised porcelain comedy mask')

def leaf_toucan():
 loft('pink',[(0,.11,0,.09,.075),(0,.26,-.02,.14,.10),(0,.44,0,.12,.085),(0,.56,.01,.10,.075),(0,.64,0,.05,.04)],'pink-toucan-body',24)
 O('yellow',(0,.51,.07),(.095,.10,.025),'yellow-face-patch')
 for x in [-.04,.04]:eye(x,.56,.095,.022)
 # Oversized beak points forward with two tapered sections, not a flat triangle.
 O('blue',(.02,.49,.17),(.085,.065,.13),'large-blue-beak');O('orange',(.035,.48,.285),(.06,.048,.055),'orange-beak-tip')
 L('ink',[(-.05,.47,.19),(0,.46,.28),(.07,.47,.28)],.004,'beak-seam')
 for d in [-1,1]:
  O('pink',(d*.10,.29,-.005),(.035,.10,.07),'pink-folded-wing');L('ink',[(d*.05,.14,0),(d*.06,.025,.02)],.013,'toucan-leg')
  for dx in [-.025,0,.025]:L('ink',[(d*.06,.02,.025),(d*.06+dx,.01,.08)],.008,'toucan-toe')
 L('pink',[(0,.22,-.07),(0,.13,-.20)],.04,'toucan-tail',taper=[1,.1])
 return leaf_ref('pink toucan, yellow face patch, oversized blue beak with orange tip, dark feet and folded wings')
def leaf_triangle():
    satin(extruded_outline('yellow',[(-.223,.183),(-.207,.157),(.207,.157),(.223,.183),
                                    (.025,.807),(0,.824),(-.021,.815)],.191,'beveled-delta-torso'))
    matte(fin('green',[(-.18,.188,-.099),(.18,.188,-.099),(0,.75,-.099)],'reverse-enamel-insert',.015))
    for d in [-1,1]:
        eye(d*.065,.497,.101,.034,pupilx=.003)
        satin(L('brown',[(d*.105,.571,.099),(d*.063,.568,.108),(d*.032,.549,.109)],
                .013,'confident-angled-brow'),detail=True)
    mouth_volume(.012,.388,.095,.066,.023,corners=.016,skew=.016,name='delta-confident-smile')
    matte(fin('green',[(.054,.337,.097),(.122,.34,.097),(.122,.273,.097),
                       (.09,.251,.097),(.049,.284,.097)],'angular-patch-pocket',.016))
    gloss(O('yellow',(.085,.315,.108),(.013,.013,.006),'pocket-stud'))
    for x,z,y in [(-.117,.046,.17),(.090,-.031,.193)]:
        satin(L('yellow',[(x,y,0),(x*1.17,.056,z)],.025,'weighted-triangle-leg'))
        sole(x*1.17,z=z,color='ink',w=.055,length=.077)
    arm_pose('yellow','yellow',[(-.168,.318,0),(-.263,.302,.022),(-.191,.234,.104)],.028,'arm-akimbo',cloth=False)
    arm_pose('yellow','yellow',[(.173,.322,0),(.239,.345,.022),(.309,.416,.061)],.027,'gesturing-triangle-arm',grip=True,cloth=False)
    matte(round_box('brown',(.351,.432,.079),(.127,.044,.027),'held-wooden-ruler',.011),bone='body')
    for x in [.308,.331,.354,.377,.4]:
        matte(B('cream',(x,.437,.095),(.005,.021,.005),'ruler-tick'),bone='body')
    return leaf_ref('thick yellow delta with green reverse, asymmetric arms, patch pocket and held ruler')

def leaf_zombie():
 for d in [-1,1]:sole(d*.075,color='brown');loft('brown',[(d*.075,.04,0,.045,.05),(d*.075,.25,0,.055,.06)],'zombie-trouser',16)
 loft('blue',[(0,.21,0,.14,.09),(0,.36,0,.13,.085),(0,.48,0,.09,.065)],'torn-blue-shirt',22)
 h=loft('green',[(0,.44,0,.06,.05),(0,.52,0,.105,.08),(0,.66,0,.12,.09),(0,.73,0,.07,.055)],'zombie-head',24)
 for d in [-1,1]:eye(d*.05,.62,front_at(h,d*.05,.62)+.002,.028);L('green',[(d*.10,.42,0),(d*.19,.42,.08),(d*.23,.45,.16)],.022,'outstretched-zombie-arm');O('green',(d*.23,.45,.17),(.03,.025,.025),'zombie-hand')
 O('ink',(0,.525,.09),(.07,.034,.011),'zombie-mouth')
 for x in [-.04,.025]:B('paper',(x,.535,.104),(.024,.02,.011),'uneven-zombie-tooth')
 O('pink',(.035,.735,.015),(.08,.055,.055),'exposed-brain')
 for x in [-.015,.02,.055,.085]:L('violet',[(x,.72,.06),(x-.01,.76,.05),(x,.78,.02)],.005,'brain-fold')
 for x in [-.1,0,.1]:fin('blue',[(x-.025,.25,.08),(x+.025,.25,.08),(x,.18,.07)],'torn-shirt-tab',.014)
 return leaf_ref('green zombie, exposed pink brain patch, torn blue shirt, brown trousers, uneven teeth and outstretched hands')
BUILDERS.update({'leaf-philanthropist':leaf_philanthropist,'leaf-race-car':leaf_car,'leaf-sole-survivor':leaf_survivor,'leaf-sore-loser':leaf_sore,'leaf-spiteful-spirit':leaf_spirit,'leaf-thespian':leaf_thespian,'leaf-toucan':leaf_toucan,'leaf-triangle-man':leaf_triangle,'leaf-zombie':leaf_zombie})
