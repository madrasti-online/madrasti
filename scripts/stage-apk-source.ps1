# Stage exactly one committed mobile tree on the dedicated Android builder; do not build or publish.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Commit,
    [string]$Target = 'ubuntu@198.244.213.43'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$target = $Target
$sha = git -C $root rev-parse --verify --end-of-options "${Commit}^{commit}"
if ($LASTEXITCODE -ne 0 -or $sha -notmatch '^[0-9a-f]{40}$') { throw 'Expected a Git commit.' }
$nonce = [guid]::NewGuid().ToString('N')
$archive = Join-Path ([IO.Path]::GetTempPath()) "madrasti-$sha-$nonce.tar"
$run = "/home/ubuntu/apk-builds/$sha-$nonce"
try {
    # git archive applies checkout conversions; do not export Windows CRLF into Linux shell scripts.
    git -C $root -c core.autocrlf=false archive --format=tar --prefix=src/ "--output=$archive" $sha -- apps/mobile packages
    if ($LASTEXITCODE -ne 0) { throw 'git archive failed.' }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    ssh -o BatchMode=yes $target "umask 077; mkdir -p /home/ubuntu/apk-builds && mkdir $run"
    if ($LASTEXITCODE -ne 0) { throw 'Could not create fresh build directory.' }
    scp -o BatchMode=yes $archive "${target}:$run/source.tar"
    if ($LASTEXITCODE -ne 0) { throw "Upload failed: $run" }
    $check = "cd $run && echo '$digest  source.tar' > source.sha256 && sha256sum --quiet -c source.sha256 && git get-tar-commit-id < source.tar | grep -Fxq $sha && tar -xOf source.tar src/apps/mobile/scripts/build-vps-apk.sh > build-vps-apk.sh && test -s build-vps-apk.sh"
    ssh -o BatchMode=yes $target $check
    if ($LASTEXITCODE -ne 0) { throw "Source verification or extraction failed: $run" }
    Write-Host "Staged commit $sha (archive SHA-256 $digest) on $target"
    Write-Output $run
} finally {
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
}
