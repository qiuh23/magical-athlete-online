"""Authored replacement sample sculptures. Actual source references recorded per design.
Blender 4.3+, no game rules or maps touched. Stages individual originals for bundle assembly.
"""
import bpy,math,json,sys,bmesh
from pathlib import Path
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from registry import select_entries
from stage_export import export_stage
from articulate import articulate
from semantic_tags import tag_part, bake_semantic_attributes, MAT_TIER_SATIN, MAT_TIER_MATTE, MAT_TIER_GLOSSY
base=ROOT/'scripts/generate-second-wind-models.py'
original_file=__file__;__file__=str(base)
exec(compile(base.read_text().split('models=[]; roots=[]; edit_roots=[]')[0].replace('(8,6)','(16,10)').replace('cv.resolution_u=3','cv.resolution_u=6').replace('cv.bevel_resolution=1','cv.bevel_resolution=2'),str(base),'exec'))
__file__=original_file
exec(compile((ROOT/'scripts/sculpt/priority-shapes.py').read_text(), 'priority-shapes.py', 'exec'))
OUT=ROOT/'tmp/sculpt-stage';OUT.mkdir(parents=True,exist_ok=True)
# Common construction tools only; each silhouette below is individually authored.
def loft(color,rings,tag,sides=20):
 if any(word in tag for word in ['head','cranium','face']) and rings[-1][3]>.025 and rings[-1][4]>.025:
  x,y,z,rx,rz=rings[-1];rings=[*rings,(x,y+.022,z,rx*.6,rz*.6),(x,y+.038,z,.002,.002)]
 # Cubic interpolation gives a continuous authored silhouette rather than stacked ring corners.
 dense=[]
 for j in range(len(rings)-1):
  a=rings[max(0,j-1)];b=rings[j];c=rings[j+1];d=rings[min(len(rings)-1,j+2)]
  for k in range(3):
   t=k/3;v=[.5*(2*b[q]+(-a[q]+c[q])*t+(2*a[q]-5*b[q]+4*c[q]-d[q])*t*t+(-a[q]+3*b[q]-3*c[q]+d[q])*t*t*t)for q in range(5)];v[3]=max(.002,v[3]);v[4]=max(.002,v[4]);dense.append(v)
 dense.append(rings[-1]);rings=dense
 vs=[]
 for x,y,z,rx,rz in rings:
  for i in range(sides):
   a=i*2*math.pi/sides;vs.append((x+rx*math.cos(a),y,z+rz*math.sin(a)))
 fs=[tuple(reversed(range(sides)))]+[(j*sides+i,j*sides+(i+1)%sides,(j+1)*sides+(i+1)%sides,(j+1)*sides+i) for j in range(len(rings)-1)for i in range(sides)]+[tuple(range((len(rings)-1)*sides,len(rings)*sides))]
 mesh=bpy.data.meshes.new(tag);mesh.from_pydata(vs,[],fs);mesh.update();o=bpy.data.objects.new(tag,mesh);scene.collection.objects.link(o);return add(o,color,tag)
def union(objects,tag,voxel=.009,ratio=.4):
 select(objects);o=objects[0];bpy.context.view_layer.objects.active=o;bpy.ops.object.join();o.name='GEO-'+current['id']+'-'+tag
 m=o.modifiers.new('Continuous sculpt union','REMESH');m.mode='VOXEL';m.voxel_size=voxel;bpy.ops.object.modifier_apply(modifier=m.name)
 m=o.modifiers.new('Sculpt polish','SMOOTH');m.factor=.7;m.iterations=3;bpy.ops.object.modifier_apply(modifier=m.name)
 m=o.modifiers.new('Retopology budget','DECIMATE');m.ratio=ratio;bpy.ops.object.modifier_apply(modifier=m.name)
 for p in o.data.polygons:p.use_smooth=True
 return o
def front_at(host,x,y):
 from mathutils.bvhtree import BVHTree
 bpy.context.view_layer.update();tree=BVHTree.FromObject(host,bpy.context.evaluated_depsgraph_get());hit=tree.ray_cast(Vector((x,-2,y)),Vector((0,1,0)))
 if hit[0] is None:raise RuntimeError('No facial host at '+str((x,y)))
 return -hit[0].y
