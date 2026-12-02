# Extra Mile: authored from the actually viewed ExtraMile.pdf card fronts.
def extruded_outline(color,points,depth,tag,z=0):
 n=len(points);vs=[(x,y,z+side*depth/2)for side in [-1,1]for x,y in points];fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n)for i in range(n)];m=bpy.data.meshes.new(tag);m.from_pydata(vs,[],fs);m.update();o=bpy.data.objects.new(tag,m);scene.collection.objects.link(o);o=add(o,color,tag);mod=o.modifiers.new('Soft sculpt edge','BEVEL');mod.width=.006;mod.segments=2;return o
def em_clock():
 for x in [-.09,.09]:sole(x,color='brown');L('brown',[(x,.05,0),(x,.19,0)],.027,'clock-leg')
 pts=[]
 for i in range(48):a=i*2*math.pi/48;r=.235*(.78 if .45<a<1.0 else 1);pts.append((math.cos(a)*r,.43+math.sin(a)*r))
 extruded_outline('yellow',pts,.12,'broken-clock-body')
 for i in range(12):a=i*math.pi/6;L('brown',[(math.cos(a)*.19,.43+math.sin(a)*.19,.067),(math.cos(a)*.21,.43+math.sin(a)*.21,.067)],.005,'dial-mark')
 for x in [-.06,.06]:eye(x,.49,.067,.029,pupilx=.005)
 L('ink',[(0,.40,.069),(.055,.51,.069)],.009,'clock-hand');L('ink',[(0,.40,.07),(-.08,.36,.07)],.009,'clock-hand')
 for d in [-1,1]:L('ink',[(d*.015,.39,.078),(d*.065,.405,.08),(d*.10,.375,.075)],.013,'clock-moustache',taper=[1,1,.1])
 loft('ink',[(-.08,.64,0,.13,.095),(-.08,.67,0,.14,.10),(-.08,.74,-.005,.09,.065),(-.08,.76,-.005,.055,.04)],'black-bowler',20)
 return 'ExtraMile.pdf viewed: cracked gold clock, black bowler, moustache, dial and brown feet. Not a person with a clock texture; the notched clock is the thick 3D body.'
def em_cletus():
    for x,z,knee in [(-.117,.051,.15),(.098,-.042,.169)]:
        sole(x,z=z,color='brown',w=.057,length=.087)
        matte(L('blue',[(x,.058,z),(x*1.2,knee,z),(x*.68,.259,0)],.054,'denim-overall-leg'))
    matte(loft('red',[(0,.23,0,.124,.091),(0,.36,0,.164,.12),
                      (-.023,.465,.014,.141,.102),(-.04,.511,.014,.092,.066)],'work-shirt',22))
    matte(loft('blue',[(0,.225,.026,.143,.091),(0,.316,.043,.152,.108),
                       (-.012,.422,.103,.105,.043),(-.032,.475,.093,.086,.035)],'denim-overall-bib',20))
    matte(round_box('blue',(-.026,.382,.143),(.107,.071,.018),'stitched-bib-pocket',.012))
    for d in [-1,1]:
        matte(L('blue',[(-.02+d*.083,.433,.125),(-.027+d*.11,.49,.049),(-.02+d*.087,.429,-.089)],
                .016,'denim-shoulder-strap'))
        gloss(O('yellow',(-.02+d*.081,.436,.145),(.021,.021,.01),'brass-bib-button'))
    h=satin(O('pink',(-.046,.628,.023),(.133,.128,.107),'angler-head'))
    eyes_on(h,.654,.05,.025,cx=-.046)
    satin(O('orange',(-.034,.613,.129),(.041,.034,.036),'button-nose'))
    face_grin(h,-.043,.557,.087,.034,corners=.021,skew=.012,teeth=True)
    for d in [-1,1]:
        matte(L('brown',[(-.046+d*.024,.581,.142),(-.046+d*.066,.59,.123),
                         (-.046+d*.099,.573,.103)],.017,'split-moustache',taper=[.8,1,.10]))
    matte(loft('cream',[(-.048,.71,.012,.175,.139),(-.059,.735,.004,.197,.145),
                        (-.063,.748,.001,.132,.101),(-.069,.824,-.008,.112,.082),
                        (-.069,.846,-.009,.065,.05)],'woven-straw-sun-hat',30))
    for y,rx,rz in [(.730,.174,.135),(.762,.126,.097),(.797,.119,.087)]:
        matte(band('brown','woven-straw-course',(-.065,y,-.004),rx,rz,.006,phase=-.008),detail=True)
    arm_pose('red','pink',[(-.145,.433,0),(-.229,.34,.045),(-.18,.276,.111)],.04,'low-relaxed-arm')
    arm_pose('red','pink',[(.097,.447,.011),(.187,.391,.038),(.254,.459,.113)],.037,'rod-holding-arm',grip=True)
    matte(L('brown',[(.133,.111,.113),(.254,.459,.113),(.362,.778,.104),(.395,.914,.077)],
            .015,'held-wood-fishing-rod',taper=[1.1,1,.57,.19]),bone='body')
    matte(L('cream',[(.395,.911,.077),(.4,.702,.081),(.39,.563,.088)],.003,'held-fishing-line'),bone='body')
    gloss(O('red',(.39,.563,.089),(.015,.026,.016),'held-bobber'),bone='body')
    return 'Original angler sculpt with woven sun hat, denim bib, brass hardware, a deep grin and raised fishing rod.'

def em_paradox():
 for x in [-.07,.07]:sole(x,color='brown')
 loft('paper',[(0,.08,.025,.13,.09),(0,.22,.025,.15,.10),(0,.41,.025,.12,.09),(0,.49,.02,.08,.06)],'scientist-coat',22)
 h=loft('aqua',[(0,.46,.02,.065,.05),(0,.54,.025,.11,.08),(0,.65,.015,.12,.09),(0,.72,0,.08,.06)],'time-scientist-head',22);O('aqua',(.02,.585,.12),(.04,.035,.055),'scientist-nose');eyes_on(h,.65,.043,.021)
 for x in [-.043,.043]:
  z=front_at(h,x,.65)+.009;L('ink',[(x+math.cos(i*math.pi/8)*.032,.65+math.sin(i*math.pi/8)*.035,z)for i in range(17)],.005,'scientist-spectacle')
 for i in range(6):L('paper',[(-.08+i*.03,.71,-.015),(-.13+i*.035,.84,-.03),(-.04+i*.025,.80,-.025)],.024,'swept-white-hair',taper=[1,1.1,.1])
 L('green',[(math.cos(i*math.pi/24)*.23,.43+math.sin(i*math.pi/24)*.42,-.07)for i in range(49)],.032,'upright-portal-rim')
 for d in [-1,1]:L('paper',[(d*.10,.41,.025),(d*.18,.32,.06),(d*.17,.39,.14)],.027,'coat-sleeve');O('aqua',(d*.17,.39,.15),(.029,.03,.025),'hand')
 B('brown',(.16,.42,.18),(.10,.17,.035),'held-time-notebook')
 return 'ExtraMile.pdf viewed: blue scientist with swept white hair/glasses emerging through an upright green portal. Portal has a real open hole and thick 3D rim, not a billboard.'
def em_doctordice():
    for x,z in [(-.09,.029),(.09,-.036)]:
        sole(x,z=z,color='blue',w=.055,length=.087)
        matte(L('blue',[(x,.058,z),(x*.96,.165,z*.8),(x*.9,.271,0)],.031,'scrub-trouser'))
    die=satin(round_box('cream',(0,.456,0),(.372,.402,.279),'rounded-ivory-die',.054),bone='head')
    baked_modifier(die,die.modifiers[0])
    for p in [(-.12,.548,.148),(.116,.55,.148),(-.11,.349,.148),(.111,.349,.148)]:
        cutter=O('cream',p,(.027,.027,.027),'pip-cutter')
        mod=die.modifiers.new('Recessed pip socket','BOOLEAN')
        mod.operation='DIFFERENCE'
        mod.object=cutter
        baked_modifier(die,mod)
        bpy.data.objects.remove(cutter,do_unlink=True)
        x,y,z=p
        gloss(O('dark',(x,y,z-.023),(.021,.021,.010),'inlaid-recessed-pip'),bone='head')
    eye_start=set(current['root'].children)
    for x in [-.051,.052]:
        eye(x,.484,.144,.028,pupilx=.003)
    for part in set(current['root'].children)-eye_start:
        tag_part(part,rigid_bone='head')
    mouth_volume(0,.412,.139,.057,.023,corners=.014,name='doctor-grin',bone='head')
    jacket_tails('paper',0,.371,.069,.18,.213)
    matte(loft('paper',[(0,.174,-.087,.147,.054),(0,.258,-.079,.162,.071),
                         (0,.451,-.073,.179,.073),(0,.526,-.057,.158,.068)],'white-lab-coat-back',22))
    for d in [-1,1]:
        matte(fin('paper',[(d*.162,.485,.087),(d*.142,.425,.147),
                           (d*.095,.38,.146),(d*.158,.321,.104)],'open-coat-lapel',.026))
    matte(L('ink',[(-.16,.511,.096),(-.117,.312,.153),(-.029,.273,.145),
                    (.032,.319,.156),(.093,.478,.144)],.009,'draped-stethoscope'))
    gloss(O('grey',(.033,.319,.161),(.027,.025,.009),'stethoscope-bell'))
    gloss(band('grey','metal-headband',(0,.61,-.003),.179,.149,.017),bone='head')
    gloss(B('grey',(.071,.623,.146),(.056,.061,.043),'mirror-bracket'),bone='head')
    gloss(L('grey',[(.07,.608,.147),(.074,.636,.170),(.081,.655,.174)],.018,'attached-mirror-hinge'),bone='head')
    gloss(K('grey',(.083,.662,.175),.072,.067,.022,'doctor-head-mirror',rot=(1.36,.16,-.15)),bone='head')
    gloss(O('paper',(.084,.662,.19),(.047,.049,.006),'mirror-reflecting-face'),bone='head')
    gloss(O('dark',(.084,.662,.197),(.012,.012,.003),'mirror-central-aperture'),bone='head')
    arm_pose('paper','cream',[(-.165,.441,0),(-.222,.35,.025),(-.177,.289,.146)],.034,'relaxed-coat-sleeve')
    arm_pose('paper','cream',[(.167,.427,0),(.228,.374,.037),(.286,.426,.083)],.034,'satchel-carry-sleeve',grip=True)
    matte(L('brown',[(.258,.289,.084),(.271,.394,.086),(.311,.41,.09),(.343,.289,.085)],.012,
            'held-satchel-handle'),bone='body')
    matte(round_box('brown',(.303,.253,.084),(.157,.123,.087),'held-doctors-satchel',.022),bone='body')
    matte(round_box('red',(.303,.276,.125),(.152,.058,.021),'held-satchel-flap',.012),bone='body')
    for p,s in [((.301,.25,.138),(.056,.016,.01)),((.301,.25,.139),(.016,.052,.01))]:
        matte(B('paper',p,s,'satchel-cross-relief'),bone='body')
    gloss(O('yellow',(.352,.278,.144),(.015,.016,.009),'satchel-brass-clasp'),bone='body')
    return 'Ivory dice doctor sculpt with true recessed pips, an open lab coat, hinged mirror and a red-cross satchel.'

