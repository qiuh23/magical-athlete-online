#!/usr/bin/env bash
# Run on the instance, from a reviewed checkout at the requested commit.
# Usage: sudo bash scripts/deploy/update.sh <full-commit-sha> [Linux-production-bundle.tar.gz]
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo 'Run with sudo.' >&2; exit 1; }
export PATH=/opt/node/bin:$PATH
SCRIPT_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
source "$SCRIPT_DIR/target-paths.sh"
if [[ ${DEPLOY_LOCK_HELD:-false} != true ]]; then
    exec env DEPLOY_LOCK_HELD=true flock --wait 900 "/run/lock/magical-athlete-$DEPLOY_TARGET.deploy.lock" /bin/bash "$0" "$@"
fi
COMMIT=${1:?Pass a full reviewed commit SHA}
[[ $COMMIT =~ ^[0-9a-f]{40}$ ]] || { echo 'A full commit SHA is required.' >&2; exit 1; }
BUNDLE=${2:-}
if [[ -n $BUNDLE ]]; then
    BUNDLE=$(realpath -- "$BUNDLE")
    [[ -f $BUNDLE && -f $BUNDLE.sha256 ]] || { echo 'Bundle and its trusted CI SHA256 sidecar are required.' >&2; exit 1; }
    (cd "$(dirname -- "$BUNDLE")" && sha256sum --check "$(basename -- "$BUNDLE").sha256")
    tar -tzf "$BUNDLE" | awk '/^\// || /(^|\/)\.\.($|\/)/ {bad=1} END {exit bad}' || { echo 'Unsafe archive path.' >&2; exit 1; }
else
    [[ $(git rev-parse HEAD) == "$COMMIT" && -z $(git status --porcelain --untracked-files=no) ]] || { echo 'Checkout must be clean and match the requested commit.' >&2; exit 1; }
fi
BASE=$DEPLOY_BASE
ENV_FILE=/etc/magical-athlete/server.env
if [[ $DEPLOY_TARGET == preview ]]; then ENV_FILE=/etc/magical-athlete-preview/server.env; fi
grep -Fqx 'SITE_EDITION=cn' "$ENV_FILE" || { echo 'Node deployment requires SITE_EDITION=cn.' >&2; exit 1; }
# Block the new release on low space, corrupt audit storage or a known audit
# write failure. Do this before unpacking a bundle or switching any app pointer.
bash "$SCRIPT_DIR/disable-cn-audit.sh"
bash "$SCRIPT_DIR/security-preflight.sh"
# A checked build is identified by both its source and workflow run. Reusing
# a same-commit directory would retain an older run's deployment.json/.ready.
# Manual source deployments keep their existing forty-character directory.
RELEASE_NAME=$(node --input-type=module - "$SCRIPT_DIR/ci-install.mjs" "$COMMIT" "${DEPLOY_BUILD_ID:-}" <<'NODE'
import {pathToFileURL} from 'node:url';
const {releaseName}=await import(pathToFileURL(process.argv[2]).href);
console.log(releaseName(process.argv[3],process.argv[4]));
NODE
)
RELEASE=$BASE/releases/$RELEASE_NAME
if [[ ! -f $RELEASE/.ready ]]; then
    [[ ! -e $RELEASE ]] || { echo 'Incomplete release already exists; inspect it before retrying.' >&2; exit 1; }
    install -d -m 0750 -o root -g "$DEPLOY_GROUP" "$RELEASE"
    if [[ -n $BUNDLE ]]; then
        python3 "$SCRIPT_DIR/extract-release.py" "$BUNDLE" "$RELEASE"
        node --input-type=module -e 'import fs from "node:fs"; if(fs.statSync(process.argv[1]).size>65536)throw Error("Release manifest is oversized"); const release=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); if(release.commit!==process.argv[2] || release.platform!==process.platform || release.arch!==process.arch || release.nodeMajor!==24 || Number(process.versions.node.split(".")[0])!==24)throw Error("Bundle commit/platform/architecture/Node version mismatch");' "$RELEASE/release.json" "$COMMIT"
        [[ -f $RELEASE/dist/client/index.html && -f $RELEASE/dist/server/server/index.js ]] || { echo 'Bundle is incomplete.' >&2; exit 1; }
    else
        git archive "$COMMIT" | tar -x -C "$RELEASE"
        (cd "$RELEASE" && pnpm install --frozen-lockfile && pnpm typecheck && pnpm build)
    fi
    node --input-type=module - "$RELEASE/dist/client" <<'SITE'
import fs from 'node:fs';
const dir=process.argv[2];for(const file of ['site-edition.json','backends.json','lobby/config.json'])if(JSON.parse(fs.readFileSync(`${dir}/${file}`,'utf8')).siteEdition!=='cn')throw Error('Node artifact must contain matching domestic assets and configuration.');
SITE
    touch "$RELEASE/.ready"
    chown -R "root:$DEPLOY_GROUP" "$RELEASE"
    chmod -R g+rX,o-rwx "$RELEASE"
fi
[[ ! -f $DEPLOY_DATA/rooms.sqlite ]] || DEPLOY_TARGET="$DEPLOY_TARGET" bash "$SCRIPT_DIR/backup.sh"
PREVIOUS=$(readlink -f "$BASE/current" || true)
if [[ -n $PREVIOUS && $PREVIOUS != "$RELEASE" ]]; then ln -sfn "$PREVIOUS" "$BASE/previous"; fi
ln -sfn "$RELEASE" "$BASE/current.next"
mv -Tf "$BASE/current.next" "$BASE/current"
systemctl enable "$DEPLOY_SERVICE"
systemctl restart "$DEPLOY_SERVICE"
for attempt in {1..20}; do
    if curl --fail --silent "http://127.0.0.1:$DEPLOY_PORT/api/health" >/dev/null && curl --fail --silent "http://127.0.0.1:$DEPLOY_PORT/api/security/health" | python3 -c 'import json,sys; sys.exit(0 if json.load(sys.stdin).get("ok") is True else 1)'; then
        if bash "$SCRIPT_DIR/security-maintenance.sh"; then
            touch "$RELEASE/.security-aware"
            if ! node --input-type=module - "$SCRIPT_DIR/ci-install.mjs" "$BASE" <<'NODE'
import {pathToFileURL} from 'node:url';
const {pruneReleases}=await import(pathToFileURL(process.argv[2]).href);
try { await pruneReleases(process.argv[3]); }
catch (error) { console.error(error.message); process.exitCode=1; }
NODE
            then
                echo 'Warning: release cleanup failed; the new release is active.' >&2
            fi
            echo "Active $DEPLOY_TARGET commit: $COMMIT"; exit 0
        fi
        break
    fi
    sleep 1
done
echo 'Health check failed; restoring the previous release.' >&2
if [[ -n $PREVIOUS ]]; then
    if ! node --input-type=module - "$PREVIOUS/dist/client/site-edition.json" <<'SITE'
import fs from 'node:fs';if(JSON.parse(fs.readFileSync(process.argv[2],'utf8')).siteEdition!=='cn')throw Error('Legacy rollback would reopen mainland features.');
SITE
    then
        systemctl stop "$DEPLOY_SERVICE"
        logger -p daemon.err -t game-security 'Unsafe legacy fallback refused; game remains paused for forward repair.' || true
        exit 1
    fi
    ln -sfn "$PREVIOUS" "$BASE/current.next"; mv -Tf "$BASE/current.next" "$BASE/current"; systemctl restart "$DEPLOY_SERVICE"
fi
exit 1
