"""Closed surfaces and explicit finishes shared by the Priority 20 builders."""

def satin(part, *, detail=False, bone=None):
    return tag_part(part, material_tier=MAT_TIER_SATIN, preserve_detail=detail, rigid_bone=bone)


def matte(part, *, detail=False, bone=None):
    return tag_part(part, material_tier=MAT_TIER_MATTE, preserve_detail=detail, rigid_bone=bone)


def gloss(part, *, detail=True, bone=None):
    return tag_part(part, material_tier=MAT_TIER_GLOSSY, preserve_detail=detail, rigid_bone=bone)


def sculpt_mesh(color, name, vertices, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    part = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(part)
    return add(part, color, name)


def mouth_volume(x, y, z, half_width, half_height, *, corners=.02, skew=0,
                 color='dark', name='sculpted-mouth', follow=None, bone=None):
    """A recessed bowl with an enclosed rear and a shaped lip silhouette."""
    sides = 24
    points = []
    for radius, depth in ((1,.010), (.78,.016), (.51,.004), (.14,-.001), (1,-.014)):
        for i in range(sides):
            a = math.tau*i/sides
            u, v = radius*math.cos(a), radius*math.sin(a)
            px = x+u*half_width
            py = y+v*half_height+corners*u*u+skew*u
            points.append((px, py, (follow(px,py) if follow else z)+depth))
    faces = [tuple(range(3*sides,4*sides)), tuple(reversed(range(4*sides,5*sides)))]
    for lower, upper in ((0,1),(1,2),(2,3),(4,0)):
        for i in range(sides):
            j = (i+1)%sides
            faces.append((lower*sides+i, lower*sides+j, upper*sides+j, upper*sides+i))
    return satin(sculpt_mesh(color,name,points,faces), detail=True, bone=bone)


def face_grin(host, x, y, width, height, *, corners=.018, skew=0, teeth=False, bone=None):
    def surface(px,py):
        return front_at(host,px,py)
    mouth_volume(x,y,0,width,height,corners=corners,skew=skew,follow=surface,bone=bone)
    if teeth:
        for d in (-1,1):
            px=x+d*width*.24
            py=y+height*.38+skew*d*.24
            gloss(B('paper',(px,py,surface(px,py)+.013),(width*.43,height*.62,.012),'rounded-incisor'),bone=bone)


def band(color, tag, center, rx, rz, radius, *, phase=0):
    x,y,z = center
    return L(color, [(x+rx*math.cos(a),y+phase*math.cos(a),z+rz*math.sin(a))
                     for a in (math.tau*i/16 for i in range(17))],radius,tag)


def round_box(color, p, size, name, bevel=.035):
    part = B(color,p,size,name)
    mod = part.modifiers[0]
    mod.width = bevel
    mod.segments = 4
    return part


def baked_modifier(part, modifier):
    select([part])
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def jacket_tails(color, x, y, z, width, length):
    for d in (-1,1):
        matte(fin(color,[(x+d*width*.29,y,z+.03),(x+d*width*.81,y+.02,z-.02),
                        (x+d*width,y-length,z-.045),(x+d*width*.17,y-length*.95,z+.03)],
                  'open-coat-tail',.034))


def arm_pose(color, hand_color, points, radius, name, *, grip=False, cloth=True):
    finish = matte if cloth else satin
    finish(L(color,points,radius,name,taper=[1.16,1,.78]),bone="body" if grip else None)
    x,y,z=points[-1]
    satin(O(hand_color,(x,y,z),(radius*1.22,radius*1.19,radius),'sculpted-hand'),
          detail=grip,bone="body" if grip else None)