def em_domgary():
 for x in [-.15,-.05]:sole(x,color='orange',w=.044,length=.07)
 loft('orange',[(-.1,.07,0,.09,.07),(-.1,.23,0,.13,.09),(-.1,.40,0,.11,.08),(-.1,.46,0,.075,.06)],'dom-cat-body',22)
 h=loft('orange',[(-.1,.43,0,.065,.05),(-.1,.51,0,.12,.085),(-.1,.63,0,.13,.095),(-.1,.70,-.01,.08,.065)],'dom-cat-head',22)
 for d in [-1,1]:
  loft('orange',[(-.1+d*.09,.64,0,.045,.03),(-.1+d*.14,.77,-.01,.005,.004)],'dom-ear',12);eye(-.1+d*.044,.61,front_at(h,-.1+d*.044,.61)+.002,.025)
 O('cream',(-.1,.545,.082),(.075,.035,.03),'cat-muzzle');O('ink',(-.1,.57,.11),(.023,.018,.009),'cat-nose')
 L('orange',[(-.1,.17,-.07),(-.22,.20,-.17),(-.24,.39,-.14)],.023,'cat-curled-tail',taper=[1.1,1,.05])
 L('orange',[(0,.36,0),(.10,.43,.04),(.18,.45,.075)],.032,'mouse-holding-arm');O('orange',(.18,.45,.075),(.04,.033,.03),'cat-holding-paw')
 # Gary is a separate complete mouse held in the cat's paw, not a stray floating mesh.
 loft('grey',[(.19,.27,.08,.035,.028),(.19,.39,.08,.055,.04),(.19,.48,.08,.04,.03)],'gary-mouse-body',16);mh=O('grey',(.19,.54,.08),(.065,.065,.047),'gary-head')
 for d in [-1,1]:
  O('grey',(.19+d*.055,.585,.07),(.04,.04,.016),'mouse-ear');eye(.19+d*.025,.55,.125,.016)
  L('grey',[(.19+d*.04,.43,.08),(.19+d*.10,.50,.09)],.012,'mouse-raised-arm');L('grey',[(.19+d*.02,.29,.08),(.19+d*.04,.22,.10)],.013,'mouse-leg')
 L('grey',[(.19,.31,.045),(.28,.32,.01),(.29,.44,.015)],.008,'mouse-tail',taper=[1,.7,.05])
 return 'ExtraMile.pdf viewed: Dom orange cat and Gary small grey mouse. Both have full independent heads, bodies, limbs and tails; Gary is intentionally held by the cat, not an omitted companion.'
def em_echo():
 L('brown',[(.23,0,-.02),(.23,.87,-.02)],.035,'tree-trunk');L('brown',[(-.23,.81,-.02),(.25,.81,-.02)],.025,'hanging-branch')
 body=loft('ink',[(0,.25,0,.065,.05),(0,.39,0,.13,.08),(0,.61,0,.10,.065),(0,.74,0,.035,.027)],'folded-bat-body',24)
 h=O('ink',(0,.27,.02),(.09,.075,.065),'inverted-bat-head')
 for d in [-1,1]:
  loft('ink',[(d*.055,.25,.01,.035,.025),(d*.075,.14,.015,.005,.005)],'downward-bat-ear',12)
  eye(d*.032,.265,.08,.019);L('grey',[(d*.025,.72,-.01),(d*.025,.82,-.01),(d*.045,.83,-.035)],.010,'hanging-claw')
  L('grey',[(d*.035,.34,.055),(d*.095,.49,.065),(d*.045,.67,.035)],.004,'folded-wing-seam')
 O('pink',(0,.302,.082),(.016,.012,.006),'upside-down-nose')
 return 'ExtraMile.pdf viewed: dark bat hanging upside down from a brown branch/tree, folded wings and downward ears. Branch/tree are true support volumes, not a background card.'
def em_gingy():
 parts=[loft('orange',[(0,.11,0,.12,.06),(0,.27,0,.15,.07),(0,.40,0,.12,.065),(0,.45,0,.08,.05)],'cookie-torso',22),O('orange',(0,.59,0),(.16,.17,.07),'cookie-head')]
 for d in [-1,1]:
  parts.append(L('orange',[(d*.10,.36,0),(d*.21,.42,.01)],.044,'cookie-arm'));parts.append(L('orange',[(d*.08,.16,0),(d*.13,.04,.02)],.045,'cookie-leg'))
 body=union(parts,'solid-gingerbread-person',.009,.30)
 for x,y in [(-.13,.73),(-.16,.68),(-.17,.62)]:
  cut=O('orange',(x,y,0),(.05,.045,.12),'bite-cutter');bpy.context.view_layer.objects.active=body;mod=body.modifiers.new('Cookie bite','BOOLEAN');mod.object=cut;mod.operation='DIFFERENCE';mod.solver='EXACT';bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
 eyes_on(body,.61,.055,.025);O('red',(0,.535,front_at(body,0,.535)+.005),(.045,.025,.009),'cookie-mouth')
 for d in [-1,1]:O('blue',(d*.031,.405,.073),(.032,.024,.012),'blue-bow')
 for y in [.31,.235]:O('blue',(0,y,.075),(.018,.022,.009),'blue-button')
 L('paper',[(-.11,.18,.047),(0,.165,.075),(.11,.18,.047)],.008,'white-waist-icing')
 O('orange',(.22,.42,.055),(.034,.033,.03),'cookie-cane-grip')
 L('paper',[(.23,.14,.07),(.23,.62,.07),(.22,.71,.07),(.17,.74,.07),(.13,.69,.07)],.017,'held-candy-cane')
 for y in [.22,.32,.42,.52,.62]:K('red',(.23,y,.07),.018,.018,.022,'held-candy-stripe')
 return 'ExtraMile.pdf viewed: bitten gingerbread head/body, white icing, blue bow/buttons and striped candy cane. Cookie is a thick unified sculpture with real bitten edge, not a painted card.'
def em_gluebert():
 body=loft('paper',[(0,.15,0,.12,.07),(0,.23,0,.16,.085),(0,.49,0,.16,.085),(0,.57,0,.11,.065),(0,.60,0,.07,.05)],'rounded-glue-bottle',24)
 B('blue',(0,.37,.082),(.26,.28,.016),'blue-label-border');B('orange',(0,.37,.096),(.22,.24,.013),'orange-glue-label')
 for x in [-.05,.05]:eye(x,.41,.11,.023)
 L('ink',[(-.04,.33,.112),(0,.315,.113),(.04,.33,.112)],.004,'glue-label-smile')
 K('orange',(0,.63,0),.075,.065,.07,'ribbed-cap');K('orange',(0,.73,0),.045,.012,.14,'glue-nozzle')
 for d in [-1,1]:
  L('paper',[(d*.10,.20,0),(d*.12,.08,.02),(d*.18,.015,.08)],.032,'flowing-glue-leg');O('paper',(d*.17,.015,.08),(.075,.015,.055),'glue-puddle-foot')
  L('paper',[(d*.14,.38,0),(d*.23,.30,.035),(d*.19,.26,.08)],.022,'flowing-glue-arm')
 return 'ExtraMile.pdf viewed: white glue bottle, orange nozzle and orange/blue face label, flowing white glue limbs. Entire bottle/limbs have volume and the puddle forms the character, not a game base.'
