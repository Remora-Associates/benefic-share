<#
Blender workspace wrapper. Run from anywhere:
  & "Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\BLENDER\scripts\blender.ps1" render-book <slug> [-Aspect 16x9,9x16] [-Cycles] [-Preview] [-Frames N] [-SaveBlend]
  & ...\blender.ps1 render-book -All [-Aspect ...] [-Cycles]
  & ...\blender.ps1 build-template          # regenerates templates\book-turntable\book-turntable.blend
  & ...\blender.ps1 run <script.py> [args]  # any script headless
  & ...\blender.ps1 render-hottake "HOT/TAKE" [-Preview] [-Mov] [-SaveBlend] [extra args, e.g. --set fire.flame_emission=90]
  & ...\blender.ps1 render-guessless "Refer a Friend" -Category "Other evergreen" -Num "No. 01" [-Preview] [-Mov]
#>
param(
    [Parameter(Position = 0, Mandatory = $true)][string]$Command,
    [Parameter(Position = 1)][string]$Target,
    [string]$Aspect = "16x9,9x16",
    [switch]$Cycles,
    [switch]$Preview,
    [switch]$All,
    [switch]$SaveBlend,
    [switch]$Title,
    [switch]$Mov,
    [int]$Frames = 0,
    [string]$Category = "",
    [string]$Num = "",
    [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)
$ErrorActionPreference = "Stop"
$Blender = "Z:\BLENDER\blender.exe"
$Root = Split-Path -Parent $PSScriptRoot
$Tpl = Join-Path $Root "templates\book-turntable"

function Invoke-BookRender([string]$slug) {
    $bookDir = Join-Path $Root "books\$slug"
    if (-not (Test-Path $bookDir)) { throw "No book folder: $bookDir" }
    $out = Join-Path $Root "renders\$slug"
    $a = @("--book", $bookDir, "--out", $out, "--aspect", $Aspect)
    if ($Cycles) { $a += "--cycles" }
    if ($Preview) { $a += "--preview" }
    if ($SaveBlend) { $a += "--save-blend" }
    if ($Frames -gt 0) { $a += @("--frames", "$Frames") }
    & $Blender -b --factory-startup -P (Join-Path $Tpl "render_book.py") -- @a 2>&1 |
        Where-Object { $_ -match "^\[book\]|Error|Traceback|line \d+|Saved:" }
}

switch ($Command) {
    "render-book" {
        if ($All) {
            Get-ChildItem (Join-Path $Root "books") -Directory | Where-Object { $_.Name -notlike "_*" } |
                ForEach-Object { Invoke-BookRender $_.Name }
        } else {
            if (-not $Target) { throw "Usage: render-book <slug> | -All" }
            Invoke-BookRender $Target
        }
    }
    "render-arc" {
        # "Old books, new inbox" opener (templates\arc-throw). -Preview renders 10 check frames instead.
        # Default output: transparent PNG sequence, no title (user adds it in their editor) + preview mp4.
        # -Title burns the title in, -Mov adds a ProRes 4444 .mov, -All renders every books\* folder (not _*).
        $slugs = if ($All) { Get-ChildItem (Join-Path $Root "books") -Directory | Where-Object { $_.Name -notlike "_*" } | ForEach-Object Name }
                 elseif ($Target) { @($Target) } else { throw "Usage: render-arc <slug> | -All [-Preview] [-Title] [-Mov] [-SaveBlend]" }
        foreach ($s in $slugs) {
            $bookDir = Join-Path $Root "books\$s"
            if (-not (Test-Path $bookDir)) { throw "No book folder: $bookDir" }
            $a = @("--book", $bookDir, "--out", (Join-Path $Root "renders\$s"))
            if ($Preview) { $a += @("--preview", "8,25,40,50,60,64,75,85,95,112") }
            if ($SaveBlend) { $a += "--save-blend" }
            if ($Title) { $a += "--title" }
            if ($Mov) { $a += "--mov" }
            & $Blender -b --factory-startup -P (Join-Path $Root "templates\arc-throw\render_arc.py") -- @a 2>&1 |
                Where-Object { $_ -match "^\[arc\]|^\[title\]|Error|Traceback|failed" }
        }
    }
    "render-flap" {
        # Flap-reveal opener (templates\flap-reveal): bird flap in, clap + reveal, spine-first fall. -Preview = 12 check frames.
        # Default output: transparent PNG sequence, no title + preview mp4. -Mov adds ProRes 4444. -All = every books\* folder (not _*).
        $slugs = if ($All) { Get-ChildItem (Join-Path $Root "books") -Directory | Where-Object { $_.Name -notlike "_*" } | ForEach-Object Name }
                 elseif ($Target) { @($Target) } else { throw "Usage: render-flap <slug> | -All [-Preview] [-Mov] [-SaveBlend]" }
        foreach ($s in $slugs) {
            $bookDir = Join-Path $Root "books\$s"
            if (-not (Test-Path $bookDir)) { throw "No book folder: $bookDir" }
            $a = @("--book", $bookDir, "--out", (Join-Path $Root "renders\$s"))
            if ($Preview) { $a += @("--preview", "1,6,12,18,25,34,46,52,70,92,100,110") }
            if ($SaveBlend) { $a += "--save-blend" }
            if ($Mov) { $a += "--mov" }
            & $Blender -b --factory-startup -P (Join-Path $Root "templates\flap-reveal\render_flap.py") -- @a 2>&1 |
                Where-Object { $_ -match "^\[flap\]|Error|Traceback|failed" }
        }
    }
    "render-hottake" {
        # Hot Take opener (templates\hot-take). Target = the words, lines split on "/". Cycles + fire sim.
        $a = @()
        if ($Target) { $a += @("--text", $Target) }
        if ($Preview) { $a += @("--preview", "7,30,47,58,68,78,90,104") }
        if ($SaveBlend) { $a += "--save-blend" }
        if ($Mov) { $a += "--mov" }
        if ($Rest) { $a += $Rest }
        & $Blender -b --factory-startup -P (Join-Path $Root "templates\hot-take\render_hottake.py") -- @a 2>&1 |
            Where-Object { $_ -match "^\[ht\]|Error|Traceback|failed" }
    }
    "render-guessless" {
        # Guess Less opener (templates\guess-less). Target = campaign title; -Category / -Num for the card.
        $a = @()
        if ($Target) { $a += @("--title", $Target) }
        if ($Category) { $a += @("--category", $Category) }
        if ($Num) { $a += @("--num", $Num) }
        if ($Preview) { $a += @("--preview", "1,18,40,52,62,72,90,110") }
        if ($SaveBlend) { $a += "--save-blend" }
        if ($Mov) { $a += "--mov" }
        if ($Rest) { $a += $Rest }
        & $Blender -b --factory-startup -P (Join-Path $Root "templates\guess-less\render_guessless.py") -- @a 2>&1 |
            Where-Object { $_ -match "^\[gl\]|Error|Traceback|failed" }
    }
    "build-template" {
        & $Blender -b --factory-startup -P (Join-Path $Tpl "build_template.py") 2>&1 |
            Where-Object { $_ -match "^\[book\]|Error|Traceback|line \d+" }
    }
    "run" {
        & $Blender -b --factory-startup -P $Target -- @Rest
    }
    default { throw "Unknown command: $Command (render-book | render-arc | render-flap | render-hottake | render-guessless | build-template | run)" }
}
