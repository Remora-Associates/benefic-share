-- Benefic: import the latest exported timeline into DaVinci Resolve, list what landed on every track, render it, and write a report
-- that `benefic resolve-check <job>` compares with the finished MP4. Run it from Workspace > Scripts > Benefic Check Import.
-- It reads the job to check from <Benefic>\.cache\resolve-check.json (written by `benefic export <job> --resolve-check`).
-- It creates its own project ("Benefic check <job> <time>"); your projects are not touched.

local CONFIG = [[__CONFIG__]]

local function readAll(p) local f = io.open(p, "rb"); if not f then return nil end; local s = f:read("*a"); f:close(); return s end
local function jstr(s) return '"' .. tostring(s):gsub('\\', '\\\\'):gsub('"', '\\"'):gsub('\n', '\\n') .. '"' end
local function field(json, k) return json:match('"' .. k .. '"%s*:%s*"([^"]*)"') end

local cfg = readAll(CONFIG)
if not cfg then print("Benefic: no " .. CONFIG .. " (run: benefic export <job> --resolve-check)"); return end
local fcpxml = field(cfg, "fcpxml"):gsub('\\\\', '\\')
local outDir = field(cfg, "out"):gsub('\\\\', '\\')
local job = field(cfg, "job")
local report = outDir .. "\\resolve-report.json"
local log = {}
local function say(s) print("Benefic: " .. s); log[#log + 1] = s end

local resolve = Resolve()
local pm = resolve:GetProjectManager()
local name = "Benefic check " .. job .. " " .. os.date("%H%M%S")
local proj = pm:CreateProject(name)
if not proj then say("could not create project " .. name); return end
local mp = proj:GetMediaPool()
say("importing " .. fcpxml)
local tl = mp:ImportTimelineFromFile(fcpxml, { timelineName = job, importSourceClips = true })
if not tl then
  local f = io.open(report, "wb"); f:write('{"ok":false,"error":"ImportTimelineFromFile returned nothing","project":' .. jstr(name) .. '}'); f:close()
  say("import FAILED"); return
end
proj:SetCurrentTimeline(tl)
local parts = {}
parts[#parts + 1] = '"ok":true,"project":' .. jstr(name) .. ',"timeline":' .. jstr(tl:GetName()) .. ',"startFrame":' .. tl:GetStartFrame() .. ',"endFrame":' .. tl:GetEndFrame()
parts[#parts + 1] = '"fps":' .. jstr(tl:GetSetting("timelineFrameRate")) .. ',"width":' .. jstr(tl:GetSetting("timelineResolutionWidth")) .. ',"height":' .. jstr(tl:GetSetting("timelineResolutionHeight"))
local tracks = {}
for _, kind in ipairs({ "video", "audio", "subtitle" }) do
  local n = tl:GetTrackCount(kind) or 0
  for i = 1, n do
    local items = tl:GetItemListInTrack(kind, i) or {}
    local list = {}
    for _, it in ipairs(items) do
      local mpi = it:GetMediaPoolItem()
      local file = mpi and mpi:GetClipProperty("File Path") or ""
      list[#list + 1] = '{"name":' .. jstr(it:GetName()) .. ',"start":' .. it:GetStart() .. ',"end":' .. it:GetEnd() .. ',"left":' .. (it:GetLeftOffset() or 0) .. ',"file":' .. jstr(file) .. '}'
    end
    tracks[#tracks + 1] = '{"kind":"' .. kind .. '","index":' .. i .. ',"name":' .. jstr(tl:GetTrackName(kind, i) or "") .. ',"items":[' .. table.concat(list, ",") .. ']}'
    say(kind .. " " .. i .. ": " .. #items .. " clip(s)")
  end
end
parts[#parts + 1] = '"tracks":[' .. table.concat(tracks, ",") .. ']'
-- render the whole timeline (H.264 MP4) so the picture can be compared frame by frame
proj:SetCurrentRenderFormatAndCodec("mp4", "H264")
proj:SetRenderSettings({ SelectAllFrames = true, TargetDir = outDir, CustomName = "resolve-render", ExportVideo = true, ExportAudio = true })
local jid = proj:AddRenderJob()
local rendered = false
if jid then
  say("rendering…")
  proj:StartRendering(jid)
  while proj:IsRenderingInProgress() do bmd.wait(1) end
  local st = proj:GetRenderJobStatus(jid) or {}
  rendered = st.JobStatus == "Complete"
  say("render: " .. tostring(st.JobStatus))
end
parts[#parts + 1] = '"rendered":' .. tostring(rendered) .. ',"log":[' .. (function() local t = {} for _, l in ipairs(log) do t[#t + 1] = jstr(l) end return table.concat(t, ",") end)() .. ']'
local f = io.open(report, "wb"); f:write("{" .. table.concat(parts, ",") .. "}"); f:close()
say("report written: " .. report)