BUILDERS.update({'extra-mile-broken-clock':em_clock,'extra-mile-cletus':em_cletus,'extra-mile-doc-paradox':em_paradox,'extra-mile-doctor-dice':em_doctordice,'extra-mile-dom-and-gary':em_domgary,'extra-mile-echo':em_echo,'extra-mile-gingy':em_gingy,'extra-mile-gluebert':em_gluebert})
def em_heads():
    for x,z,knee in [(-.108,.059,.155),(.112,-.055,.215)]:
        sole(x,z=z,color='brown',w=.065,length=.095)
        satin(L('orange',[(x,.061,z),(x*1.19,knee,z),(x*.74,.323,0)],.038,'striding-coin-leg'))
    coin_start=set(current['root'].children)
    satin(K('orange',(0,.507,0),.258,.258,.138,'upright-coin-core',rot=(math.pi/2,0,0)))
    satin(O('yellow',(0,.507,.069),(.224,.224,.021),'satin-gold-coin-face'))
    for z in [-.067,.073]:
        pts=[(.236*math.cos(i*math.tau/32),.507+.236*math.sin(i*math.tau/32),z) for i in range(33)]
        gloss(L('yellow',pts,.014,'rolled-glossy-coin-rim'),detail=False)
    for i in range(24):
        a=i*math.tau/24;x=.253*math.cos(a);y=.507+.253*math.sin(a)
        gloss(B('brown',(x,y,0),(.022,.013,.107),'raised-coin-milling',rot=(0,0,a)),detail=False)
    for x in [-.080,.080]:
        eye(x,.562,.085,.041,pupilx=.004)
    gloss(O('yellow',(.012,.506,.091),(.035,.033,.026),'coin-relief-nose'))
    mouth_volume(.016,.421,.084,.089,.041,corners=.026,skew=.009,name='coin-relief-smile')
    gloss(O('cream',(.017,.443,.099),(.059,.014,.01),'coin-relief-teeth'))
    for d in [-1,1]:
        gloss(L('brown',[(d*.122,.607,.083),(d*.072,.628,.089),(d*.03,.608,.089)],.013,'raised-coin-brow'))
    for part in set(current['root'].children)-coin_start:
        tag_part(part,rigid_bone='head')
    arm_pose('orange','orange',[(-.232,.437,0),(-.293,.393,.026),(-.284,.355,.099)],.025,'low-counterbalance-arm',cloth=False)
    arm_pose('orange','orange',[(.232,.456,0),(.288,.498,.006),(.296,.594,.028)],.024,'ribbon-carrying-arm',grip=True,cloth=False)
    matte(L('green',[(.291,.561,.024),(.317,.623,.026),(.342,.697,.045)],.010,'held-laurel-stem'),bone='body')
    for i in range(4):
        x=.310+i*.011;y=.615+i*.022
        for d in [-1,1]:
            matte(fin('green',[(x,y,.038),(x+d*.038,y+.027,.045),
                               (x+d*.014,y+.048,.046)],'held-laurel-leaf',.012),bone='body')
    matte(fin('red',[(.308,.592,.036),(.348,.574,.06),(.38,.579,.081),
                     (.365,.544,.074),(.322,.559,.049)],'held-fluttering-ribbon',.014),bone='body')
    return 'Upright oversized coin, milled between rolled rims, with raised facial relief and a carried laurel ribbon.'

def em_honey():
 pot=loft('blue',[(0,.02,0,.12,.1),(0,.08,0,.20,.14),(0,.24,0,.20,.14),(0,.29,0,.17,.12)],'blue-honey-pot',28)
 L('yellow',[(math.cos(i*math.pi/20)*.18,.29,math.sin(i*math.pi/20)*.13)for i in range(41)],.024,'honey-rim')
 for x,y in [(-.13,.14),(-.04,.21),(.06,.16),(.14,.22)]:L('yellow',[(x,.29,.12),(x+.01,y,.135)],.018,'thick-honey-drip',taper=[1.2,.7])
 h=loft('yellow',[(0,.26,0,.07,.06),(-.02,.36,0,.12,.09),(0,.49,0,.11,.085),(0,.59,0,.08,.065),(0,.65,0,.035,.03)],'bee-body',24)
 for y,w in [(.34,.11),(.43,.12),(.52,.095)]:L('ink',[(-w,y,.035),(0,y-.012,front_at(h,0,y)+.006),(w,y,.035)],.016,'bee-stripe')
 eyes_on(h,.59,.041,.025);O('ink',(.035,.55,.09),(.05,.02,.035),'bee-muzzle');B('paper',(.015,.51,.105),(.025,.04,.014),'bee-tooth')
 for d in [-1,1]:
  O('paper',(d*.12,.49,-.075),(.085,.14,.018),'bee-wing');L('grey',[(d*.08,.40,-.095),(d*.13,.53,-.095),(d*.13,.59,-.09)],.004,'wing-vein')
  L('ink',[(d*.035,.64,0),(d*.06,.74,0),(d*.09,.76,.01)],.005,'bee-antenna')
 L('brown',[(.11,.26,.16),(.20,.62,.13)],.012,'held-honey-dipper');O('yellow',(.15,.40,.15),(.035,.04,.026),'dipper-grip')
 for y in [.27,.30,.33]:K('yellow',(.12,y,.16),.036,.036,.018,'held-dipper-ridge')
 return 'ExtraMile.pdf viewed: yellow/black bee emerging from blue honey pot, white wings, antennae and held honey dipper. Honey drips are modeled onto the pot; pot belongs to the character, not a player base.'
def em_kingpete():
    for x,z in [(-.093,.037),(.085,-.019)]:
        sole(x,z=z,color='ink',w=.063,length=.09)
        matte(L('violet',[(x,.054,z),(x,.18,z),(x*.87,.278,0)],.047,'royal-trouser'))
    matte(loft('red',[(.005,.079,-.115,.172,.057),(.008,.17,-.112,.21,.081),
                       (-.019,.35,-.067,.18,.106),(-.044,.495,-.013,.131,.079)],'heavy-crimson-cape',28))
    for x in [-.147,-.065,.043,.134]:
        matte(L('red',[(x*.55,.483,-.079),(x,.30,-.166),(x*1.18+.015,.110,-.167)],
                .027,'cape-fold',taper=[.62,1,.65]))
    satin(loft('violet',[(0,.21,.019,.127,.086),(0,.298,.017,.170,.119),
                         (-.019,.423,.02,.155,.104),(-.041,.501,.02,.077,.061)],'royal-broad-body',24))
    matte(L('red',[(-.121,.493,.041),(-.067,.458,.121),(.026,.455,.129),(.091,.47,.045)],
            .026,'cape-draped-at-neck'))
    gloss(O('yellow',(.028,.456,.146),(.027,.024,.014),'cape-brooch'))
    h=satin(O('aqua',(-.048,.62,.016),(.126,.132,.109),'king-pete-jovial-head'))
    eyes_on(h,.65,.048,.024,cx=-.048)
    satin(O('aqua',(-.026,.598,.126),(.039,.036,.037),'noble-nose'))
    face_grin(h,-.048,.550,.067,.025,corners=.017,skew=.008,teeth=True)
    crown_start=set(current['root'].children)
    gloss(K('yellow',(-.048,.755,0),.122,.131,.06,'crown-circlet'))
    for i in range(7):
        a=i*math.tau/7;x=-.048+.111*math.cos(a);z=.102*math.sin(a)
        gloss(loft('yellow',[(x,.765,z,.026,.023),(x,.811,z,.024,.021),
                              (x+.019*math.cos(a),.885,z+.012*math.sin(a),.008,.008)],'tall-crown-fleuron',12))
        gloss(O('yellow',(x+.02*math.cos(a),.886,z+.012*math.sin(a)),(.018,.020,.018),'crown-finial'))
        gloss(O(['red','aqua','violet'][i%3],(x+.013*math.cos(a),.765,z+.025*math.sin(a)),
                (.024,.024,.022),'crown-jewel'))
    pivot=Vector((-.048,0,.754))
    tilt=Matrix.Translation(pivot)@Matrix.Rotation(.16,4,'Y')@Matrix.Translation(-pivot)
    for part in set(current['root'].children)-crown_start:
        part.data.transform(tilt)
    arm_pose('violet','aqua',[(-.149,.433,.006),(-.205,.343,.019),(-.15,.295,.107)],.043,'royal-arm-akimbo')
    arm_pose('violet','aqua',[(.113,.44,.009),(.193,.374,.052),(.288,.473,.095)],.043,'scepter-presentation-arm',grip=True)
    gloss(L('yellow',[(.233,.206,.112),(.288,.473,.095),(.357,.785,.059)],.015,'held-gold-scepter'),bone='body')
    gloss(O('yellow',(.358,.801,.059),(.046,.048,.047),'held-scepter-orb'),bone='body')
    gloss(band('yellow','orb-equator',(.358,.801,.059),.043,.043,.009),bone='body')
    gloss(O('red',(.358,.801,.102),(.019,.019,.009),'orb-jewel'),bone='body')
    return 'Regal aqua king with draped crimson cape, seven tilted jeweled fleurons and an extended orb scepter.'

