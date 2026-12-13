"""Run /opt/homebrew/bin/blender -b -t 6 --factory-startup --python-exit-code 1 -P scripts/carnival/build-carnival-kits.py
Then run node scripts/carnival/compress-carnival-kits.mjs. Units are metres.
Blender (right, back, up) becomes glTF (right, up, forward)."""
from math import sin, cos, pi, tau, sqrt, radians, cosh
from pathlib import Path

import bpy
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'assets/blender/carnival-v1'
STAGE = ROOT / 'tmp/carnival-v1'
UP, FRONT, RIGHT = (0, 0, 1), (0, -1, 0), (1, 0, 0)
BULB = 'mech_status_beacon_bulb'
PALETTE = dict(red='f44735', yellow='ffda27', blue='254de4', mint='59b898',
               pink='f6a8d0', cream='fffdf4', ink='25464c', go='38d67a',
               leaf='68b048', lime='8cd05a', mat='f5ead4', coral='ee6850',
               wood='d8b282', oak='c79d68', gold='f2be42', steel='9fb0b5')
FINISH = dict(mat=(.71, 0), coral=(.70, 0), wood=(.56, 0), oak=(.56, 0),
              gold=(.28, .68), steel=(.34, .62))


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    key = 'yellow' if name == 'beacon_lens' else name
    rgb = [x / 255 for x in bytes.fromhex(PALETTE[key])]
    rgba = [x / 12.92 if x <= .04045 else ((x + .055) / 1.055)**2.4 for x in rgb] + [1]
    rough, metal = FINISH.get(key, (.36, 0))
    m.diffuse_color, m.roughness, m.metallic = rgba, rough, metal
    shader = m.node_tree.nodes.get('Principled BSDF')
    for socket, value in [('Base Color', rgba), ('Roughness', rough), ('Metallic', metal)]:
        shader.inputs[socket].default_value = value
    return m


def start(name):
    global root, collection
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    root = bpy.data.objects.new(name, None)
    root.empty_display_size = .05
    collection.objects.link(root)