def eye(x,y,z,s=.03,pupilx=0,tilt=0):
 white=O('paper',(x,y,z),(s,s*1.15,s*.36),'eye-white')
 pupil=O('ink',(x+pupilx,y,z+s*.30),(s*.36,s*.60,s*.11),'eye-pupil')
 for part in (white,pupil): tag_part(part, material_tier=MAT_TIER_GLOSSY, preserve_detail=True)
 return white
def sole(x,z=.02,color='ink',w=.063,length=.10):
 return tag_part(loft(color,[(x,0,z,w*.75,length*.8),(x,.012,z,w,length),(x,.04,z+.008,w*.96,length*.97),(x,.075,z-.018,w*.67,length*.6)],'sculpted-shoe',16), material_tier=MAT_TIER_GLOSSY)
def coach():
 # Actual card: green lizard, white varsity jacket, red sleeves/cap, purple megaphone.
 for x in [-.095,.095]:sole(x,color='red')
 loft('green',[(0,.07,0,.11,.075),(0,.18,0,.14,.10),(0,.32,0,.14,.10),(0,.45,0,.12,.085)],'lizard-abdomen')
 loft('paper',[(0,.18,-.015,.165,.115),(0,.25,-.015,.172,.115),(0,.43,-.02,.148,.105),(0,.53,-.02,.17,.09),(0,.56,-.02,.10,.065)],'tailored-varsity-jacket')
 # open jacket front exposes ribbed green chest
 loft('green',[(0,.19,.103,.058,.016),(0,.4,.092,.058,.018),(0,.54,.045,.055,.04)],'open-jacket-chest',16)
 for y in [.23,.28,.33,.38]:L('olive',[(-.045,y,.121),(0,y-.005,.128),(.045,y,.121)],.005,'belly-fold')
 for d in [-1,1]:
  L('red',[(d*.14,.5,0),(d*.20,.43,.02),(d*.23,.45,.12)],.051,'raglan-sleeve')
  O('paper',(d*.235,.45,.125),(.048,.045,.027),'knit-cuff');O('green',(d*.234,.455,.148),(.043,.035,.035),'closed-hand')
  L('red',[(d*.08,.55,.055),(d*.045,.48,.108)],.018,'folded-collar')
 for y in [.25,.34,.43]:O('red',(-.085,y,.105),(.012,.012,.007),'jacket-button')
 L('green',[(0,.23,-.08),(0,.15,-.18),(-.11,.10,-.22),(-.17,.13,-.17)],.043,'curled-tail',taper=[1.6,1.2,.7,.1])
 h=loft('green',[(0,.5,0,.08,.07),(0,.58,0,.12,.10),(-.015,.68,0,.145,.12),(-.015,.77,-.015,.12,.10),(-.015,.81,-.015,.075,.06)],'lizard-head')
 sn=O('green',(.025,.675,.13),(.155,.069,.14),'long-lizard-snout');union([h,sn],'integrated-head-snout',.009,.38)
 for x in [-.055,.035]:eye(x,.758,.087,.032,pupilx=.005)
 for x in [-.035,.065]:O('ink',(x,.707,.232),(.009,.005,.008),'nostril')
 L('ink',[(-.09,.639,.164),(0,.621,.225),(.11,.643,.192)],.005,'lizard-grin')
 for x in [-.045,0,.045]:B('paper',(x,.633,.211),(.034,.024,.009),'grin-tooth')
 loft('red',[(-.015,.787,-.02,.135,.11),(-.015,.82,-.025,.13,.108),(-.02,.866,-.03,.10,.087),(-.025,.883,-.035,.035,.035)],'soft-baseball-cap')
 O('red',(.035,.80,.12),(.14,.017,.09),'curved-visor')
 # One low-volume megaphone held by right hand, not a detached giant accessory.
 K('violet',(.235,.51,.18),.025,.078,.14,'megaphone',rot=(math.pi/2,0,0))
 O('ink',(.235,.51,.252),(.055,.055,.004),'megaphone-interior');L('violet',[(.235,.48,.16),(.235,.445,.17),(.235,.45,.20)],.012,'megaphone-handle')
 return 'Publisher card p22 viewed: green lizard, white/red varsity jacket, red cap, purple megaphone. Back tailoring/tail pose inferred.'