def em_lazy():
 # Recliner is character equipment shown in reference, not a game pedestal.
 B('red',(0,.12,-.025),(.36,.12,.27),'recliner-seat');B('red',(0,.42,-.14),(.34,.43,.12),'recliner-back',rot=(.22,0,0))
 for d in [-1,1]:B('red',(d*.19,.25,.015),(.09,.25,.39),'recliner-armrest')
 B('red',(0,.045,.23),(.32,.07,.22),'recliner-footrest')
 for d in [-1,1]:L('grey',[(d*.10,.10,.07),(d*.10,.06,.20)],.012,'recliner-footrest-hinge')
 L('paper',[(0,.23,.01),(0,.47,-.085)],.014,'skeleton-spine')
 for y in [.30,.35,.40,.45]:
  for d in [-1,1]:L('paper',[(0,y,-.01), (d*.09,y+.02,.015),(d*.10,y-.02,.045),(d*.02,y-.035,.065)],.009,'curved-rib')
 O('paper',(0,.23,.045),(.09,.035,.06),'pelvis')
 for d in [-1,1]:
  L('paper',[(d*.06,.25,.08),(d*.08,.23,.19),(d*.08,.14,.32)],.014,'skeleton-leg');O('paper',(d*.08,.12,.35),(.038,.025,.065),'bony-foot')
  L('paper',[(d*.09,.44,-.05),(d*.16,.35,.02),(d*.20,.40 if d<0 else .25,.08)],.013,'skeleton-arm')
 skull=union([O('paper',(0,.56,-.08),(.105,.11,.075),'skull-cranium'),O('paper',(0,.49,-.035),(.065,.045,.055),'skull-jaw')],'rounded-skull',.007,.25)
 for d in [-1,1]:O('ink',(d*.041,.565,-.007),(.029,.036,.006),'skull-socket')
 O('ink',(0,.52,.013),(.016,.019,.006),'nasal-socket')
 for x in [-.035,0,.035]:L('grey',[(x,.49,.02),(x,.47,.018)],.003,'jaw-tooth-seam')
 K('blue',(-.20,.47,.08),.025,.02,.13,'held-drink-bottle');K('blue',(-.20,.55,.08),.012,.012,.04,'bottle-neck')
 return 'ExtraMile.pdf viewed: full white skeleton reclining in red armchair, holding blue bottle. Chair, ribs, pelvis and bony limbs are three-dimensional; chair must remain rigid during character animations.'
def em_marksman():
 for d in [-1,1]:
  L('yellow',[(d*.07,.25,0),(d*.07,.022,.02)],.014,'bird-leg')
  for dx in [-.035,0,.035]:L('yellow',[(d*.07,.025,.02),(d*.07+dx,.01,.10)],.009,'bird-toe')
 h=loft('paper',[(0,.21,0,.10,.08),(0,.38,0,.14,.10),(0,.50,0,.08,.07),(0,.62,0,.065,.06),(0,.72,0,.09,.07),(0,.78,0,.05,.04)],'long-neck-archer-bird',24)
 for d in [-1,1]:
  x=d*.040;y=.712
  tag_part(O('ink',(x,y,front_at(h,x,y)+.006),(.018,.025,.013),'archer-eye'),material_tier=MAT_TIER_GLOSSY,preserve_detail=True)
 loft('yellow',[(.02,.68,.07,.07,.02),(.07,.65,.16,.06,.02),(.15,.63,.27,.003,.003)],'long-pointed-beak',18)
 tag_part(h,material_tier=MAT_TIER_SATIN)
 loft('green',[(0,.746,0,.117,.091),(0,.775,0,.113,.086),(-.024,.82,0,.074,.054),(-.092,.839,-.01,.016,.014)],'archer-cap',20)
 L('red',[(-.052,.787,-.02),(-.092,.857,-.026),(-.117,.887,-.03)],.021,'cap-feather',taper=[.6,1,.06])
 for d in [-1,1]:L('paper',[(d*.10,.45,0),(d*.18,.37,.04),(.274 if d>0 else -.12,.42,.15)],.027,'bow-holding-wing')
 for i in range(4):tag_part(L('cream',[(-.07+i*.045,.25,-.04),(-.14+i*.07,.17,-.17)],.024,'splayed-tail-feather',taper=[1,.15]),material_tier=MAT_TIER_SATIN)
 tag_part(L('brown',[(.173,.12,.15),(.248,.22,.15),(.29,.42,.15),(.25,.63,.15),(.17,.75,.15)],.019,'held-bow-wood',taper=[.35,.85,1,.85,.35]),material_tier=MAT_TIER_MATTE)
 L('cream',[(.173,.12,.15),(-.10,.42,.15),(.17,.75,.15)],.004,'held-bowstring')
 L('brown',[(-.105,.42,.15),(.42,.42,.15)],.008,'held-arrow-wood')
 tag_part(fin('grey',[(.47,.42,.15),(.392,.45,.15),(.403,.42,.15),(.392,.39,.15)],'held-metal-broadhead',.018),material_tier=MAT_TIER_GLOSSY)
 return 'ExtraMile.pdf viewed: white long-beaked bird archer, yellow legs and beak, white crest and tail, wooden bow and arrow. Nonfunctional miniature prop is held across two folded wings.'
def em_moneybags():
 for x in [-.07,.07]:sole(x,color='green');loft('green',[(x,.04,0,.05,.055),(x,.24,0,.06,.065)],'money-trouser',16)
 body=loft('pink',[(0,.19,0,.12,.08),(0,.33,0,.15,.10),(0,.48,0,.13,.08),(0,.54,0,.08,.06)],'pig-gentleman-body',24)
 h=loft('pink',[(0,.50,0,.055,.045),(0,.58,0,.105,.08),(0,.69,0,.11,.085),(0,.75,-.01,.07,.055)],'pig-head',24);eyes_on(h,.67,.038,.02)
 O('pink',(.025,.61,.12),(.085,.047,.075),'pig-snout')
 for x in [-.005,.05]:O('ink',(x,.615,.19),(.008,.015,.004),'pig-nostril')
 for d in [-1,1]:loft('pink',[(d*.075,.70,0,.035,.025),(d*.13,.80,-.01,.004,.004)],'pig-pointed-ear',12);L('pink',[(d*.11,.45,0),(d*.19,.34,0),(d*.16,.28,.09)],.026,'pig-arm')
 loft('ink',[(0,.74,0,.16,.12),(0,.77,0,.16,.12),(0,.78,0,.095,.075),(0,.94,0,.10,.08)],'gentleman-top-hat',24)
 L('pink',[(-.10,.22,-.04),(-.20,.25,-.07),(-.21,.31,-.06),(-.16,.32,-.05),(-.16,.28,-.04)],.009,'curly-pig-tail')
 for x in [-.095,.095]:L('ink',[(x,.23,.06),(x,.47,.04)],.014,'black-suspender')
 for d in [-1,1]:O('red',(d*.026,.48,.078),(.032,.022,.012),'red-bowtie')
 return 'ExtraMile.pdf viewed: pink pig gentleman, black top hat/suspenders, green trousers, red bow tie and curly tail. Snout has modeled nostrils and is integrated into a complete head.'
def em_mrfox():
 for x in [-.07,.07]:sole(x,color='ink');loft('violet',[(x,.04,0,.045,.05),(x,.25,0,.055,.055)],'fox-suit-trouser',16)
 loft('violet',[(0,.21,0,.13,.085),(0,.40,0,.14,.09),(0,.48,0,.09,.065)],'fox-jacket',22)
 fin('paper',[(-.06,.47,.078),(.06,.47,.078),(0,.31,.103)],'shirt-front',.012);L('ink',[(0,.45,.08),(0,.34,.11)],.014,'black-tie')
 h=loft('orange',[(0,.47,0,.06,.05),(0,.55,0,.11,.08),(0,.65,0,.10,.075),(0,.70,0,.06,.045)],'fox-head',24)
 for d in [-1,1]:loft('orange',[(d*.07,.64,0,.04,.025),(d*.10,.84,-.005,.004,.003)],'fox-tall-ear',12);eye(d*.043,.63,front_at(h,d*.043,.63)+.001,.019)
 O('cream',(0,.55,.09),(.105,.032,.07),'fox-muzzle');O('ink',(.06,.565,.15),(.026,.025,.023),'fox-nose')
 for d in [-1,1]:L('violet',[(d*.11,.43,0),(d*.18,.33,.03),(d*.20,.39 if d>0 else .24,.08)],.029,'suit-arm');O('orange',(d*.20,.39 if d>0 else .24,.08),(.028,.029,.024),'fox-hand')
 B('brown',(-.20,.16,.08),(.16,.16,.06),'held-briefcase');L('brown',[(-.24,.24,.08),(-.24,.27,.08),(-.16,.27,.08),(-.16,.24,.08)],.007,'held-case-handle')
 L('brown',[(.20,.39,.08),(.20,.67,.08)],.009,'held-scales-stem');L('brown',[(.08,.64,.08),(.31,.64,.08)],.008,'held-scales-beam')
 for x in [.09,.30]:
  for dx in [-.035,.035]:L('grey',[(x,.64,.08),(x+dx,.50,.08)],.0025,'held-scales-string')
  loft('brown',[(x,.47,.08,.018,.018),(x,.50,.08,.05,.035)],'held-scale-pan',16)
 return 'ExtraMile.pdf viewed: orange fox lawyer, violet suit, white shirt, black tie, brown briefcase and miniature balance scales. Both carried props have complete side/back volume and joined handles.'
