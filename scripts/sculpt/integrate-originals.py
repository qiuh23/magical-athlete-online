import bpy,json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];stage=ROOT/'tmp/sculpt-stage'
ids=[a.split('=',1)[1]for a in sys.argv if a.startswith('--id=')]or ['coach','hare','gunk','copycat']
if '--economy-only'not in sys.argv:bpy.ops.wm.open_mainfile(filepath=str(ROOT/'assets/blender/toy-racers.blend'))
def recursive(o):
 return [o]+[v for c in o.children for v in recursive(c)]
if '--economy-only'not in sys.argv:
 for id in ids:
  for name in ['toy_'+id,'EDIT-'+id]:
   o=bpy.data.objects.get(name)
   if o:
    for v in reversed(recursive(o)):bpy.data.objects.remove(v,do_unlink=True)
  for act in list(bpy.data.actions):
   if act.name.startswith(id+'-'):bpy.data.actions.remove(act)
  with bpy.data.libraries.load(str(stage/(id+'.blend')),link=False)as (data,target):target.objects=data.objects
  for o in target.objects:
   if o and not o.users_collection:bpy.context.scene.collection.objects.link(o)
  bpy.data.objects['toy_'+id]['sculptVersion']='authored-20261024'
 bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/blender/toy-racers.blend'),compress=True)
# Use the same feature-preserving exporter (including export_attributes=True)
# for bundle integration and individual pack builds.
import runpy
sys.path.insert(0, str(Path(__file__).resolve().parent))
from registry import REGISTRY
build_economy = runpy.run_path(str(Path(__file__).with_name('build-economy.py')))['build']
for id in ids:
 build_economy(REGISTRY[id])
