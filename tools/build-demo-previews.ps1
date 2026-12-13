# Rebuilds the Effects-page previews over the demo clip (the headset presenter), not your own footage.
# 1. demo job:  node tools\make-demo-job.mjs "<path to 0_Man_Headset_1280x720.mp4>"   -> Benefic\projects\_demo-headset
# 2. previews:  this script -> Benefic\.cache\demo-library  (sync-repo.ps1 copies it to editor\assets\library)
$b = 'Z:\Remora Associates\CLAUDE CODE\OS SYSTEM\EDITOR\Benefic'
$env:TEMP = "$b\.cache\tmp"; $env:TMP = $env:TEMP
$env:BENEFIC_LIBRARY_JOB = '_demo-headset'; $env:BENEFIC_LIBRARY_T = '0.5'; $env:BENEFIC_LIBRARY_DIR = "$b\.cache\demo-library"
& "$b\benefic.cmd" library @args