def part(name, verts, faces, color, pos=(0, 0, 0), axis=UP, bevel=0, segments=1,
         smooth=False, colors=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.parent = root
    obj.location = pos
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = Vector(UP).rotation_difference(Vector(axis).normalized())
    slots = list(dict.fromkeys(colors or [color]))
    for key in slots:
        mesh.materials.append(material(key))
    for f in mesh.polygons:
        f.use_smooth = bool(smooth is True or (smooth and f.index < smooth))
        if colors:
            f.material_index = slots.index(colors[f.index])
    if bevel:
        b = obj.modifiers.new('Moulded edges', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, segments, 'ANGLE'
        b.angle_limit = radians(18)
        b.harden_normals = True
        w = obj.modifiers.new('Broad face highlights', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
    return obj


def plate(name, color, pos, outline, thickness, bevel, axis=FRONT, segments=1):
    # Counterclockwise outline viewed from the positive local Z axis.
    n = len(outline)
    v = [(x, y, z) for z in (-thickness/2, thickness/2) for x, y in outline]
    f = [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
    f += [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    return part(name, v, f, color, pos, axis, bevel, segments)


def box(name, color, pos, size, bevel, segments=1):
    x, y, z = size[0]/2, size[1]/2, size[2]
    return plate(name, color, pos, [(-x,-y),(x,-y),(x,y),(-x,y)], z, bevel, UP, segments)


def turn(name, color, pos, profile, n=14, axis=UP, closed=False, bands=None, phase=0, flat=False):
    """Revolve a (radius, axial distance) profile, optionally returning around a hollow core."""
    verts, faces, colors = [], [], []
    for r, z in profile:
        for i in range(n):
            a = phase + tau*i/n
            verts.append((r*cos(a), r*sin(a), z))
    for j in range(len(profile) if closed else len(profile)-1):
        lo, hi = j*n, ((j+1)%len(profile))*n
        for i in range(n):
            k = (i+1)%n
            faces.append((lo+i, lo+k, hi+k, hi+i))
            colors.append(bands[j] if bands else color)
    sides = len(faces)
    if not closed:
        end = len(verts)-n
        faces.extend([tuple(reversed(range(n))), tuple(range(end, end+n))])
        colors.extend([colors[0], colors[-1]])
    return part(name, verts, faces, color, pos, axis, smooth=0 if flat else sides, colors=colors)


def disc(name, color, z, radius, height, b=.008, n=12, xy=(0, 0), axis=UP):
    return turn(name, color, (*xy,z), [(radius-b,0),(radius,b),(radius,height-b),
                                      (radius-b,height)], n, axis)


def ball(name, color, pos, radii, n=10, rows=6, axis=UP):
    x, y, z = (radii,)*3 if isinstance(radii, (float,int)) else radii
    verts = [(0,0,-z)]
    for j in range(1, rows):
        a = pi*j/rows
        verts += [(x*sin(a)*cos(tau*i/n), y*sin(a)*sin(tau*i/n), -z*cos(a)) for i in range(n)]
    verts.append((0,0,z))
    faces = []
    for i in range(n):
        k = (i+1)%n
        faces += [(0,1+k,1+i),(-1+len(verts),len(verts)-1-n+i,len(verts)-1-n+k)]
        for j in range(rows-2):
            p = 1+j*n
            faces.append((p+i,p+k,p+n+k,p+n+i))
    return part(name, verts, faces, color, pos, axis, smooth=True)


def tube(name, color, points, radius, n=7, normal=FRONT):
    # Parallel transport a circular section, including along the rising spring.
    pts = list(map(Vector, points))
    verts, faces = [], []
    u = Vector(normal)
    for j, p in enumerate(pts):
        t = (pts[min(j+1,len(pts)-1)]-pts[max(0,j-1)]).normalized()
        v = t.cross(u).normalized()
        assert v.length > .99, name
        u = v.cross(t)
        for i in range(n):
            a = tau*i/n
            verts.append(p+radius*(u*cos(a)+v*sin(a)))
            if j:
                lo, hi = (j-1)*n, j*n
                k = (i+1)%n
                faces.append((lo+i, lo+k, hi+k, hi+i))
    sides = len(faces)
    faces += [tuple(reversed(range(n))),tuple(range(len(verts)-n,len(verts)))]
    return part(name, verts, faces, color, smooth=sides)


def star(name, color, pos, r, thick, axis=FRONT, spin=0, bevel=.006):
    outline = []
    for i in range(10):
        a = pi/2 + i*pi/5 + spin
        s = r*(.55 if i%2 else 1)
        outline.append((s*cos(a), s*sin(a)))
    return plate(name, color, pos, outline, thick, bevel, axis, 1)


def foot(scale=1, xy=(0,0)):
    for c,z,r,h,b in [('mint',0,.194,.066,.015),('cream',.059,.162,.053,.012),
                      ('gold',.106,.078,.045,.008)]:
        disc('Stepped foot', c, z*scale, r*scale, h*scale, b*scale, 12, xy)


def lights():
    start('prop_start_light')
    box('Sole','ink',(0,0,.037),(.42,.35,.074),.024,2)
    box('Grid','cream',(0,0,.098),(.375,.307,.074),.014)
    for side in (-1,1):
        for i in range(3):
            for j in (0,1):
                box('Chequer','ink',((i-1)*.11+(.5-j)*.055,side*.153,.08+.036*j),
                    (.055,.006,.036),.002)
    box('Shoulder','ink',(0,0,.146),(.334,.275,.047),.011)
    turn('Spindle','steel',(0,0,0),[(.106,.16),(.106,.19),(.068,.23),(.058,.26),
         (.058,.66),(.072,.69),(.103,.71),(.103,.74)],12)
    for h in (.225,.645):
        disc('Ferrule','gold',h,.078,.038)
    box('Signal case','ink',(0,0,1.084),(.397,.236,.77),.07,2)
    box('Back inlay','mint',(0,.117,1.084),(.294,.026,.637),.012,1)
    for z,c in zip((1.318,1.086,.854),('red','yellow','go')):
        turn('Recess','steel',(0,-.112,z),[(.107,0),(.111,.016),(.106,.027),
            (.092,.027),(.088,.018),(.088,0)],16, FRONT,True,
            ['steel','steel','steel','ink','ink','ink'])
        ball('Lens',c,(0,-.137,z),(.089,.089,.045),14,6,FRONT)
        # Overhanging curved half-shell with a rolled leading lip.
        v, f = [], []
        for r,d in [(.107,.011),(.121,.011),(.121,.104),(.116,.11),(.107,.106)]:
            for i in range(11):
                a = pi*i/10
                v.append((r*cos(a),-.11-d*(.59+.41*sin(a)),z+r*sin(a)))
        for j in range(5):
            for i in range(10):
                p, q = 11*j+i, 11*((j+1)%5)+i
                f.append((p,p+1,q+1,q))
        f += [tuple(11*j for j in range(5)),tuple(11*j+10 for j in reversed(range(5)))]
        part('Sun visor',v,f,'ink',smooth=50)
    for s in (-1,1):
        for z in (.78,1.386):
            ball('Screw','gold',(s*.149,-.118,z),.015,7,4)
    disc('Button','gold',1.46,.061,.025,.006)
    ball('Finial','gold',(0,0,1.506),.048)


def cannon():
    start('prop_confetti_cannon')
    box('Sled','oak',(0,0,.043),(.46,.51,.086),.036,2)
    box('Deck','mat',(0,0,.105),(.426,.47,.071),.026,1)
    for s in (-1,1):
        box('Cheek','wood',(s*.162,.028,.263),(.058,.275,.326),.026,2)
        disc('Trunnion','gold',.379,.085,.03,.007,14,(s*.188,.024),(s,0,0))
        disc('Axle','ink',.379,.045,.022,.005,10,(s*.21,.024),(s,0,0))
        star('Axle stamp','yellow',(s*.231,.024,.379),.033,.009,(s,0,0),bevel=.002)
    axis = Vector((0,-cos(radians(35)),sin(radians(35))))
    center = Vector((0,.024,.379))
    turn('Party barrel','red',center,[(.07,-.292),(.124,-.26),(.145,-.211),
        (.15,-.12),(.163,.19),(.18,.31),(.197,.382),(.177,.39),(.145,.32),
        (.127,.05)],18,axis,bands=['red']*7+['ink']*2)
    for d,r in [(-.185,.16),(.163,.176)]:
        turn('Hoop','gold',center,[(r-.012,d-.03),(r,d-.021),(r,d+.021),(r-.01,d+.03)],18,axis)
    turn('Bell','gold',center,[(.174,.288),(.182,.289),(.209,.366),(.22,.375),
        (.22,.403),(.211,.414),(.178,.414),(.166,.404),(.154,.345)],20,axis,True)
    ball('Wadding','pink',center+axis*.353,(.15,.15,.046),12,5,axis)
    for x,h,d,r,c,rot in [(-.084,.046,.405,.077,'yellow',.3),(.081,.063,.41,.068,'mint',-.3),
                          (.031,-.07,.414,.07,'blue',.4),(-.018,.016,.45,.062,'cream',-.12),
                          (-.081,-.06,.431,.042,'red',-.35)]:
        p = center + axis*d + Vector((x,h*axis.z,-h*axis.y))
        star('Confetti',c,p,r,.022,axis,rot,.004)


def bumper():
    start('prop_corner_bumper')
    box('Underslung rail','ink',(0,.02,.071),(1.686,.298,.142),.05,2)
    for i in range(-2,3):
        x, y = i*.298, i*i*.013
        obj = box('Pillow','red' if i%2==0 else 'mat',(x,y,.224),(.305,.313,.312),.062,2)
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler.z = i*.09
        disc('Button','gold',.372,.034,.018,.006,10,(x,y))
    for s in (-1,1):
        obj = box('Stop','mint',(s*.8,.089,.191),(.127,.297,.335),.058,2)
        obj.rotation_mode = 'XYZ'
        obj.rotation_euler.z = s*.196


def parasol():
    start('prop_parasol')
    foot(1.27)
    turn('Turned mast','wood',(0,0,0),[(.065,.18),(.065,.25),(.042,.3),(.036,1.45),
         (.068,1.535),(.068,1.65)],12)
    for h in (.25,.84,1.432):
        disc('Socket','gold',h,.059,.056,n=10)
    # A continuous double-sided sail with radiating ribs and a rolled, scalloped drop.
    v, f, colors = [], [], []
    sections = [(.043,1.79),(.253,1.768),(.53,1.68),(.742,1.548),(.802,1.48),
                (.81,1.46),(.81,1.401),(.8,1.389),(.788,1.397),(.78,1.465)]
    n = 40
    for j,(radius,h) in enumerate(sections):
        for i in range(n):
            a = tau*i/n + pi/8
            puff = sin(pi*(i%5)/5)
            r = radius*(1-.043*(1-puff))
            z = h + (.022*puff if 1 <= j <= 4 else -.122*puff if 6 <= j <= 8 else 0)
            v.append((r*cos(a),r*sin(a),z))
            if j:
                p,q = (j-1)*n+i, (j-1)*n+(i+1)%n
                f.append((p,p+n,q+n,q))
                colors.append('cream' if (i//5)%2==0 else 'red')
    part('Scalloped sail',v,f,'red',smooth=True,colors=colors)
    for i in range(8):
        a = tau*i/8 + pi/8
        tube('Spoke','oak',[(0,0,1.48),(.34*cos(a),.34*sin(a),1.617),
                            (.751*cos(a),.751*sin(a),1.457)],.012,5,UP)
        ball('Grommet','gold',(.775*cos(a),.775*sin(a),1.402),.022,6,4)
    disc('Cap','gold',1.764,.085,.047)
    ball('Ball top','yellow',(0,0,1.836),.061,12)


def bunting():
    start('prop_bunting_strand')
    def height(x):
        return 1.16+3.83*(cosh(x/3.83)-1)
    for s in (-1,1):
        x = s*1.6
        foot(.69,(x,0))
        profile = [(.044,.09),(.044,.19)]+[(.032,.21+j*.16) for j in range(9)]+[(.043,1.51)]
        turn('Striped standard','cream',(x,0,0),profile,10,
             bands=['mint','mint']+['cream','mint']*4+['gold'])
        disc('Collar','gold',1.454,.049,.069,.007,10,(x,0))
        ball('Finial','gold',(x,0,1.551),.054,9,5)
    tube('Catenary','ink',[(i*1.6/12,0,height(i*1.6/12)) for i in range(-12,13)],.014,6)
    for i,c in enumerate(('red','yellow','blue','mint','pink','yellow','red')):
        x = (i-3)*.406
        pos = (x,0,height(x))
        flag = plate('Pennant',c,pos,[(-.174,0),(-.022,-.303),(0,-.322),(.022,-.303),
                       (.174,0)],.032,.009)
        flag.rotation_quaternion = Matrix.Rotation(-x/3.83,4,'Y').to_quaternion() @ flag.rotation_quaternion
        for s in (-1,1):
            xx = x+s*.123
            ball('Eyelet','gold',(xx,-.016,height(xx)-.036),.015,6,3)


def trophy():
    start('prop_trophy_stand')
    for c,h,r,d,b in [('ink',0,.363,.108,.024),('cream',.095,.327,.113,.022),
                      ('gold',.19,.309,.032,.009),('coral',.214,.301,.083,.026)]:
        turn('Octagonal tier',c,(0,0,h),[(r-b,0),(r,b),(r,d-b),(r-b,d)],8,phase=pi/8,flat=True)
    box('Nameplate','gold',(0,-.302,.151),(.207,.019,.073),.009)
    for x in (-.078,.078):
        ball('Pin','ink',(x,-.313,.151),.009,7,4)
    turn('Pedestal','gold',(0,0,0),[(.155,.292),(.166,.305),(.166,.335),(.136,.35),
        (.121,.38),(.068,.417),(.049,.477),(.05,.552),(.103,.606)],16)
    disc('Stem enamel','ink',.463,.06,.052,.009)
    turn('Chalice','gold',(0,0,0),[(.058,.561),(.13,.613),(.181,.68),(.207,.775),
        (.219,.951),(.233,1.003),(.245,1.021),(.245,1.055),(.235,1.066),
        (.212,1.066),(.203,1.047),(.194,.952),(.183,.79),(.153,.704),(.092,.651)],22)
    for s in (-1,1):
        tube('Scroll handle','gold',[(s*x,0,z) for x,z in [
            (.198,.919),(.253,.982),(.294,.98),(.32,.941),(.318,.862),(.293,.817),
            (.224,.769),(.197,.728),(.214,.685),(.246,.681),(.261,.711)]],.026,8)
        ball('Scroll end','gold',(s*.261,0,.711),.031,8,4)
    disc('Rosette','gold',.829,.12,.042,.012,16,(0,-.184),FRONT)
    disc('Enamel field','red',.829,.098,.016,.006,16,(0,-.221),FRONT)
    star('Winner','gold',(0,-.241,.829),.085,.022)


def shrub():
    start('prop_toy_shrub')
    turn('Barrel planter','wood',(0,0,0),[(.267,0),(.287,.018),(.303,.126),(.326,.152),
         (.326,.193),(.307,.208)],18,bands=['oak','wood','oak','cream','cream'])
    disc('Lower hoop','oak',.023,.297,.033,.008,18)
    for x,y,z,r,c in [(-.207,-.01,.375,.215,'leaf'),(.185,.047,.382,.231,'leaf'),
                       (.01,.113,.454,.219,'lime'),(.039,-.145,.36,.204,'lime'),
                       (-.057,-.029,.508,.217,'leaf')]:
        ball('Topiary',c,(x,y,z),(r,r*.96,r*1.01),12,7)
    for x,y,z,c,az in [(-.268,-.198,.435,'coral',-.59),(.095,-.332,.394,'pink',.24),
                        (.304,-.131,.458,'yellow',.68),(-.093,-.216,.59,'yellow',-.25),
                        (.14,.017,.607,'pink',.87)]:
        a = Vector((sin(az),-cos(az),.55 if z<.55 else .9)).normalized()
        p = Vector((x,y,z))
        outline = []
        for i in range(15):
            t = tau*i/15
            r = [.042,.065,.065][i%3]
            outline.append((r*cos(t),r*sin(t)))
        plate('Blossom',c,p,outline,.032,.008,a)
        ball('Pollen','cream',p+.019*a,(.027,.027,.017),7,4,a)


def speaker():
    start('prop_speaker_post')
    foot(1.15)
    disc('Mast','steel',.158,.041,1.298,.009,12)
    for h in (.176,.943,1.231,1.355):
        disc('Clamp','gold',h,.057,.041,n=10)
    box('Switchbox','ink',(0,-.037,1.107),(.22,.158,.249),.037,2)
    box('Control face','cream',(0,-.117,1.108),(.167,.023,.184),.009)
    for z in (1.089,1.125,1.161):
        box('Louvre','ink',(0,-.13,z),(.111,.012,.013),.005)
    for s in (-1,1):
        ball('Button','red' if s<0 else 'mint',(s*.04,-.131,1.049),.016,8,4)
    box('Yoke','mint',(0,0,1.441),(.296,.148,.136),.035,2)
    for s in (-1,1):
        axis = Vector((s*.277,-.928,.28)).normalized()
        p = Vector((s*.064,.022,1.49))
        horn = turn('Horn','cream',p,[(.051,-.061),(.071,-.047),(.071,.044),(.082,.106),
            (.108,.175),(.137,.214),(.141,.235),(.134,.249),(.117,.249),(.111,.237),
            (.094,.194),(.062,.133),(.041,.087)],18,axis,
            bands=['ink','gold','cream','cream','cream','cream','cream','cream',
                   'coral','coral','coral','coral'])
        horn.scale = (.84,.84,1)
        turn('Phase plug','gold',p,[(.036,.082),(.037,.167),(.029,.192),(.012,.205)],12,axis)


def clip(width=.257):
    box('Snap shoe','ink',(0,0,.025),(width,.146,.05),.017,2)
    box('Insert','cream',(0,0,.052),(width-.029,.118,.035),.012,1)


def tiles():
    start('prop_tile_star')
    clip(.296)
    for name,c,y,r,d,b in [('Crest','gold',0,.128,.072,.011),
                           ('Inlay','yellow',-.035,.092,.013,.005)]:
        obj = star(name,c,(0,y,.118),r,d,bevel=b)
        obj.scale = (1.26,.88,1)

    start('prop_tile_hazard')
    box('Non-slip sole','ink',(0,0,.024),(.24,.24,.048),.02,2)
    turn('Cone','red',(0,0,0),[(.088,.044),(.1,.054),(.1,.069),(.088,.084),(.067,.16),
         (.068,.164),(.051,.229),(.047,.232),(.027,.311),(.024,.33),(.015,.338)],18,
         bands=['red']*4+['cream']*3+['red']*3)

    start('prop_tile_boost')
    clip()
    for x,c in ((-.074,'mint'),(.074,'yellow')):
        plate('Turbo fin',c,(x,0,.139),[(-.094,-.092),(-.003,-.092),(.098,0),
            (-.003,.092),(-.094,.092),(-.012,0)],.07,.012,segments=1)

    start('prop_tile_warp')
    disc('Foot','ink',0,.124,.051,.011,12)
    disc('Platform','mint',.045,.102,.026,.007,12)
    for s in (-1,1):
        tube('Prong','gold',[(s*x,0,z) for x,z in [(.044,.056),(.055,.092),(.088,.121),
             (.107,.169),(.113,.209)]],.014,8)
        ball('Clasp','gold',(s*.112,0,.211),.021,9,5)
    profile = [(.102,-.031),(.123,-.012),(.123,.012),(.102,.031),(.077,.019),(.071,0),(.077,-.019)]
    turn('Cut crystal','blue',(0,0,.245),profile,14,FRONT,True,
         ['blue','blue','mint','mint','blue','mint','blue'],flat=True)
    ball('Keystone','yellow',(0,-.023,.358),(.029,.018,.028))


def crown():
    start('prop_leader_crown')
    ball('Velvet cap','red',(0,0,.099),(.149,.149,.104),16,7)
    turn('Coronet','gold',(0,0,0),[(.145,0),(.16,.009),(.16,.029),(.15,.036),(.154,.08),
        (.164,.086),(.164,.105),(.153,.111),(.136,.1),(.136,.012)],25,closed=True)
    # Five flared peaks, with a rolled edge along the undulating rim.
    v,f = [],[]
    for j,(r,dz) in enumerate([(.149,0),(.158,.009),(.157,0),(.149,-.007),(.135,0),(.135,0)]):
        for i in range(40):
            a = tau*i/40-pi/2
            t = (1+cos(5*(a+pi/2)))*.5
            z = .092 if j in (0,5) else .124+.101*t+dz
            radius = r+.017*t if j not in (0,5) else r
            v.append((radius*cos(a),radius*sin(a),z))
            if j:
                p,q = (j-1)*40+i,(j-1)*40+(i+1)%40
                f.append((p,q,q+40,p+40))
    part('Royal points',v,f,'gold',smooth=True)
    for i in range(10):
        a = tau*i/10-pi/2
        axis = Vector((cos(a),sin(a),0))
        if i%2==0:
            ball('Pearl','gold',axis*.172+Vector((0,0,.227)),.026,8,5)
        p = axis*.152+Vector((0,0,.059))
        ball('Cabochon',('blue','mint','pink')[i%3],p,(.022,.022,.012),8,4,axis)


def gears():
    start('mech_gear_cluster')
    angle, pitch = .346, .01035
    dx, dz = 17*pitch*cos(angle), 17*pitch*sin(angle)
    for teeth,phase,x,z,metal,cap in [(10,angle,-dx/2+.015,.125,'gold','steel'),
                                     (7,angle+pi+pi/7,dx/2+.015,.125+dz,'steel','gold')]:
        outline = []
        for i in range(teeth):
            for offset,dr in [(-.31,-.019),(-.126,.015),(.126,.015),
                              (.31,-.019)]:
                a = phase+tau*(i+offset)/teeth
                r = teeth*pitch+dr
                outline.append((r*cos(a),r*sin(a)))
        plate('Spur %d'%teeth,metal,(x,0,z),outline,.043,.003,segments=1)
        k = teeth/10
        disc('Raised hub','ink',z,.049*k,.012,.004,14,(x,-.021),FRONT)
        disc('Boss',cap,z,.035*k,.014,.004,12,(x,-.031),FRONT)
        ball('Axle rivet',metal,(x,-.045,z),(.017*k,.011,.017*k),9,4)
        for i in range(5 if teeth==10 else 4):
            a = phase+tau*i/(5 if teeth==10 else 4)
            xy = (x+.065*k*cos(a),-.020)
            ball('Recess','ink',(*xy,z+.065*k*sin(a)),(.009*k,.003,.009*k),7,3)


def warning():
    start('mech_hazard_collar')
    # Continuous hollow octagonal shoe with mitred corner blocks.
    def corners(r,c):
        return [(r,-c),(r,c),(c,r),(-c,r),(-r,c),(-r,-c),(-c,-r),(c,-r)]
    v,f = [],[]
    for j,(r,c,z) in enumerate([(.281,.21,0),(.29,.214,.009),(.29,.214,.046),
                                 (.28,.21,.057),(.185,.14,.057),(.177,.135,.045),
                                 (.177,.135,.009),(.185,.14,0)]):
        v += [(x,y,z) for x,y in corners(r,c)]
        for i in range(8):
            p,q = j*8+i,j*8+(i+1)%8
            f.append((p,q,(q+8)%64,(p+8)%64))
    part('Chamfered rim',v,f,'ink')
    for j in range(4):
        rot = Matrix.Rotation(j*pi/2,2)
        for i in range(6):
            a,b = -.207+i*.069,-.207+(i+1)*.069
            u,v = -.147+i*.049,-.147+(i+1)*.049
            outline = [(.188,u if i==0 else u-.022),(.285,a if i==0 else a+.022),
                       (.285,b if i==5 else b+.022),(.188,v if i==5 else v-.022)]
            plate('Chevron','yellow' if i%2==0 else 'ink',(0,0,.061),
                  [rot@Vector(p) for p in outline],.036,.004,UP)
        plate('Corner','ink',(0,0,.059),[rot@Vector(p) for p in
              [(.188,.147),(.285,.207),(.207,.285),(.147,.188)]],.037,.004,UP)
        xy = rot@Vector((.212,.212))
        disc('Fastener','gold',.074,.026,.016,.005,10,xy)
        slot = ball('Slot','ink',(*xy,.09),(.014,.003,.001),6,3)
        slot.rotation_mode='XYZ'
        slot.rotation_euler.z=pi/4+j*pi/2


def spring():
    start('mech_spring_collar')
    for z in (0,.168):
        turn('Flange','steel',(0,0,z),[(.143,0),(.151,.008),(.151,.024),(.143,.032),
             (.091,.032),(.085,.026),(.085,.006),(.091,0)],18,closed=True)
        for i in range(6):
            a = tau*i/6+pi/6
            axis = Vector((cos(a),sin(a),0))
            ball('Retainer','red',axis*.15+Vector((0,0,z+.016)),(.014,.014,.008),6,3,axis)
    tube('3.5 turns','steel',[(.12*cos(7*pi*i/70),.12*sin(7*pi*i/70),.027+.146*i/70)
                               for i in range(71)],.015,7,UP)


def beacon():
    start('mech_status_beacon')
    disc('Gasket','ink',0,.108,.034,.008,16)
    turn('Brass housing','gold',(0,0,0),[(.101,.026),(.111,.038),(.111,.063),
        (.103,.074),(.096,.074),(.096,.088),(.09,.094)],16)
    turn(BULB,'beacon_lens',(0,0,0),[(.081,.086),(.081,.155),(.078,.177),(.069,.198),
         (.056,.214),(.035,.226),(.014,.231)],18)
    for i in range(4):
        a = pi/4+i*pi/2
        tube('Guard','gold',[(r*cos(a),r*sin(a),z) for r,z in [
            (.093,.065),(.093,.155),(.09,.183),(.078,.21),(.057,.229),(.027,.242)]],.007,6,(sin(a),-cos(a),0))
        ball('Rivet','steel',(.109*cos(a),.109*sin(a),.05),.01,7,4)
    disc('Cage cap','gold',.232,.039,.021, .005,12)
    ball('Pilot','red',(0,0,.253),(.021,.021,.009),9,4)


def finish(kit):
    bpy.context.view_layer.update()
    groups = list(bpy.context.scene.collection.children)
    dg = bpy.context.evaluated_depsgraph_get()
    for group in groups:
        # Bake the ground correction into children; never shift the placement node.
        pieces = [o for o in group.objects if o.type == 'MESH']
        bottom = min((o.matrix_world @ v.co).z for o in pieces
                     for v in o.evaluated_get(dg).data.vertices)
        for o in pieces:
            o.location.z -= bottom
        group.hide_viewport = group != groups[0]
        group.hide_render = group.hide_viewport
    bpy.context.view_layer.update()
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / (kit+'.blend')), compress=True)
    for group in groups:
        group.hide_viewport = group.hide_render = False
    bpy.context.view_layer.update()
    # Evaluate modifiers and combine only the export copy. Keep the pulse target isolated.
    for group in groups:
        bpy.ops.object.select_all(action='DESELECT')
        pieces = [o for o in group.objects if o.type == 'MESH' and o.name != BULB]
        for o in pieces:
            o.select_set(True)
        bpy.context.view_layer.objects.active = pieces[0]
        bpy.ops.object.convert(target='MESH')
        bpy.ops.object.join()
        obj = bpy.context.object
        obj.name = obj.data.name = group.name+'_shell'
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        print('Triangles',group.name,sum(len(f.vertices)-2 for o in group.objects
              if o.type=='MESH' for f in o.data.polygons))
    bpy.ops.export_scene.gltf(filepath=str(STAGE/(kit+'.glb')),export_format='GLB',
        export_yup=True,export_texcoords=False,export_normals=True,export_animations=False,
        export_cameras=False,export_lights=False,export_materials='EXPORT')


if __name__ == '__main__':
    assert bpy.app.version == (5,3,0), bpy.app.version
    SOURCE.mkdir(parents=True,exist_ok=True)
    STAGE.mkdir(parents=True,exist_ok=True)
    for kit, builders in [('carnival-props-kit',(lights,cannon,bumper,parasol,bunting,trophy,
                                                shrub,speaker,tiles,crown)),
                          ('mechanism-accents-kit',(gears,warning,spring,beacon))]:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.context.preferences.filepaths.file_preview_type = 'NONE'
        for build in builders:
            build()
        finish(kit)
