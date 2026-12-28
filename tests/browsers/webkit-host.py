# A window with WebKitGTK (the engine behind Safari) that serves the game from disk through a URL scheme of its own: no web server.
# Talks in lines of JSON on stdin and stdout; started by webkit.mjs. argv: root, url, width, height, folder for its data, folder for downloads (may be empty).
import sys, json, os, threading
import gi
gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')
from gi.repository import Gtk, WebKit2, GLib, Gio, Gdk
root, url, width, height, data = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
downloads = sys.argv[6] if len(sys.argv) > 6 else ''
TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css'}
def out(o): sys.stdout.write(json.dumps(o) + '\n'); sys.stdout.flush()
dm = WebKit2.WebsiteDataManager(base_data_directory=data, base_cache_directory=data + '/cache')
ctx = WebKit2.WebContext.new_with_website_data_manager(dm)
sec = ctx.get_security_manager(); sec.register_uri_scheme_as_secure('tw'); sec.register_uri_scheme_as_cors_enabled('tw')
def serve(req):
    p = os.path.normpath(root + '/' + GLib.uri_unescape_string(req.get_path() or '', None))
    if not p.startswith(root.rstrip('/')) or not os.path.isfile(p):
        req.finish_error(GLib.Error.new_literal(Gio.io_error_quark(), 'not found', Gio.IOErrorEnum.NOT_FOUND)); return
    b = open(p, 'rb').read()
    r = WebKit2.URISchemeResponse.new(Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(b)), len(b))
    r.set_content_type(TYPES.get(os.path.splitext(p)[1], 'application/octet-stream')); r.set_status(200, 'OK'); req.finish_with_response(r)
ctx.register_uri_scheme('tw', serve)
def decide(d, name): d.set_destination(GLib.filename_to_uri(os.path.join(downloads, os.path.basename(name)), None)); return True
if downloads: ctx.connect('download-started', lambda c, d: d.connect('decide-destination', decide))
ucm = WebKit2.UserContentManager()
ucm.register_script_message_handler('tw'); ucm.connect('script-message-received::tw', lambda m, r: out({'log': r.get_js_value().to_string()}))
HOOK = '''(() => { const say = (l, t) => { try { window.webkit.messageHandlers.tw.postMessage(l + ': ' + t); } catch (e) {} };
for (const l of ['error', 'warn']) { const f = console[l].bind(console); console[l] = (...a) => { f(...a); say(l, a.map((x) => (x && x.stack) ? x.message + ' ' + x.stack.split('\\n').slice(0, 3).join(' < ') : String(x)).join(' ').slice(0, 3000)); }; }
addEventListener('error', (e) => say('error', 'uncaught: ' + (e.message || 'a file did not load: ' + (e.target && (e.target.src || e.target.href))) + ' ' + (e.filename || '') + ':' + (e.lineno || '')), true); addEventListener('unhandledrejection', (e) => say('error', 'rejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason))); })()'''
ucm.add_script(WebKit2.UserScript(HOOK, WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserScriptInjectionTime.START, None, None))
st = WebKit2.Settings(); st.set_enable_webgl(True); st.set_enable_webaudio(True); st.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS); st.set_enable_write_console_messages_to_stdout(False)
view = WebKit2.WebView(web_context=ctx, user_content_manager=ucm, settings=st)
win = Gtk.Window(); win.set_default_size(width, height); win.add(view); win.show_all(); view.grab_focus()
view.connect('web-process-terminated', lambda v, r: out({'log': 'error: the page process ended: ' + r.value_nick}))
chosen = ['']
def chooser(v, req):
    if not chosen[0]: return False
    req.select_files([chosen[0]]); chosen[0] = ''; return True
view.connect('run-file-chooser', chooser)
view.load_uri(url)
def ran(v, res, n):
    try: r = v.call_async_javascript_function_finish(res); out({'id': n, 'value': r.to_string()})
    except GLib.Error as e: out({'id': n, 'error': e.message})
def do(line):
    a = json.loads(line)
    if a['do'] == 'js': view.call_async_javascript_function(a['body'], -1, None, None, None, None, ran, a['id'])
    elif a['do'] == 'go': view.load_uri(a['url']); out({'id': a['id'], 'value': 'null'})
    elif a['do'] == 'pick': chosen[0] = a['path']; out({'id': a['id'], 'value': 'null'})
    elif a['do'] == 'quit': Gtk.main_quit()
    return False
def read():
    for line in sys.stdin: GLib.idle_add(do, line)
    GLib.idle_add(Gtk.main_quit)
threading.Thread(target=read, daemon=True).start()
out({'version': '%d.%d.%d' % (WebKit2.get_major_version(), WebKit2.get_minor_version(), WebKit2.get_micro_version())})
Gtk.main()
