"""One-time: enable the official MCP add-on, allow online access, auto-start its server, save prefs.

Run: Z:\\BLENDER\\blender.exe -b --python scripts/setup_mcp_prefs.py
"""
import addon_utils
import bpy

prefs = bpy.context.preferences
prefs.system.use_online_access = True

mod = next((m.__name__ for m in addon_utils.modules() if m.__name__.endswith(".mcp")), None)
print("MCP module:", mod)
if mod:
    addon_utils.enable(mod, default_set=True, persistent=True)
    ap = prefs.addons[mod].preferences
    ap.use_autostart = True
    print("host/port:", ap.host, ap.port, "autostart:", ap.use_autostart)

prefs.use_preferences_save = True
bpy.ops.wm.save_userpref()
print("online access:", prefs.system.use_online_access, "- prefs saved")
