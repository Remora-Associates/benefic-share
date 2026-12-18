# Mirrors the four working folders into this repo (code, docs, skills, configs only), then reports what changed.
# Footage, renders, jobs, app data, Python venvs, model weights, caches and secrets stay on Z: and are never copied.
# Usage:  powershell -File tools\sync-repo.ps1     (then: git add -A; git commit; git push)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$os   = 'Z:\Remora Associates\CLAUDE CODE\OS SYSTEM'

# media and heavy binaries never go in (presets/assets keep their JSON, templates, SVGs, small images)
$media = @('*.mp4','*.mov','*.mkv','*.webm','*.avi','*.mxf','*.m4v','*.wav','*.mp3','*.m4a','*.aac','*.flac','*.ogg',
           '*.safetensors','*.onnx','*.pt','*.pth','*.bin','*.ckpt','*.exr','*.blend1','*.zip','*.7z')
$secrets = @('env.local','.env','.env.*','*.key','*.pem','credentials*.json','*API*KEY*.txt')
$common  = @('.git','node_modules','__pycache__','.venv','.venv-*','venv','.pytest_cache')   # .venv-* = engine\py\.venv-audio (M51), .venv-rea (M44)

function Sync-Folder($src, $dst, [string[]]$xd = @(), [string[]]$xf = @()) {
  # $common names match at any depth; $xd entries are folders under $src only (so 'retro' never hits .claude\skills\retro)
  $dirs = @($common) + @($xd | ForEach-Object { Join-Path $src $_ })
  $rc = @($src, $dst, '/MIR', '/MAX:5242880', '/R:1', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XJ', '/XD') + $dirs + @('/XF') + $media + $secrets + $xf
  & robocopy @rc | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $src (code $LASTEXITCODE)" }
}

# 1. Benefic editor (the Effects-page previews come from the demo build, see step 5)
Sync-Folder "$os\EDITOR\Benefic" "$repo\editor" `
  -xd @('.cache','inbox','projects','retro','YOUTUBE TUTORIALS','engine\py\models','assets\library','assets\music','assets\sfx','assets\archive','presets\soft-ugc\reference\compare-_test-raw')

# 2. RUBRIC Scripts (app code + skills; your scripts in app\data and the TTS venv/voices stay local)
Sync-Folder "$os\ROBONUGGET\robonuggets-rubric-scripts\rubric-scripts" "$repo\scripts" `
  -xd @('app\data','app\tts\voices','app\tts\cache')

# 3. RUBRIC Storyboards (app code; your boards in projects\ and env.local stay local)
Sync-Folder "$os\ROBONUGGET\rubric-storyboards-beta-v0.1\rubric-storyboards" "$repo\storyboards" `
  -xd @('projects')

# 4. Blender workspace (scripts, templates, specs; renders, cache and board frames stay local)
Sync-Folder "$os\BLENDER" "$repo\blender" `
  -xd @('renders','cache','vendor\blender_mcp\mcp\build') -xf @('*.png','*.jpg','*.jpeg','*.webp','*.gif','*.tif','*.tiff')

# 5. Effects-page previews rendered over the demo clip (benefic library with BENEFIC_LIBRARY_JOB=_demo-headset)
$demo = "$os\EDITOR\Benefic\.cache\demo-library"
if (Test-Path "$demo\library.json") {
  & robocopy $demo "$repo\editor\assets\library" /MIR /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed for demo previews" }
  # each style's own preview still -> the same style rendered over the demo clip
  Get-ChildItem "$repo\editor\presets\*\preview\still.jpg" | ForEach-Object {
    $style = $_.Directory.Parent.Name; $demoStill = "$demo\previews\preset-$style.jpg"
    if (Test-Path $demoStill) { Copy-Item $demoStill $_.FullName -Force } else { Remove-Item $_.FullName -Force; Write-Warning "no demo still for ${style}: removed its preview" }
  }
} else { Write-Warning "No demo previews yet ($demo): run tools\build-demo-previews.ps1 first" }

# 6. safety: refuse to continue if anything looks like a key
$hits = Get-ChildItem $repo -Recurse -File -Force | Where-Object { $_.FullName -notmatch '\\\.git\\' -and $_.Length -lt 2MB } |
  Select-String -Pattern 'sk-ant-[A-Za-z0-9_-]{20,}','sk-[A-Za-z0-9]{32,}','AIza[0-9A-Za-z_-]{35}','gh[pousr]_[A-Za-z0-9]{30,}','xox[baprs]-[A-Za-z0-9-]{10,}','pk_[A-Za-z0-9]{20,}','AKIA[0-9A-Z]{16}','eyJhbGciOi[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}' -List
if ($hits) { $hits | ForEach-Object { Write-Warning "possible secret: $($_.Path):$($_.LineNumber)" }; throw 'Possible secrets found: fix before committing' }

git -C $repo status --short | Measure-Object | ForEach-Object { "Changed paths: $($_.Count)" }
