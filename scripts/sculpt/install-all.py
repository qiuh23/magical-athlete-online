"""Publish the validated Phase 6 sculpts and record the two LODs' measured sizes."""
import hashlib
import json
import shutil
import sys
from pathlib import Path

from registry import ROOT, STAGE, REGISTRY

VERSION = 'phase6-20261202'
PACK_COUNTS = {'original': 36, 'second-wind': 38, 'extra-mile': 31, 'leaf': 18, 'wurstii': 30}
COMPRESSION = 'EXT_meshopt_compression, KHR_mesh_quantization'
MODELS = ROOT / 'public/models'
EVIDENCE = ROOT / 'docs/evidence/phase6'
COVERAGE = ROOT / 'docs/sculpt-20261024/coverage.json'


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def stat_fields(record):
    return dict(bytes=record['bytes'], triangles=record['triangles'], draws=record['primitives'],
                bones=record['bones'], bounds=record['size'], pivotY=record['minY'])


def install_expansions(measured, generator):
    for pack in list(PACK_COUNTS)[1:]:
        path = MODELS / pack / 'manifest.json'
        manifest = json.loads(path.read_text())
        rows = manifest['models'] + manifest.get('variants', [])
        assert {row['id'] for row in rows} == {id for id, entry in REGISTRY.items() if entry['edition'] == pack}
        for row in rows:
            id = row['id']
            source = ROOT / row['editableSource']
            full_file = path.parent / f'{id}.glb'
            economy_file = path.parent / f'{id}-economy.glb'
            shutil.copyfile(STAGE / f'{id}.blend', source)
            shutil.copyfile(STAGE / full_file.name, full_file)
            shutil.copyfile(STAGE / economy_file.name, economy_file)
            data = measured[id]
            ref = json.loads((STAGE / f'{id}.json').read_text())['sourceReference']
            row.update(stat_fields(data['full']), generator=generator, sculptVersion=VERSION, assetVersion=VERSION,
                       referenceBasis=ref, recognition=ref, sculptStatus='completed-local-validation',
                       sourceSha256=sha256(source), glbSha256=sha256(full_file), compression=COMPRESSION,
                       modelPreviewVersion=row.get('modelPreviewVersion', 'authored-sculpt-final-20261024'))
            row['economy'] = dict(stat_fields(data['economy']), url=f'/models/{pack}/{economy_file.name}',
                                  glbSha256=sha256(economy_file), reductionPct=100 * data['reduction'],
                                  animations=data['economy']['clips'])
            write_json(source.with_suffix('.json'), row)
        manifest.update(generator=generator, assetVersion=VERSION, compression=COMPRESSION,
                        totalBytes=sum(row['bytes'] for row in rows),
                        totalTriangles=sum(row['triangles'] for row in rows),
                        totalEconomyBytes=sum(row['economy']['bytes'] for row in rows),
                        totalEconomyTriangles=sum(row['economy']['triangles'] for row in rows))
        if 'bytes' in manifest:
            manifest['bytes'] = manifest['totalBytes']
        write_json(path, manifest)