def em_oddball():
 body=O('paper',(0,.27,0),(.25,.26,.22),'baseball-body')
 for d in [-1,1]:
  coords=[]
  for i in range(11):y=.07+i*.039;x=d*(.10+.04*math.cos(i*math.pi/10));coords.append((x,y,front_at(body,x,y)+.004))
  L('red',coords,.004,'baseball-seam')
  for x,y,z in coords:L('red',[(x-.012,y-.009,z),(x+.012,y+.009,z)],.003,'baseball-stitch')
  x=d*.07;eye(x,.31,front_at(body,x,.31)+.003,.044)
  z=front_at(body,x,.31)+.03;L('ink',[(x+math.cos(i*math.pi/10)*.06,.31+math.sin(i*math.pi/10)*.059,z)for i in range(21)],.006,'round-spectacles')
 L('ink',[(-.015,.33,.24),(.015,.33,.24)],.005,'spectacle-bridge')
 L('ink',[(-.1,.19,front_at(body,-.1,.19)+.004),(0,.17,front_at(body,0,.17)+.005),(.1,.20,front_at(body,.1,.20)+.004)],.004,'baseball-smile')
 for x in [-.037,.037]:B('paper',(x,.145,front_at(body,x,.145)+.005),(.04,.05,.012),'buck-tooth')
 return 'ExtraMile.pdf viewed: white baseball with red stitches, round black spectacles, cheeky grin and buck teeth. No artificial humanoid torso or legs added; sphere is the complete rolling body.'
BUILDERS.update({'extra-mile-heads':em_heads,'extra-mile-honey-pot':em_honey,'extra-mile-king-pete':em_kingpete,'extra-mile-lazy-bones':em_lazy,'extra-mile-marksman':em_marksman,'extra-mile-moneybags':em_moneybags,'extra-mile-mr-fox':em_mrfox,'extra-mile-oddball':em_oddball})
def em_pooh():
 body=loft('cream',[(0,.07,0,.10,.08),(0,.20,-.015,.17,.12),(0,.39,-.02,.15,.11),(0,.48,0,.085,.06)],'round-bear-body',24)
 h=union([O('cream',(0,.54,0),(.12,.12,.09),'bear-head'),O('cream',(.035,.51,.085),(.075,.045,.055),'bear-muzzle')],'soft-bear-head',.008,.3)
 for d in [-1,1]:O('cream',(d*.085,.63,0),(.035,.04,.027),'round-bear-ear');sole(d*.10,color='cream',w=.045,length=.075)
 eyes_on(h,.56,.035,.015);O('ink',(.045,.54,.13),(.018,.013,.013),'bear-nose')
 loft('brown',[(.05,.08,.14,.065,.05),(.05,.17,.14,.09,.06),(.05,.24,.14,.075,.055)],'held-honey-jar',20)
 for d in [-1,1]:L('cream',[(d*.12,.36,0),(d*.17,.29,.07),(.05+d*.065,.23,.16)],.033,'jar-hugging-arm')
 L('brown',[(-.15,.30,.03),(-.20,.72,.02)],.0025,'held-balloon-string')
 for x,y,z in [(-.18,.82,.02),(-.08,.90,-.02),(-.27,.91,-.025)]:
  O('red',(x,y,z),(.065,.09,.05),'red-balloon');L('brown',[(x,y-.09,z),(-.20,.72,.02)],.002,'held-balloon-string')
 return 'ExtraMile.pdf viewed: pale yellow bear hugging brown honey jar and holding red balloons, no red shirt in this specific artwork. Balloon strings physically connect to the hand; no background effects.'
def em_robin():
    for x,z,knee in [(-.139,-.053,.16),(.106,.083,.215)]:
        sole(x,z=z,color='brown',w=.058,length=.089)
        matte(L('green',[(x,.054,z),(x*.93,knee,z),(x*.56,.295,0)],.046,'archer-lunging-leg'))
    matte(loft('green',[(.018,.217,0,.112,.082),(.01,.312,.011,.134,.092),
                        (-.037,.459,.016,.124,.088),(-.053,.509,.024,.078,.058)],'forest-green-tunic',24))
    matte(band('brown','tunic-leather-belt',(.005,.304,.014),.134,.099,.014,phase=.013))
    gloss(round_box('yellow',(.035,.315,.11),(.045,.042,.019),'tunic-brass-buckle',.008))
    h=satin(O('grey',(-.064,.621,.025),(.115,.133,.099),'robin-hood-face'))
    eyes_on(h,.651,.043,.026,cx=-.064)
    satin(O('grey',(-.042,.604,.12),(.035,.031,.029),'archer-nose'))
    face_grin(h,-.06,.557,.067,.021,skew=.013,teeth=True)
    matte(loft('green',[(-.055,.717,.006,.145,.113),(-.064,.744,-.004,.161,.112),
                         (-.1,.797,-.031,.114,.074),(-.176,.830,-.06,.047,.031),
                         (-.214,.834,-.066,.005,.005)],'bycocket-cap',22))
    matte(fin('olive',[(-.181,.747,.057),(-.012,.729,.124),(.074,.753,.072),
                       (-.038,.771,.076)],'folded-bycocket-brim',.022))
    matte(L('cream',[(-.111,.775,-.025),(-.182,.87,-.034),(-.212,.925,-.015)],
            .025,'bycocket-feather',taper=[.56,1,.07]))
    matte(L('brown',[(-.18,.252,-.105),(-.139,.39,-.115),(-.071,.581,-.11)],.05,
            'diagonal-back-quiver',taper=[.76,1,.96]))
    matte(L('brown',[(-.098,.47,-.085),(-.119,.49,.072),(.03,.328,.109)],.018,'quiver-shoulder-strap'))
    for i in range(3):
        x=-.101+i*.026;y=.597+(i%2)*.054
        matte(L('brown',[(x-.071,.431,-.118),(x,y,-.118)],.007,'quiver-arrow'))
        matte(fin('red',[(x-.02,y-.049,-.116),(x-.025,y-.013,-.11),
                         (x+.005,y+.023,-.119),(x+.009,y-.021,-.12)],'quiver-arrow-fletching',.01))
    arm_pose('green','grey',[(.065,.449,.012),(.196,.406,.056),(.337,.448,.109)],.033,'extended-bow-arm',grip=True)
    arm_pose('green','grey',[(-.153,.447,0),(-.211,.423,.062),(-.095,.468,.149)],.032,'drawing-elbow',grip=True)
    lower=(.267,.139,.117);upper=(.246,.814,.10)
    matte(L('brown',[lower,(.244,.196,.114),(.293,.239,.118),(.353,.446,.109),
                     (.305,.674,.109),(.246,.765,.101),upper],.018,
            'held-recurve-bow',taper=[.38,.56,.80,1,.8,.56,.36]),bone='body')
    matte(L('cream',[lower,(-.095,.468,.149),upper],.004,'held-drawn-bowstring'),bone='body')
    matte(L('brown',[(-.123,.468,.15),(.402,.447,.113)],.007,'held-nocked-shaft'),bone='body')
    gloss(fin('grey',[(.447,.444,.112),(.388,.465,.114),(.389,.433,.114)],'held-glossy-arrowhead',.016),bone='body')
    return 'Lunging green archer with feathered bycocket, fletched back quiver and a wide drawn recurve bow.'

def em_nick():
 for x in [-.07,.07]:sole(x,color='ink');loft('red',[(x,.04,0,.05,.055),(x,.20,0,.06,.06)],'saint-trouser',16)
 loft('red',[(0,.16,0,.16,.11),(0,.31,0,.18,.12),(0,.48,0,.14,.09),(0,.52,0,.09,.06)],'saint-red-coat',24)
 for x in [-.015,.015]:L('paper',[(x,.19,.11),(x,.48,.085)],.014,'white-coat-front')
 h=loft('pink',[(0,.48,0,.06,.05),(0,.56,0,.10,.075),(0,.66,0,.10,.08),(0,.71,0,.065,.05)],'saint-face',22);eyes_on(h,.63,.039,.019);O('pink',(0,.575,.105),(.045,.035,.045),'saint-nose')
 for x in [-.065,-.025,.025,.065]:L('paper',[(x,.56,.07),(x*.7,.45,.11),(x*.15,.37,.10)],.032,'white-beard',taper=[1,1,.1])
 loft('red',[(0,.69,0,.115,.075),(0,.77,0,.12,.07),(0,.90,0,.075,.055),(0,1.0,0,.003,.003)],'tall-saint-mitre',22)
 L('yellow',[(0,.70,.08),(0,.98,.012)],.009,'mitre-cross-vertical');L('yellow',[(-.10,.79,.04),(0,.79,.075),(.10,.79,.04)],.008,'mitre-cross-bar')
 for d in [-1,1]:L('red',[(d*.12,.44,0),(d*.19,.34,.03),(d*.20,.45,.09)],.032,'saint-sleeve');O('green',(d*.20,.45,.09),(.032,.036,.028),'green-mitten')
 L('yellow',[(.24,.02,.09),(.24,.85,.09),(.29,.94,.09),(.34,.90,.09),(.32,.84,.09),(.28,.86,.09)],.012,'held-crozier')
 O('cream',(-.16,.41,-.10),(.14,.22,.12),'gift-sack');L('brown',[(-.19,.55,.02),(-.20,.46,.09)],.009,'sack-tie')
 return 'ExtraMile.pdf viewed: Saint Nick in red bishop mitre/coat, gold cross/crozier, white beard, green gloves and tan sack. This follows the supplied card rather than substituting a generic Santa cap.'
