"""Photographs the screen through the desktop's screenshot portal and keeps only the maximised terminal window.

python3 scripts/screen-shot.py <out.jpg>   (GNOME on Wayland; no prompt is shown for a non-interactive shot)
"""
import os, shutil, sys, urllib.parse
import gi
gi.require_version('Gio', '2.0')
from gi.repository import Gio, GLib
from PIL import Image

out = sys.argv[1]
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
loop = GLib.MainLoop()
result = {}
token = 'readmeshot'
sender = bus.get_unique_name()[1:].replace('.', '_')
handle = f'/org/freedesktop/portal/desktop/request/{sender}/{token}'

def on_response(conn, sender_name, path, iface, signal, params):
    code, res = params.unpack()
    result['code'], result['uri'] = code, res.get('uri')
    loop.quit()

bus.signal_subscribe('org.freedesktop.portal.Desktop', 'org.freedesktop.portal.Request', 'Response',
                     handle, None, Gio.DBusSignalFlags.NO_MATCH_RULE, on_response)
bus.call_sync('org.freedesktop.portal.Desktop', '/org/freedesktop/portal/desktop',
              'org.freedesktop.portal.Screenshot', 'Screenshot',
              GLib.Variant('(sa{sv})', ('', {'handle_token': GLib.Variant('s', token),
                                              'interactive': GLib.Variant('b', False)})),
              None, Gio.DBusCallFlags.NONE, -1, None)
GLib.timeout_add_seconds(90, loop.quit)
loop.run()
if result.get('code') != 0 or not result.get('uri'):
    sys.exit(f"no screenshot: response {result.get('code')}")
src = urllib.parse.unquote(urllib.parse.urlparse(result['uri']).path)
raw = out + '.png'
shutil.move(src, raw)  # move, so the portal's copy does not pile up in ~/Pictures

im = Image.open(raw).convert('RGB')
w, h = im.size
bg = im.getpixel((w - 60, h - 20))  # the terminal's own background, bottom right of the window
near = lambda p, q, d=40: sum(abs(a - b) for a, b in zip(p, q)) <= d
shell = im.getpixel((w - 200, 0))  # GNOME's top bar
top = next(y for y in range(h) if not near(im.getpixel((w - 200, y)), shell, 12))
left = next(x for x in range(w) if not near(im.getpixel((x, top + 5)), shell, 12))  # the window's title bar
last = max(y for y in range(top + 60, h)
           if any(not near(im.getpixel((x, y)), bg, 60) for x in range(left + 4, w - 10, 3)))
im.crop((left, top, w, min(h, last + 24))).save(out, quality=92)
Image.open(out).verify()
os.remove(raw)
print(out)