def hare():
    for x in [-.11,.11]:
        satin(sole(x,z=.061,color='aqua',w=.079,length=.127))
    # The forehead, cheek bulge, chin and chest are one continuous loft.
    # Profile widths ease into each other through the chin instead of pinching at the neck.
    h=satin(loft('aqua',[(0,.051,.011,.102,.091),(0,.156,-.017,.163,.132),
                         (0,.285,-.017,.182,.137),(0,.406,-.014,.166,.136),
                         (0,.492,-.011,.142,.134),(0,.548,.006,.139,.137),
                         (0,.604,.033,.145,.145),(0,.658,.035,.148,.143),
                         (0,.717,.006,.151,.122),(0,.769,-.015,.115,.083),
                         (0,.802,-.027,.061,.053),(0,.817,-.026,.009,.013)],
                  'rabbit-cheeks-body',28))
    for d in [-1,1]:
        satin(loft('aqua',[(d*.065,.757,-.04,.056,.039),(d*.103,.847,-.077,.058,.035),
                           (d*.16,.969,-.102,.05,.03),(d*.226,1.04,-.141,.034,.024),
                           (d*.264,1.064,-.162,.006,.005)],'swept-rabbit-ear',16))
        matte(L('blue',[(d*.073,.804,-.015),(d*.113,.888,-.046),(d*.192,1.012,-.088),
                        (d*.242,1.043,-.126)],.018,'soft-inner-ear',taper=[.42,1,.73,.06]))
    arm_pose('aqua','aqua',[(-.116,.46,.02),(-.194,.391,.064),(-.155,.353,.154)],.041,'tucked-left-paw',cloth=False)
    arm_pose('aqua','aqua',[(.115,.457,.024),(.186,.42,.065),(.175,.453,.15)],.037,'raised-right-paw',cloth=False)
    for x,y in [(-.153,.35),(.175,.455)]:
        matte(O('blue',(x,y,.182),(.027,.025,.013),'matte-paw-pad'),detail=True)
    for x in [-.051,.051]:
        eye(x,.728,front_at(h,x,.728)+.006,.035,pupilx=.004)
    gloss(O('red',(0,.662,.178),(.038,.027,.026),'red-rabbit-nose'))
    face_grin(h,0,.602,.072,.030,corners=.016)
    for x in [-.019,.019]:
        gloss(B('paper',(x,.603,.182),(.034,.048,.027),'protruding-incisor'))
    satin(O('aqua',(0,.219,-.137),(.088,.085,.090),'rounded-rabbit-tail'))
    return 'Swept-eared rabbit with one uninterrupted head and body surface, glossy incisors and matte paw pads.'

def gunk():
 # Melted goo with asymmetrical drooping face, not a circular badge of spheres.
 rings=[]
 for j,(y,rx,rz,cx) in enumerate([(0,.255,.20,0),(.026,.29,.23,0),(.055,.24,.20,0),(.11,.15,.13,0),(.20,.13,.11,.015),(.35,.115,.10,.045),(.49,.12,.10,.07),(.58,.095,.082,.09),(.62,.035,.04,.10)]):rings.append((cx,y,0,rx,rz))
 body=loft('olive',rings,'melted-asymmetric-core',32)
 # Sculpt broad liquid lobes as one continuous mass.
 lobes=[body]
 for i in range(7):
  a=i*2*math.pi/7;lobes.append(O('olive',(math.cos(a)*.22,.04,math.sin(a)*.18),(.09,.04,.075),'liquid-edge'))
 nose=L('olive',[(.06,.49,.07),(.02,.39,.15),(-.015,.26,.155),(-.045,.24,.13)],.044,'long-drooping-nose',taper=[1.3,1.1,.9,.25]);lobes.append(nose)
 union(lobes,'continuous-slime-puddle',.009,.25)
 eye(.03,.535,.107,.023,pupilx=.007);eye(.092,.54,.105,.024,pupilx=.007)
 L('olive',[(.003,.556,.107),(.029,.55,.116),(.05,.558,.107)],.009,'sleepy-left-lid')
 L('olive',[(.069,.56,.105),(.091,.556,.115),(.114,.56,.105)],.009,'sleepy-right-lid')
 L('ink',[(.07,.40,.093),(.092,.37,.095),(.11,.395,.075)],.004,'slack-smile');O('red',(.096,.365,.094),(.013,.021,.007),'small-tongue')
 for x,z in [(-.16,.09),(.19,.015),(-.10,-.08)]:O('green',(x,.063,z),(.025,.012,.022),'slime-bubble')
 return 'Publisher card p23 viewed: olive dripping goo, drooping elongated nose, drowsy eyes and pooled base. Free-standing rear is a project interpretation.'