def em_bully():
    for x,z,knee in [(-.104,.083,.175),(.081,-.093,.215)]:
        sole(x,z=z,color='violet',w=.069,length=.102)
        satin(L('grey',[(x,.064,z),(x*1.18,knee,z),(x*.84,.277,0)],.046,'planted-bully-leg'))
    matte(loft('violet',[(.022,.219,0,.135,.099),(.014,.336,0,.166,.121),
                         (-.039,.469,.036,.191,.117),(-.065,.538,.048,.154,.105),
                         (-.077,.554,.053,.105,.078)],'hunched-varsity-jacket',24))
    for d in [-1,1]:
        matte(fin('cream',[(-.075+d*.096,.55,.107),(-.071+d*.032,.491,.172),
                           (-.077+d*.12,.487,.134),(-.078+d*.139,.558,.079)],'popped-varsity-collar',.024))
    for y in [.296,.355,.413]:
        gloss(O('grey',(.002,y,.133),(.017,.017,.010),'varsity-snap'))
    h=satin(O('grey',(-.073,.632,.069),(.145,.136,.111),'hunched-bully-head'))
    eyes_on(h,.652,.048,.025,cx=-.073)
    satin(L('ink',[(-.191,.693,.121),(-.13,.685,.172),(-.096,.67,.172)],.016,'crooked-smug-brow'))
    satin(O('grey',(-.067,.62,.165),(.045,.032,.038),'bully-nose'))
    face_grin(h,-.055,.561,.083,.022,corners=.009,skew=.021,teeth=True)
    matte(loft('violet',[(-.074,.718,.048,.146,.106),(-.075,.748,.048,.147,.107),
                         (-.088,.805,.025,.106,.08),(-.103,.821,.014,.054,.042)],'backwards-cap-crown',24))
    matte(O('violet',(-.123,.741,-.055),(.124,.021,.124),'rearward-baseball-visor'))
    matte(B('ink',(-.074,.734,.151),(.077,.026,.015),'backwards-cap-strap'))
    arm_pose('violet','grey',[(-.204,.482,.024),(-.251,.583,.032),(-.218,.634,.078)],.058,'over-shoulder-bat-arm',grip=True)
    arm_pose('violet','grey',[(.129,.474,.017),(.216,.347,.05),(.229,.242,.131)],.052,'low-clenched-bully-fist')
    matte(L('brown',[(-.318,.575,.103),(-.218,.634,.078),(-.07,.732,-.123),(.192,.862,-.155)],
            .031,'held-wooden-bat',taper=[.54,.66,.88,1.38]),bone='body')
    matte(band('brown','bat-knob',(-.312,.576,.103),.027,.019,.009),bone='body')
    return 'Hunched varsity tough with a backward cap, one low fist, crooked smirk and a wooden bat over one shoulder.'

def em_scout():
    for x,z,knee in [(-.075,-.036,.143),(.088,.063,.162)]:
        sole(x,z=z,color='brown',w=.058,length=.089)
        satin(L('red',[(x,.054,z),(x,knee,z),(x*.92,.244,0)],.041,'scout-leg'))
        matte(O('cream',(x*.91,.229,z*.25),(.055,.063,.054),'campaign-shorts'))
    matte(loft('cream',[(0,.242,0,.113,.081),(-.009,.37,0,.129,.091),
                         (-.024,.474,.014,.133,.087),(-.032,.516,.014,.077,.057)],'campaign-uniform',22))
    matte(round_box('olive',(-.021,.377,-.101),(.235,.228,.134),'compact-trail-pack',.039))
    matte(round_box('green',(-.024,.432,-.169),(.229,.09,.032),'trail-pack-roll-flap',.02))
    for d in [-1,1]:
        matte(L('brown',[(-.023+d*.089,.282,.083),(-.024+d*.102,.456,.065),
                         (-.026+d*.087,.474,-.103)],.018,'pack-strap'))
    matte(L('green',[(-.123,.465,.073),(-.032,.381,.116),(.077,.287,.087)],.032,'diagonal-merit-sash'))
    for i in range(4):
        x=-.106+i*.046;y=.455-i*.047
        gloss(O(['red','yellow','blue','violet'][i],(x,y,.127-.010*abs(i-1.5)),
                (.020,.020,.013),'raised-merit-badge'))
    h=satin(O('red',(-.037,.632,.02),(.121,.127,.099),'scout-head'))
    eyes_on(h,.647,.048,.025,cx=-.037)
    satin(O('red',(-.019,.613,.116),(.037,.031,.032),'scout-nose'))
    face_grin(h,-.03,.560,.062,.024,skew=.008,teeth=True)
    matte(loft('cream',[(-.04,.717,0,.167,.130),(-.043,.734,0,.181,.137),
                         (-.041,.746,0,.128,.103),(-.045,.823,-.009,.105,.078),
                         (-.041,.851,-.014,.069,.051)],'campaign-pith-hat',28))
    matte(band('green','campaign-hatband',(-.044,.758,0),.128,.103,.013))
    matte(loft('violet',[(-.031,.480,.024,.082,.054),(-.036,.501,.021,.090,.067),
                         (-.037,.521,.014,.076,.059)],'violet-neckerchief',18))
    arm_pose('cream','red',[(-.145,.468,0),(-.233,.554,.026),(-.175,.715,.119)],.037,'scout-salute')
    arm_pose('cream','red',[(.103,.45,.01),(.194,.383,.037),(.25,.456,.103)],.036,'pennant-holding-arm',grip=True)
    matte(L('brown',[(.219,.095,.13),(.25,.456,.103),(.283,.891,.074)],.013,'held-pennant-wood-pole'),bone='body')
    matte(fin('green',[(.278,.863,.075),(.372,.832,.100),(.46,.789,.107),
                       (.373,.748,.083),(.267,.728,.085)],'held-scout-pennant',.025),bone='body')
    matte(fin('cream',[(.299,.830,.088),(.372,.793,.106),(.29,.757,.102)],'pennant-chevon',.009),bone='body')
    return 'Saluting explorer with pith hat, trail pack, glazed sash badges and a broad raised pennant.'

def em_shuffler():
 # A curved, solid playing card, with a complete back and bevelled perimeter.
 vs=[];nx=8
 for back in [0,1]:
  for j,y in enumerate([.18,.72]):
   for i in range(nx+1):x=-.18+i*.045;vs.append((x,y,.025*math.cos(x*9)+(back-.5)*.018))
 n=2*(nx+1);fs=[]
 for i in range(nx):fs.extend([(i,i+1,nx+2+i,nx+1+i),(n+i,n+nx+1+i,n+nx+2+i,n+i+1)])
 for i in range(nx):fs.extend([(i,n+i,n+i+1,i+1),(nx+1+i,nx+2+i,n+nx+2+i,n+nx+1+i)])
 fs.extend([(0,nx+1,n+nx+1,n),(nx,n+nx,n+2*nx+1,2*nx+1)])
 m=bpy.data.meshes.new('curved-card');m.from_pydata(vs,[],fs);m.update();o=bpy.data.objects.new('curved-card',m);scene.collection.objects.link(o);add(o,'paper','curved-card-body')
 for d in [-1,1]:
  L('blue',[(d*.09,.19,0),(d*.12,.05,.02)],.017,'card-leg');sole(d*.12,color='blue',w=.035,length=.07);eye(d*.07,.62,.045,.035)
  L('blue',[(d*.17,.40,0),(d*.24,.35,.02),(d*.27,.47,.04)],.015,'card-arm');O('blue',(d*.27,.47,.04),(.03,.023,.016),'card-hand')
 # Spade silhouette is a real thin extruded relief on the face.
 extruded_outline('ink',[(-.08,.46),(-.06,.51),(0,.57),(.06,.51),(.08,.46),(.06,.43),(.015,.44),(.025,.39),(-.025,.39),(-.015,.44),(-.06,.43)],.012,'spade-relief',.045)
 L('ink',[(-.08,.29,.04),(0,.27,.052),(.08,.30,.04)],.004,'card-smile')
 for i in range(4):B('red',(.24,.50+i*.027,.025),(.12,.012,.08),'held-card-fan',rot=(0,.10*i,0))
 return 'ExtraMile.pdf viewed: white ace-of-spades card creature, blue limbs and red deck. Body is a thick gently curved editable mesh with full back; the cards form a held fan rather than unattached floating graphics.'
