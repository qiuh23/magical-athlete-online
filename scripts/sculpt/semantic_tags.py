"""Classify editable parts once, before joining meshes or painting skin weights."""
import re

MAT_TIER_SATIN = 0.0
MAT_TIER_MATTE = 0.5
MAT_TIER_GLOSSY = 1.0
FIELDS = dict(role="sculpt_role", material_tier="sculpt_mat_tier", preserve_detail="sculpt_preserve_detail",
              rigid_bone="sculpt_rigid_bone", wheel_id="sculpt_wheel_id", saddle="sculpt_saddle")


def tag_part(obj, *, role=None, material_tier=None, preserve_detail=None, rigid_bone=None, wheel_id=None, saddle=None):
    fields = locals()
    for key, prop in FIELDS.items():
        if fields[key] is not None:
            obj[prop] = fields[key]
    return obj


def words(pattern):
    return re.compile(r"(?:^|[-_.])(?:" + pattern + r")(?:$|[-_.])")


MATERIAL_RULES = [
    (words("visor-cloth|bow-wood|staff-wood|hat-crown"), MAT_TIER_MATTE),
    (words("eyes?|pupils?|goggles|glasses|visor|monocle|crowns?|troph(?:y|ies)|medals?|gold|metal|helmets?|buckles?|headlights?|rims?|bell|sword-blade|shoes?|boots?|soles?|sneakers?"), MAT_TIER_GLOSSY),
    (words("fabric|cloth|cap|hat|cape|apron|vest|scarf|tie|shirt|skirt|straw|wood|paper|cardboard|book|scroll|flag|banner|feather|stem|tire|rubber|fur|mane|grass|leaf|lily-pad|basket|sack|bag|rope|collar|fedora"), MAT_TIER_MATTE),
]
DETAIL = words("eyes?|pupils?|tooth|teeth|smile|mouth|whisker|nostril|nose|flower|spectacle|rims?|spokes?|suction|tentacle")
RIGID = words("staff|rapier|sword|wand|megaphone|calculator|held|fake-wheel|conjured-die|stirring-rod|mirror|shovel|sceptre|recliner|tree-trunk|hanging-branch|portal-rim")
WHEELS = {
    "speed-demon": (words("motorcycle-(?:tire|spoke)"), "axles"),
    "third-wheel": (words("wheel-(?:tire|spoke|hub)"), "single"),
    "show-off": (words("skate-wheel"), "corners"),
    "leaf-race-car": (words("car-wheel"), "corners"),
}
# Specific surfaces whose role names do not disclose their finish.
# These target editable parts, keeping the same material boundaries in both LODs.
MATTE_ROLES = {
    "baba-yaga": "hut-wall|pitched-roof|wall-cladding|door",
    "centaur": "sculpted-lock|swept-horse-tail",
    "flip-flop": "long-moustache|swept-hair",
    "gunk": "slack-smile",
    "hypnotist": "bow-knot|bow-loop",
    "inchworm": "feeler",
    "lackey": "cloak|sleeve",
    "leaptoad": "wide-frog-grin",
    "mastermind": "cloak",
    "mouth": "oral-cavity-back|glove",
    "rocket-scientist": "labcoat|scientist-hair",
    "scoocher": "shaggy-ear|seated-dog-body",
    "sisyphus": "toga|wispy-hair",
    "skipper": "raincoat|sou-wester|sleeve",
    "suckerfish": "suction-opening",
    "cheatah": "sweater",
    "critic": "jacket|sleeve",
    "hog-knight": "bowed-rider-leg",
    "hopfrog": "wide-frog-smile",
    "hotel": "hotel-walls|pitched-roof",
    "icarus": "coat|sleeve|wing-rib",
    "kingtripper": "royal-coat|royal-sleeve",
    "mole": "shaggy-mole-body|earth-clod",
    "mush": "surprised-expression",
    "nemesis": "drapery-fold",
    "party-pooper": "pajama|pajamas|nightcap",
    "soulmate": "open-love-smile",
    "spoilsport": "nostril",
    "streaker": "swept-back-tail",
    "stunner": "bent-brown-stalk",
    "switcharoo": "cream-pouch",
    "tail": "tail-spike",
    "the-hose": "open-garden-hose-loop|hose-tail",
    "extra-mile-broken-clock": "black-bowler",
    "extra-mile-doc-paradox": "scientist-coat|coat-sleeve|time-notebook",
    "extra-mile-dom-and-gary": "dom-cat-body|gary-mouse-body",
    "extra-mile-echo": "tree-trunk|hanging-branch",
    "extra-mile-gingy": "solid-gingerbread-person",
    "extra-mile-honey-pot": "held-dipper-ridge|held-honey-dipper",
    "extra-mile-lazy-bones": "recliner-seat|recliner-back|recliner-armrest|recliner-footrest",
    "extra-mile-oddball": "baseball-body|baseball-stitch",
    "extra-mile-pooh": "round-bear-body|round-bear-ear",
    "extra-mile-shuffler": "curved-card-body|held-card-fan",
    "extra-mile-snake-eyes": "held-card-fan",
    "extra-mile-snub": "shorts|bandage",
    "extra-mile-terrible-toddler": "white-diaper",
    "extra-mile-whisper": "ghost-sheet|ghost-scalloped-hem",
    "leaf-catfish": "ventral-fin|catfish-ear-fin",
    "leaf-kangaroo": "cream-pouch|pale-inner-ear",
    "leaf-lonely-wolf": "pale-chest-ruff|wolf-torso",
    "leaf-toucan": "pink-folded-wing",
    "wurstii-bucky-ohare": "trouser|tunic|sleeve|glove",
    "wurstii-bullet-bill": "rear-recess",
    "wurstii-dry-bones": "ribbed-plastron|plastron-rib",
    "wurstii-eric": "trouser|tunic|beard",
    "wurstii-jason-vorhees": "jacket|trouser|sleeve|glove",
    "wurstii-knuckles": "spiked-white-glove|white-chest-crescent",
    "wurstii-lakitu": "integrated-cloud",
    "wurstii-lizzie": "pale-lizard-belly|dorsal-spine",
    "wurstii-magikarp": "dorsal-inner|tail-inner",
    "wurstii-mr-game-and-watch": "silhouette-arm|silhouette-leg",
    "wurstii-olaf": "wooden-shield|shield-plank-seam|tunic|trouser",
    "wurstii-simon-belmont": "leather-tunic|brown-glove|whip",
    "wurstii-tails": "white-tail-tip|white-chest|white-glove",
    "wurstii-yoshi": "red-saddle",
    "wurstii-spot": "white-spot-glove|held-yoyo-string",
    "wurstii-burt": "trousers|trouser-stripe",
    "wurstii-fluffin-puffins": "puffin-wing",
    "hog-knight-hog": "curved-saddle|girth-strap",
}
GLOSSY_ROLES = {
    "baba-yaga": "window",
    "extra-mile-lazy-bones": "held-drink-bottle|bottle-neck",
    "wurstii-piranha-plant": "plant-tooth",
}
ROLE_TIERS = {
    MAT_TIER_MATTE: {id: words(roles) for id, roles in MATTE_ROLES.items()},
    MAT_TIER_GLOSSY: {id: words(roles) for id, roles in GLOSSY_ROLES.items()},
}
# Blender point attributes store numeric bone identifiers through the mesh joins.
RIGID_BONES = ("", "body", "arm_R", "arm_L", "head", "secondary", "left", "right")