def copycat():
    for d,skin,tie in [(-1,'aqua','violet'),(1,'blue','yellow')]:
        x=d*.171
        z=-.021 if d<0 else .019
        stretch=1.116 if d<0 else 1
        before=set(current['root'].children)
        for dx in [-.047,.047]:
            sole(x+dx,z=z,color='ink',w=.039,length=.066)
        satin(loft(skin,[(x,.05,z,.076,.062),(x,.163,z,.105,.077),(x,.305,z,.097,.073),
                         (x,.394,z,.086,.064),(x,.442,z,.064,.051)],'cat-body',17))
        h=satin(loft(skin,[(x,.416,z,.068,.051),(x,.46,z+.005,.109,.073),
                           (x,.545,z,.115,.083),(x,.624,z-.006,.101,.071),
                           (x,.661,z-.012,.070,.048)],'copycat-head',20),detail=True)
        for side in [-1,1]:
            satin(loft(skin,[(x+side*.076,.616,z-.008,.041,.029),
                             (x+side*.095,.691,z-.017,.034,.023),
                             (x+side*.109,.766,z-.025,.006,.005)],'pointed-cat-ear',12),detail=True)
            matte(L('violet',[(x+side*.076,.642,z+.022),(x+side*.097,.698,z+.006),
                              (x+side*.107,.743,z-.010)],.013,'inner-cat-ear',taper=[.5,1,.05]))
            eye(x+side*.044,.573,front_at(h,x+side*.044,.573)+.006,.025,pupilx=.004)
        satin(O('paper',(x,.508,z+.072),(.070,.045,.031),'cream-cat-muzzle'),detail=True)
        gloss(O('ink',(x,.535,z+.099),(.021,.013,.013),'cat-nose'))
        mouth_volume(x,.494,z+.103,.037,.012,corners=.012,skew=d*.005,name='cat-smile')
        for side in [-1,1]:
            matte(L('paper',[(x+side*.063,.436,z+.048),(x+side*.028,.394,z+.078)],
                    .019,'folded-cat-collar'))
        matte(fin(tie,[(x-.014,.392,z+.082),(x+.015,.392,z+.082),(x+.026,.307,z+.09),
                       (x,.283,z+.092),(x-.023,.315,z+.09)],'contrasting-cat-tie',.020))
        for yy in [.326,.359]:
            matte(L('ink' if d<0 else 'violet',[(x-.018,yy,z+.101),(x+.015,yy-.013,z+.101)],.006,'tie-diagonal'))
        if d<0:
            arm_pose(skin,skin,[(x-.077,.35,z),(x-.121,.27,z+.028),(x-.086,.231,z+.09)],.026,'cat-hand-at-hip',cloth=False)
        else:
            arm_pose(skin,skin,[(x+.08,.354,z),(x+.117,.31,z+.04),(x+.143,.348,z+.10)],.025,'cat-greeting-paw',cloth=False)
        satin(L(skin,[(x,.154,z-.053),(x+d*.074,.211,z-.132),(x+d*.099,.344,z-.11)],
                .025,'differently-curled-tail',taper=[1.2,1,.04]))
        for part in set(current['root'].children)-before:
            part.data.transform(Matrix.Diagonal((1,1,stretch,1)))
    return 'Two sky-blue and indigo cats with offset ears and poses, contrasting ties and a continuous gap between their heads.'