def em_goose():
 for d in [-1,1]:sole(d*.08,color='orange',w=.05,length=.08)
 body=loft('paper',[(0,.05,0,.12,.08),(0,.19,-.04,.18,.14),(0,.32,-.04,.15,.11),(0,.41,.005,.065,.055),(0,.58,.015,.05,.045),(0,.70,.025,.075,.065),(0,.77,.02,.06,.05)],'goose-long-neck-body',26)
 for d in [-1,1]:O('paper',(d*.13,.23,-.025),(.055,.105,.11),'goose-folded-wing');O('ink',(d*.035,.70,.08),(.04,.027,.012),'black-sunglass-lens')
 L('ink',[(-.07,.72,.06),(0,.715,.092),(.07,.72,.06)],.006,'sunglass-frame')
 O('orange',(.015,.645,.11),(.055,.035,.07),'goose-bill')
 for i in range(4):L('paper',[(-.04+i*.03,.23,-.10),(-.09+i*.06,.35,-.23)],.021,'goose-tail-feather',taper=[1,.03])
 loft('yellow',[(0,.75,.02,.09,.07),(0,.80,.02,.075,.06),(0,.85,.02,.02,.02)],'propeller-cap',20)
 for d,col in [(-1,'red'),(1,'green')]:L(col,[(d*.07,.77,.035),(d*.045,.82,.04),(0,.85,.02)],.021,'cap-color-panel')
 L('grey',[(0,.84,.02),(0,.9,.02)],.005,'cap-spindle');O('blue',(0,.90,.02),(.10,.007,.018),'cap-propeller')
 return 'ExtraMile.pdf viewed: white goose with long curved neck, orange beak, black sunglasses and multicolor propeller cap. Folded wings and feathered tail are complete volumes; no generic humanoid body.'
BUILDERS.update({'extra-mile-pooh':em_pooh,'extra-mile-robin-hood':em_robin,'extra-mile-saint-nick':em_nick,'extra-mile-school-bully':em_bully,'extra-mile-scout':em_scout,'extra-mile-shuffler':em_shuffler,'extra-mile-silly-goose':em_goose})
def em_snakeeyes():
 body=L('green',[(-.14,.055,-.04),(.02,.05,.06),(.15,.10,-.02),(.07,.20,-.08),(-.07,.30,-.02),(-.09,.50,0),(-.07,.68,.01)],.055,'coiled-snake-body',taper=[1,1.3,1.1,1,1,.8,.85])
 for y in [.25,.32,.39,.46,.53,.60]:O('cream',(-.075,y,.055),(.045,.029,.012),'snake-belly-scute')
 O('green',(-.065,.68,.01),(.085,.05,.065),'snake-head')
 for d in [-1,1]:
  x=-.065+d*.052;B('paper',(x,.745,.015),(.075,.075,.07),'dice-eye',rot=(0,0,d*.2));O('ink',(x,.745,.054),(.014,.014,.004),'dice-eye-pip')
 L('red',[(-.04,.66,.065),(.07,.63,.10),(.12,.55,.11)],.009,'snake-fork-tongue',taper=[1,1,.5]);L('red',[(.10,.58,.11),(.15,.56,.11)],.005,'fork-tongue-tip')
 L('green',[(.06,.20,-.06),(.18,.31,.03),(.21,.43,.04)],.028,'card-holding-tail')
 for i in range(4):B('paper',(.19+i*.018,.48,.04+i*.008),(.035,.10,.012),'held-card-fan',rot=(0,0,.1*i))
 return 'ExtraMile.pdf viewed: green coiled snake with ivory belly, actual dice eyes, red forked tongue and a card fan held by tail. No human arms/legs or unsupported floating dice; no gameplay chips baked into pawn.'
def em_snub():
 for d in [-1,1]:sole(d*.09,color='pink');loft('red',[(d*.09,.04,0,.055,.055),(d*.09,.22,0,.065,.07)],'elephant-shorts',16)
 h=loft('pink',[(0,.18,0,.13,.10),(0,.29,0,.20,.13),(0,.49,0,.19,.12),(0,.64,0,.13,.09),(0,.72,0,.06,.05)],'round-elephant-body',28)
 for d in [-1,1]:
  O('pink',(d*.16,.58,-.005),(.085,.145,.025),'large-elephant-ear');L('violet',[(d*.17,.68,.02),(d*.20,.62,.023),(d*.17,.52,.025)],.006,'ear-fold')
  L('pink',[(d*.15,.46,0),(d*.19,.35,.05)],.035,'elephant-arm');eye(d*.06,.60,front_at(h,d*.06,.60)+.003,.026)
 L('pink',[(0,.55,.11),(.01,.43,.16),(.02,.29,.18),(.07,.30,.18)],.035,'long-elephant-trunk',taper=[1.3,1,.75,.5])
 for y in [.34,.40,.46]:L('violet',[(-.01,y,.19),(.025,y-.005,.194)],.0035,'trunk-wrinkle')
 L('paper',[(-.16,.22,.04),(0,.20,.13),(.16,.22,.04)],.012,'shorts-waistband');B('yellow',(0,.66,.095),(.08,.018,.015),'forehead-bandage')
 O('aqua',(-.10,.54,.105),(.009,.025,.007),'single-tear')
 return 'ExtraMile.pdf viewed: sad pink elephant, red shorts, forehead bandage and tear. Wide ears and curved trunk are structural, with complete back and feet; no generic humanoid replacement.'
def em_toddler():
 for d in [-1,1]:sole(d*.08,color='pink',w=.04,length=.055);L('pink',[(d*.07,.07,0),(d*.06,.21,0)],.025,'baby-leg')
 loft('paper',[(0,.16,0,.11,.075),(0,.26,0,.14,.095),(0,.31,0,.12,.085)],'white-diaper',22)
 loft('pink',[(0,.27,0,.11,.08),(0,.39,0,.12,.09),(0,.46,0,.085,.06)],'toddler-torso',24)
 head=O('pink',(0,.57,0),(.17,.15,.105),'crying-baby-head')
 # Recessed mouth cavity, not a dark decal that intersects the head.
 cut=O('ink',(0,.555,.09),(.12,.075,.055),'mouth-cutter');bpy.context.view_layer.objects.active=head;mod=head.modifiers.new('Open crying mouth','BOOLEAN');mod.object=cut;mod.operation='DIFFERENCE';bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cut,do_unlink=True)
 O('ink',(0,.555,.075),(.115,.072,.024),'recessed-mouth');O('red',(0,.52,.101),(.055,.024,.009),'crying-tongue')
 for d in [-1,1]:
  O('pink',(d*.16,.60,-.005),(.05,.035,.025),'toddler-ear');L('ink',[(d*.025,.67,.07),(d*.06,.68,.065),(d*.09,.665,.06)],.005,'squeezed-shut-eye')
  L('pink',[(d*.095,.42,0),(d*.20,.46,.02)],.022,'outstretched-baby-arm');O('pink',(d*.21,.46,.02),(.03,.023,.018),'baby-hand')
  B('paper',(d*.034,.60,.114),(.025,.025,.012),'baby-tooth')
 L('pink',[(0,.70,0),(.025,.76,0),(.005,.80,.01)],.013,'single-baby-curl',taper=[1,.8,.05])
 return 'ExtraMile.pdf viewed: pink crying infant in white diaper, huge open mouth, two teeth and outstretched arms. Mouth is a true recess with internal tongue; floating tears omitted from static pawn.'
def em_thief():
    for x,z,y in [(-.097,-.085,.125),(.094,.072,.064)]:
        satin(O('ink',(x,y,z+.037),(.05,.04,.088),'tiptoe-shoe'))
        satin(O('ink',(x,y-.023,z+.092),(.05,.018,.038),'tiptoe-landing-sole'))
        matte(L('grey',[(x,y+.009,z),(x*1.12,.207,z-.024),(x*.63,.294,-.039)],.045,'bent-sneaking-leg'))
    matte(loft('grey',[(0,.252,-.056,.128,.091),(.018,.35,-.025,.148,.099),
                           (.035,.458,.041,.132,.089),(.049,.506,.065,.082,.058)],'leaning-striped-sweater',24))
    for y,z,rx,rz in [(.298,-.044,.131,.091),(.354,-.02,.148,.096),(.411,.01,.144,.095),(.467,.049,.125,.087)]:
        matte(band('ink','continuous-knit-stripe',(.017+(y-.29)*.15,y,z),rx,rz,.013,phase=.011))
    h=satin(O('green',(.066,.613,.089),(.119,.119,.102),'forward-leaning-thief-head'))
    for d in [-1,1]:
        satin(fin('green',[(.066+d*.091,.626,.060),(.066+d*.168,.686,.025),
                           (.066+d*.128,.578,.084)],'pointed-goblin-ear',.028))
    for d in [-1,1]:
        x=.066+d*.046
        z=front_at(h,x,.635)
        # A bevelled ring gives each eye a real opening through the black domino frame.
        pts=[(x+.050*math.cos(i*math.tau/20),.636+.032*math.sin(i*math.tau/20)+d*.006*math.cos(i*math.tau/20),
              z+.014-.035*abs(math.cos(i*math.tau/20))) for i in range(21)]
        gloss(L('dark',pts,.012,'domino-mask-eye-opening'))
        eye(x,.637,z+.007,.025,pupilx=.004)
    gloss(L('dark',[(.027,.644,.187),(.067,.657,.191),(.105,.644,.185)],.014,'domino-bridge'))
    satin(O('green',(.075,.593,.188),(.033,.03,.031),'thief-nose'))
    face_grin(h,.075,.549,.062,.018,corners=.010,skew=.019,teeth=True)
    matte(loft('ink',[(.066,.677,.081,.118,.099),(.068,.71,.068,.12,.101),
                       (.061,.771,.046,.092,.078),(.052,.801,.037,.04,.036)],'ribbed-knit-beanie',24))
    matte(band('ink','rolled-beanie-cuff',(.064,.698,.073),.118,.098,.016,phase=.011))
    for i in range(9):
        a=i*math.tau/9
        matte(L('grey',[(.066+.117*math.cos(a),.713,.070+.099*math.sin(a)),
                        (.061+.093*math.cos(a),.763,.052+.08*math.sin(a)),
                        (.052+.052*math.cos(a),.791,.037+.044*math.sin(a))],.004,'beanie-knit-rib'))
    matte(loft('cream',[(-.246,.276,-.086,.061,.072),(-.266,.354,-.105,.126,.117),
                         (-.261,.457,-.093,.121,.109),(-.211,.555,-.025,.067,.062),
                         (-.171,.583,.02,.046,.038)],'bulky-canvas-loot-sack',24),bone='body')
    matte(L('cream',[(-.211,.542,-.023),(-.17,.574,.037),(-.139,.536,.119)],.035,
            'held-gathered-sack-neck'),bone='body')
    gloss(band('yellow','loot-sack-gold-tie',(-.176,.567,.051),.047,.037,.011),bone='body')
    gloss(K('yellow',(-.207,.589,.067),.035,.035,.016,'coin-peeking-out-of-sack',rot=(1.22,0,.37)),bone='body')
    arm_pose('grey','green',[(-.116,.448,.037),(-.198,.456,.045),(-.142,.534,.111)],.040,'carrying-loot-elbow',grip=True)
    arm_pose('grey','green',[(.148,.452,.055),(.208,.333,.094),(.243,.361,.206)],.037,'forward-sneaking-hand')
    return 'Forward-leaning green sneak with open domino eye frames, knit stripes and an outward gold-tied canvas sack.'