def resolve_semantics(char_id, obj, registry_entry):
    role = obj.get("sculpt_role", obj.name.removeprefix(f"GEO-{char_id}-"))
    tier = next((value for pattern, value in MATERIAL_RULES if pattern.search(role)), MAT_TIER_SATIN)
    for finish, roles in ROLE_TIERS.items():
        if char_id in roles and roles[char_id].search(role):
            tier = finish
    wheel = 0
    if char_id in WHEELS:
        pattern, layout = WHEELS[char_id]
        if pattern.search(role):
            verts = obj.data.vertices
            x = sum(v.co.x for v in verts)
            y = sum(v.co.y for v in verts)
            wheel = {"single": 1, "axles": 1 + int(y >= 0), "corners": 1 + int(x > 0) + 2 * int(y > 0)}[layout]
    rigid = registry_entry["gripBone"] if RIGID.search(role) else ""
    if char_id == "leaf-revolutionary" and obj.data.materials[0].name == "toy-sw-brown":
        rigid = "body"
    defaults = dict(role=role, material_tier=tier, preserve_detail=bool(DETAIL.search(role)),
                    rigid_bone=rigid, wheel_id=wheel, saddle=(char_id == "hog-knight-hog" and bool(words("saddle").search(role))))
    return {key: obj.get(prop, defaults[key]) for key, prop in FIELDS.items()}


def bake_semantic_attributes(root, char_id, registry_entry):
    for obj in root.children_recursive:
        if obj.type != "MESH":
            continue
        part = resolve_semantics(char_id, obj, registry_entry)
        tag_part(obj, **part)
        tentacle = re.match(r"(?:curl-arm|suction)-(\d+)(?:-|$)", part["role"]) if char_id == "kraken" else None
        for name, value in (("sculpt_tentacle", int(tentacle[1]) + 1 if tentacle else 0), ("_MAT_TIER", part["material_tier"]), ("sculpt_detail", part["preserve_detail"]),
                            ("sculpt_rigid", RIGID_BONES.index(part["rigid_bone"])), ("sculpt_wheel", part["wheel_id"])):
            attr = obj.data.attributes.get(name) or obj.data.attributes.new(name, "FLOAT", "POINT")
            attr.data.foreach_set("value", [float(value)] * len(obj.data.vertices))