BUILDERS={'coach':coach,'hare':hare,'gunk':gunk,'copycat':copycat}
exec(compile((ROOT/'scripts/sculpt/design-samples-extra.py').read_text(),str(ROOT/'scripts/sculpt/design-samples-extra.py'),'exec'))
exec(compile((ROOT/'scripts/sculpt/design-originals.py').read_text(),str(ROOT/'scripts/sculpt/design-originals.py'),'exec'))
exec(compile((ROOT/'scripts/sculpt/design-second-wind.py').read_text(),str(ROOT/'scripts/sculpt/design-second-wind.py'),'exec'))
exec(compile((ROOT/'scripts/sculpt/design-extra-mile.py').read_text(),str(ROOT/'scripts/sculpt/design-extra-mile.py'),'exec'))
exec(compile((ROOT/'scripts/sculpt/design-leaf.py').read_text(),str(ROOT/'scripts/sculpt/design-leaf.py'),'exec'))
exec(compile((ROOT/'scripts/sculpt/design-wurstii.py').read_text(),str(ROOT/'scripts/sculpt/design-wurstii.py'),'exec'))
bpy.context.preferences.filepaths.file_preview_type='NONE'
bpy.context.preferences.filepaths.save_version=0
for row in select_entries(sys.argv):
 id=row['id']
 for old in list(bpy.data.objects):bpy.data.objects.remove(old,do_unlink=True)
 for act in list(bpy.data.actions):bpy.data.actions.remove(act)
 root=bpy.data.objects.new('EDIT-'+id,None);scene.collection.objects.link(root);current={'id':id,'root':root}
 reference=BUILDERS[id]()
 bake_semantic_attributes(root,id,row)
 game=merge_game(root,id,height_limit=row['heightTarget']*row['distantBoost'],footprint=.5899)
 game['edition']=row['edition']
 total=sum(sum(len(p.vertices)-2 for p in ob.data.polygons)for ob in game.children if ob.type=='MESH')
 limit=3950 if row['edition']=='original'else 7800
 if total>limit:
  for ob in game.children:
   if ob.type=='MESH':
    bpy.context.view_layer.objects.active=ob;mod=ob.modifiers.new('Per-character mobile export cap','DECIMATE');mod.ratio=limit/total;bpy.ops.object.modifier_apply(modifier=mod.name)
 if row['edition']=='wurstii':
  points = [v.co for obj in game.children for v in obj.data.vertices]
  center = [(min(v[i] for v in points) + max(v[i] for v in points)) / 2 for i in range(2)]
  offset = Matrix.Translation((-center[0], -center[1], 0))
  for obj in [*root.children, *game.children]:
   obj.data.transform(offset)
  meshes=[o for o in game.children if o.type=='MESH'];palette=bpy.data.materials.new('sculpt_vertex_palette');palette.use_nodes=True
  bsdf=next(node for node in palette.node_tree.nodes if node.type=='BSDF_PRINCIPLED');bsdf.inputs['Base Color'].default_value=(1,1,1,1);bsdf.inputs['Roughness'].default_value=.74
  color_node=palette.node_tree.nodes.new('ShaderNodeVertexColor');color_node.layer_name='SculptColor';palette.node_tree.links.new(color_node.outputs['Color'],bsdf.inputs['Base Color'])
  for ob in meshes:
   c=next(node for node in ob.data.materials[0].node_tree.nodes if node.type=='BSDF_PRINCIPLED').inputs['Base Color'].default_value[:];attr=ob.data.color_attributes.new(name='SculptColor',type='FLOAT_COLOR',domain='CORNER')
   for value in attr.data:value.color=c
   ob.data.materials.clear();ob.data.materials.append(palette)
  select(meshes);bpy.context.view_layer.objects.active=meshes[0];bpy.ops.object.join();bpy.context.object.parent=game;bpy.context.object.name=id+'_vertex_sculpt'
 for mat in MATS.values():
  bs=next(node for node in mat.node_tree.nodes if node.type=='BSDF_PRINCIPLED');bs.inputs['Roughness'].default_value=.74;bs.inputs['Coat Weight'].default_value=.025
 motion={'__file__':str(ROOT/'scripts/refine-racer-motion.py'),'__name__':'racer_motion'};exec(compile(Path(motion['__file__']).read_text(),motion['__file__'],'exec'),motion)
 profile={'QUAD':'quadruped','WHEEL':'wheel'}.get(row['motionProfile'],row['motionProfile'].lower())
 prefix=id+'-' if row['edition']=='original' else ''
 arm=motion['rig'](game,id,prefix,profile,head_joint_height=row.get('headJointHeight',.61),fall_squash=row.get('fallSquash',False))

 articulate(game,arm,id,prefix)
 for track in arm.animation_data.nla_tracks: track.mute=False
 export_stage(game,OUT/(id+'.glb'),export_attributes=True)
 for o in [root,*root.children]:o.hide_render=True;o.hide_set(True)
 for datablocks in [bpy.data.meshes,bpy.data.curves,bpy.data.armatures]:
  for item in list(datablocks):
   if item.users==0:datablocks.remove(item)
 bpy.ops.wm.save_as_mainfile(filepath=str(OUT/(id+'.blend')),compress=True)
 (OUT/(id+'.json')).write_text(json.dumps({'id':id,'generator':'Blender '+bpy.app.version_string,'sourceReference':reference,'status':'sculpted-pending-visual-qa'},indent=2))
 print('STAGED',id,flush=True)