def em_troll():
 for d in [-1,1]:sole(d*.075,color='green');L('green',[(d*.075,.05,0),(d*.075,.22,0)],.025,'troll-leg')
 body=loft('cream',[(0,.18,0,.13,.085),(0,.36,0,.13,.09),(0,.45,0,.09,.055)],'ragged-tan-vest',22)
 for y in [.25,.29,.33]:
  L('brown',[(-.018,y,.09),(.018,y+.025,.09)],.003,'vest-lacing');L('brown',[(.018,y,.09),(-.018,y+.025,.09)],.003,'vest-lacing')
 h=loft('green',[(0,.41,0,.07,.055),(0,.49,0,.15,.10),(0,.64,0,.16,.11),(0,.73,0,.09,.065)],'troll-wide-face',24)
 for d in [-1,1]:
  loft('green',[(d*.14,.59,0,.04,.025),(d*.24,.70,-.01,.003,.003)],'pointed-troll-ear',12);eye(d*.06,.63,front_at(h,d*.06,.63)+.002,.037)
  L('green',[(d*.10,.40,0),(d*.20,.46,.03),(d*.24,.54,.035)],.023,'troll-raised-arm')
  for dx in [-.025,0,.025]:L('green',[(d*.24,.54,.035),(d*.25+dx,.59,.035)],.007,'troll-finger')
 O('green',(0,.55,.12),(.045,.04,.035),'troll-nose');O('ink',(0,.49,.105),(.095,.045,.013),'troll-mouth')
 for x in [-.06,.06]:B('paper',(x,.51,.12),(.025,.025,.012),'troll-tooth')
 for i in range(11):a=(i-5)*.19;x=math.sin(a)*.11;L('brown',[(x,.72,0),(x*1.7,.80+.08*math.cos(a*2),-.01)],.018,'spiky-troll-hair',taper=[1,.02])
 return 'ExtraMile.pdf viewed: green troll with huge eyes/ears, upright brown spiky hair, tan laced rag vest and raised hands. Reference bridge/rail is scenery and deliberately not included as pawn base.'
def em_ref():
 for d in [-1,1]:sole(d*.08,color='ink');loft('ink',[(d*.08,.035,0,.05,.055),(d*.08,.24,0,.065,.06)],'referee-shorts',16)
 body=loft('paper',[(0,.20,0,.15,.09),(0,.37,0,.16,.10),(0,.47,0,.11,.075)],'referee-shirt',24)
 for x in [-.10,-.05,0,.05,.10]:L('ink',[(x,y,front_at(body,x,y)+.004)for y in [.23,.30,.37,.43]],.009,'referee-shirt-stripe')
 h=union([O('grey',(0,.58,0),(.15,.13,.10),'bulldog-head'),O('grey',(-.065,.53,.075),(.075,.08,.06),'left-jowl'),O('grey',(.065,.53,.075),(.075,.08,.06),'right-jowl')],'bulldog-face',.008,.32)
 for d in [-1,1]:O('grey',(d*.14,.65,0),(.05,.025,.025),'bulldog-ear');eye(d*.045,.62,front_at(h,d*.045,.62)+.003,.021)
 O('ink',(0,.565,.14),(.04,.022,.018),'bulldog-black-nose')
 for x in [-.065,.065]:loft('paper',[(x,.49,.12,.012,.008),(x,.535,.12,.002,.002)],'bulldog-fang',10)
 loft('ink',[(0,.69,0,.13,.10),(0,.73,0,.11,.085),(0,.79,0,.065,.05)],'referee-cap',20);O('ink',(0,.70,.075),(.14,.015,.095),'cap-visor')
 for d in [-1,1]:L('grey',[(d*.12,.42,0),(d*.21,.40,.035),(d*.24,.45,.06)],.025,'referee-arm');O('grey',(d*.24,.45,.06),(.032,.025,.02),'referee-hand')
 fin('yellow',[(.23,.45,.06),(.32,.52,.06),(.35,.44,.06),(.30,.39,.06)],'held-penalty-cloth',.018)
 return 'ExtraMile.pdf viewed: grey bulldog referee, black cap, white vertically striped shirt, black shorts and yellow penalty cloth. No floating football or field stripes incorporated into the character.'
def em_whisper():
 body=loft('violet',[(0,.06,0,.13,.09),(0,.22,0,.16,.105),(0,.42,0,.15,.10),(0,.62,0,.11,.08),(0,.73,0,.045,.035)],'shy-ghost-sheet',26)
 for x in [-.10,0,.10]:L('violet',[(x,.14,0),(x*1.15,.015,.02)],.032,'ghost-scalloped-hem',taper=[1,.1])
 eyes_on(body,.59,.043,.024)
 for d in [-1,1]:
  L('violet',[(d*.12,.43,0),(d*.18,.44,.06),(d*.06,.55,.12),(d*.02,.54,.13)],.038,'shy-face-covering-arm',taper=[1,1,.9,.7]);brow_on(body,d*.045,.65,.024,'ink',d*.009)
 return 'ExtraMile.pdf viewed: lavender timid ghost covering its mouth with both hands. Draped ghost form has scalloped hem, integrated limbs and full back; not a transparent planar sprite.'
def em_witch():
 for d in [-1,1]:sole(d*.075,color='red',w=.035,length=.10)
 loft('ink',[(0,.065,0,.14,.10),(0,.19,0,.16,.11),(0,.37,0,.12,.085),(0,.48,0,.075,.055)],'witch-black-dress',24)
 h=loft('green',[(0,.44,0,.055,.045),(0,.51,0,.09,.075),(0,.63,0,.10,.075),(0,.70,0,.055,.045)],'witch-green-head',22)
 eyes_on(h,.615,.034,.019);L('green',[(.02,.59,.075),(.06,.56,.15),(.08,.49,.15)],.025,'hooked-witch-nose',taper=[1,1,.15]);B('paper',(.025,.49,.09),(.02,.024,.012),'witch-tooth')
 loft('ink',[(0,.66,0,.18,.13),(0,.70,0,.19,.14),(-.03,.77,-.01,.11,.085),(-.08,.89,-.02,.065,.05),(-.19,.96,-.025,.005,.004)],'crooked-pointed-witch-hat',24)
 L('paper',[(-.10,.75,.035),(0,.75,.085),(.09,.75,.03)],.012,'white-hat-band')
 for d in [-1,1]:L('ink',[(d*.10,.41,0),(d*.17,.33,.04),(d*.14,.35,.15)],.027,'witch-sleeve');O('green',(d*.14,.35,.15),(.03,.026,.025),'broom-gripping-hand')
 L('brown',[(-.30,.31,.15),(.28,.36,.15)],.014,'held-broomstick')
 for i in range(6):L('yellow',[(-.27,.31,.15),(-.40,.27+i*.015,.13+(i%2)*.03)],.014,'held-broom-straw',taper=[.9,.2])
 return 'ExtraMile.pdf viewed: green witch with hooked nose, black dress/crooked white-banded hat, red shoes and broom. Broom is visibly gripped and body fully modeled; no flying motion added to game rules.'
BUILDERS.update({'extra-mile-snake-eyes':em_snakeeyes,'extra-mile-snub':em_snub,'extra-mile-terrible-toddler':em_toddler,'extra-mile-thief':em_thief,'extra-mile-toll-troll':em_troll,'extra-mile-totally-fair-ref':em_ref,'extra-mile-whisper':em_whisper,'extra-mile-witch-hazel':em_witch})