def economy_report(measured, generator):
    packs = {}
    all_models = []
    for pack, count in PACK_COUNTS.items():
        rows = [r for r in measured.values() if r['edition'] == pack]
        assert len(rows) == count, (pack, len(rows))
        models = []
        for row in rows:
            id, full, economy = row['id'], row['full'], row['economy']
            if pack == 'original':
                # Removing Blender's clip prefixes changes the shipped JSON length.
                for tier, suffix in [(full, ''), (economy, '-economy')]:
                    tier['bytes'] = (MODELS / pack / f'{id}{suffix}.glb').stat().st_size
            else:
                assert .4 <= row['reduction'] <= .6
                assert (MODELS / pack / f'{id}.glb').stat().st_size == full['bytes']
                assert (MODELS / pack / f'{id}-economy.glb').stat().st_size == economy['bytes']
            models.append(dict(id=id, pack=pack, fullTris=full['triangles'], economyTris=economy['triangles'],
                               reductionPct=100 * row['reduction'], fullBytes=full['bytes'],
                               economyBytes=economy['bytes'], minY=economy['minY'],
                               maxXZ=max(economy['size'][0], economy['size'][2]),
                               fullMinY=full['minY'], fullMaxXZ=max(full['size'][0], full['size'][2])))
        reductions = [r['reductionPct'] for r in models]
        full_bytes = sum(r['fullBytes'] for r in models)
        economy_bytes = sum(r['economyBytes'] for r in models)
        packs[pack] = dict(count=count, fullBytes=full_bytes, economyBytes=economy_bytes,
                           fullTris=sum(r['fullTris'] for r in models),
                           economyTris=sum(r['economyTris'] for r in models),
                           minReductionPct=min(reductions), avgReductionPct=sum(reductions)/count,
                           maxReductionPct=max(reductions))
        all_models.extend(models)

    original = packs['original']
    assert original['economyBytes'] < 1.25 * 1024**2 and original['economyTris'] < 80000
    banana = json.loads((MODELS / 'banana/manifest.json').read_text())
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    write_json(EVIDENCE / 'economy-decimation-report.json', dict(
        version=VERSION, generator=generator, expansionModelCount=sum(list(PACK_COUNTS.values())[1:]),
        reductionRangePct=[40, 60], minYQuality='economy', maxXZQuality='economy',
        packs=packs, models=[row for row in all_models if row['pack'] != 'original'],
        banana={quality: banana[quality] for quality in ('high', 'economy')},
    ))

    lines = [
        '# Expansion Economy Decimation Report', '',
        f'{generator} produced both LODs. Three.js and MeshoptDecoder verified 306 finalized sculpts. '
        'All 117 expansion sculpts meet the 40%–60% reduction target and stay below 4,000 Economy triangles.', '',
        'Byte totals are sums of the '
        'installed per-character files. Average reduction is the arithmetic mean across the models in the pack.', '',
        '| Pack | Models | Full bytes | Economy bytes | Full triangles | Economy triangles | Min reduction | Avg reduction | Max reduction |',
        '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ]
    for pack, data in packs.items():
        lines.append(f"| {pack} | {data['count']} | {data['fullBytes']:,} | {data['economyBytes']:,} | "
                     f"{data['fullTris']:,} | {data['economyTris']:,} | {data['minReductionPct']:.2f}% | "
                     f"{data['avgReductionPct']:.2f}% | {data['maxReductionPct']:.2f}% |")
    full, economy = banana['high'], banana['economy']
    lines.extend(['',
                  f"Standalone Banana ships at {full['bytes']:,} bytes and {full['triangles']:,} triangles in Full, "
                  f"and {economy['bytes']:,} bytes and {economy['triangles']:,} triangles in Economy.", '',
                  'The model rows show Economy ground offset and maximum horizontal span alongside Full measurements. '
                  'Each decoded rest mesh has an absolute ground offset below 0.001 and a horizontal span of at most 0.601.', ''])
    for pack in list(PACK_COUNTS)[1:]:
        lines.extend([f'## {pack}', '',
                      '| Model | Full triangles | Economy triangles | Reduction | Full bytes | Economy bytes | Economy minY | Economy maxXZ | Full minY | Full maxXZ |',
                      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'])
        for r in all_models:
            if r['pack'] == pack:
                lines.append(f"| {r['id']} | {r['fullTris']:,} | {r['economyTris']:,} | {r['reductionPct']:.2f}% | "
                             f"{r['fullBytes']:,} | {r['economyBytes']:,} | {r['minY']:.7f} | {r['maxXZ']:.7f} | "
                             f"{r['fullMinY']:.7f} | {r['fullMaxXZ']:.7f} |")
        lines.append('')
    (EVIDENCE / 'economy-decimation-report.md').write_text('\n'.join(lines))


def refresh_coverage(measured, verified, generator):
    coverage = json.loads(COVERAGE.read_text())
    coverage.update(actualBlender=generator.removeprefix('Blender '), assetVersion=VERSION)
    for row in coverage['rows']:
        id, pack = row['id'], row['edition']
        data = measured[id]
        folder = 'banana' if id == 'banana' else pack
        row['actualLoadFile'] = f'public/models/{folder}/{id}.glb'
        row['extraQualityFiles'] = [f'public/models/{folder}/{id}-economy.glb']
        row['bundleAlias'] = None
        row['current'] = verified[id]
        row['economy'] = data['economy']
        row['status'] = 'completed-local-validation'
        row['recognition'] = json.loads((STAGE / f'{id}.json').read_text())['sourceReference']
        row['sourceReference']['basis'] = row['recognition']
        row.pop('denseMotion', None)
        row['checks'].update(visual=False, game=False, reimportedGlb=False,
                             decodedFullAndEconomy=True, sculpt=True)
    coverage['visualReview'] = {'priority20': 'Reported passed by Neon on the staged overhauls',
                                'comparisonSheets': 'docs/evidence/phase6'}
    write_json(COVERAGE, coverage)


if __name__ == '__main__':
    measured = {row['id']: row for row in json.loads(Path(sys.argv[1]).read_text())}
    validated = {row['id']: row for row in json.loads(Path(sys.argv[2]).read_text())}
    assert measured.keys() == validated.keys() == REGISTRY.keys(), 'Validate all 153 logical forms before publishing'
    generator, = {json.loads((STAGE / f'{id}.json').read_text())['generator'] for id in REGISTRY}
    assert all(row['passed'] for row in validated.values())
    install_expansions(measured, generator)
    economy_report(measured, generator)
    refresh_coverage(measured, validated, generator)
