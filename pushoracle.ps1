# Deploy this website to the Oracle server (live at https://evebeautysalonandspa.com).
# Sends the files in this folder as they are now; no commit or push is needed first.
# The customer reviews on the server (reviews.json) are never sent, changed or deleted.
# After the copy every page must answer. When one does not, the server puts the old files back.
#
#   .\pushoracle.ps1            deploy
#   .\pushoracle.ps1 -DryRun    list what would change on the server; changes nothing on the site
#   .\pushoracle.ps1 -Rollback  put back the files the last deploy replaced
#   .\pushoracle.ps1 -Force     deploy even if files were edited on the server since the last deploy
param(
    [switch]$DryRun,
    [switch]$Rollback,
    [switch]$Force
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# What goes online. Anything else in this folder stays here.
$sendDirs  = "css", "js", "images", "fonts", "videos"
$sendFiles = "*.html", "review.php", "robots.txt", "sitemap.xml", "favicon.ico", "site.webmanifest"
# Known to stay here, so they are not reported as skipped.
$stayHere  = ".*", "node_modules", "data", "package*.json", "server.js", "README.md", "default.php",
             "reviews.php", "test-reviews.php", "pushoracle.ps1", "oracle-server.local.json"

# Runs on the server with bash. Single-quoted here-string: PowerShell expands nothing in it.
$remote = @'
set -uo pipefail
export LC_ALL=C
SITE="${SAMIRA_SITE_DIR:-/var/www/samirabeautician.com}"
URL="${SAMIRA_URL:-https://evebeautysalonandspa.com}"
WORK="${SAMIRA_WORK_DIR:-$HOME/samira-deploy}"
MODE="${SAMIRA_MODE:-deploy}"
FORCE="${SAMIRA_FORCE:-0}"
UPLOAD="${SAMIRA_UPLOAD:-}"
NEXT="$WORK/next"                # the files just sent
PREV="$WORK/prev"                # the files the last deploy replaced: the way back
SUMS="$WORK/deployed.sha256"     # what the last deploy left on the site

say() { printf '%s\n' "$*"; }
fail() { say "DEPLOY FAILED: $*"; exit 1; }
trap '[ -n "$UPLOAD" ] && rm -f "$UPLOAD"; rm -rf "$NEXT" "$WORK/page"' EXIT

[ -d "$SITE" ] || fail "no site folder at $SITE"
mkdir -p "$WORK" || fail "cannot create $WORK"
exec 9>"$WORK/lock"
flock -n 9 || { trap - EXIT; [ -n "$UPLOAD" ] && rm -f "$UPLOAD"; fail "another deploy is running on the server"; }

# Compares by content, so only files that really differ are written. reviews.json is out of reach.
copy_tree() { rsync -rcpi --chmod=D755,F644 --delete-delay --delay-updates --exclude=/reviews.json "${@:3}" "$1/" "$2/"; }
sums() { ( cd "$1" && find . -type f ! -path ./reviews.json -print0 | sort -z | xargs -0 sha256sum ); }
readable() { sed -E 's/^\*deleting +/  delete  /; s/^>f\+{9} /  new     /; s/^>f[^ ]+ /  update  /; /^[.c]/d'; }

# Every page must come back exactly as it is on disk, and review.php must return the list of reviews.
check() {
    local f p host
    host="${URL#*://}"
    sleep 3    # PHP can keep the old review.php for 2 seconds
    for f in "$SITE"/*.html; do
        p="$(basename "$f")"
        curl -sf --max-time 10 --resolve "$host:443:127.0.0.1" -o "$WORK/page" "$URL/$p" && cmp -s "$WORK/page" "$f" \
            || { say "  $URL/$p does not answer correctly"; return 1; }
    done
    curl -sf --max-time 10 --resolve "$host:443:127.0.0.1" -o "$WORK/page" "$URL/review.php" && head -c 1 "$WORK/page" | grep -q '\[' \
        || { say "  $URL/review.php does not return the reviews"; return 1; }
}

go_back() { copy_tree "$PREV" "$SITE" >/dev/null && sums "$SITE" > "$SUMS" && check; }

if [ "$MODE" = rollback ]; then
    [ -f "$PREV/index.html" ] || fail "no previous version is kept on the server"
    say "Putting back:"
    copy_tree "$PREV" "$SITE" -n | readable
    go_back || fail "the previous files are back, but the site does not answer correctly"
    say "Rolled back. $URL answers."
    exit 0
fi

# 1. Unpack next to the site and look at it before anything is touched.
rm -rf "$NEXT"; mkdir -p "$NEXT"
tar -xf "$UPLOAD" -C "$NEXT" || fail "the upload is damaged; the site is untouched"
for f in index.html review.php css js images; do
    [ -e "$NEXT/$f" ] || fail "$f is missing from the upload; the site is untouched"
done
rm -f "$NEXT/reviews.json"
php -l "$NEXT/review.php" >/dev/null 2>&1 || fail "review.php has a syntax error; the site is untouched"

# 2. Files edited straight on the server would be lost: say so and stop.
if [ -f "$SUMS" ] && ! edits="$(diff "$SUMS" <(sums "$SITE"))"; then
    say "Changed on the server since the last deploy:"
    printf '%s\n' "$edits" | sed -nE 's/^[<>] [0-9a-f]{64}  \.\//  /p' | sort -u
    if [ "$MODE" = deploy ] && [ "$FORCE" != 1 ]; then
        fail "copy those edits here first, or run again with -Force to replace them; the site is untouched"
    fi
fi

changes="$(copy_tree "$NEXT" "$SITE" -n)" || fail "could not compare the files; the site is untouched"
changes="$(printf '%s\n' "$changes" | readable)"
if [ -z "$changes" ]; then
    [ "$MODE" = deploy ] && sums "$SITE" > "$SUMS"
    say "Nothing to change: the site already has these files."
    exit 0
fi
if [ "$MODE" = dryrun ]; then say "Would change on the site:"; else say "Changing on the site:"; fi
say "$changes"
[ "$MODE" = dryrun ] && exit 0

# 3. Keep the running files, copy the new ones, check, go back by itself on failure.
mkdir -p "$PREV"
copy_tree "$SITE" "$PREV" >/dev/null || fail "could not keep a copy of the running site; the site is untouched"
[ -f "$SITE/reviews.json" ] && cp -p "$SITE/reviews.json" "$WORK/reviews.backup.json"
if copy_tree "$NEXT" "$SITE" >/dev/null && check; then
    sums "$SITE" > "$SUMS"
    say "Deployed. $URL answers. To undo: pushoracle.ps1 -Rollback"
    exit 0
fi
say "Putting the old files back"
go_back && fail "the new version was rolled back; the old one runs again"
fail "the old files are back, but the site still does not answer correctly"
'@
$remote = $remote -replace "`r", ""

# The server address, SSH user and key path live in an untracked file, never in git.
$cfgPath = Join-Path $PSScriptRoot "oracle-server.local.json"
if (-not (Test-Path $cfgPath)) {
    Write-Host "Missing oracle-server.local.json (kept out of git). Create it with:"
    Write-Host '  { "host": "<server address>", "user": "<ssh user>", "keyPath": "<full path to the SSH key>" }'
    exit 1
}
try { $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json }
catch { Write-Host "oracle-server.local.json is not valid JSON. Fix it, then run this again."; exit 1 }
if (-not $cfg.host -or -not $cfg.user -or -not $cfg.keyPath) { Write-Host "oracle-server.local.json needs host, user and keyPath."; exit 1 }
if (-not (Test-Path $cfg.keyPath)) { Write-Host "SSH key not found: $($cfg.keyPath)"; exit 1 }
$server = "$($cfg.user)@$($cfg.host)"
$sshOptions = "-i", $cfg.keyPath, "-o", "LogLevel=ERROR", "-o", "ConnectTimeout=15"

$mode = if ($Rollback) { "rollback" } elseif ($DryRun) { "dryrun" } else { "deploy" }
$vars = "SAMIRA_MODE=$mode SAMIRA_FORCE=$([int][bool]$Force)"
$tarFile = $null
try {
    if (-not $Rollback) {
        $send = @(Get-ChildItem -File | ForEach-Object { $_.Name } | Where-Object { $name = $_; $sendFiles | Where-Object { $name -like $_ } })
        $send += @($sendDirs | Where-Object { Test-Path $_ -PathType Container })
        $skipped = @(Get-ChildItem | Where-Object {
            $name = $_.Name
            $send -notcontains $name -and -not ($stayHere | Where-Object { $name -like $_ })
        })
        if ($skipped.Count -gt 0) {
            Write-Host "Not sent (add to the list at the top of pushoracle.ps1 if the site needs them):"
            $skipped | ForEach-Object { Write-Host "  $($_.Name)" }
        }

        $upload = "samira-upload-$([guid]::NewGuid().ToString('N')).tar"
        $tarFile = Join-Path $env:TEMP $upload
        # Windows' own tar: the one from Git reads "C:" as a server name.
        & "$env:SystemRoot\System32\tar.exe" -cf $tarFile --exclude Thumbs.db --exclude desktop.ini --exclude .DS_Store -- $send
        if ($LASTEXITCODE -ne 0) { throw "Could not pack the files. Nothing was sent." }
        Write-Host ("Sending {0:N0} MB..." -f ((Get-Item $tarFile).Length / 1MB))
        scp @sshOptions -C $tarFile "${server}:$upload"
        if ($LASTEXITCODE -ne 0) { throw "Upload failed. The site is untouched." }
        $vars += " SAMIRA_UPLOAD=`$HOME/$upload"
    }

    # Sent base64-encoded, so no quote or dollar sign is read by PowerShell, ssh or the login shell on the way.
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($remote))
    ssh @sshOptions $server ('f=$(mktemp) && echo ' + $b64 + ' | base64 -d > $f && ' + $vars + ' bash $f </dev/null; rc=$?; rm -f $f; exit $rc')
    if ($LASTEXITCODE -ne 0) { throw "Deploy failed (see the lines above)" }
}
finally {
    if ($tarFile) { Remove-Item $tarFile -Force -ErrorAction SilentlyContinue }
}
