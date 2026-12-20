#!/usr/bin/env python3
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import os,subprocess,shutil,webbrowser
here=Path(__file__).resolve().parent
lib=here/'Library'
lib.mkdir(exist_ok=True)
os.chdir(here/'web')
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
url='http://127.0.0.1:'+str(server.server_port[1])+'/'
print('mindbase ·',url,'\nВыберите папку',lib,'\nДля выхода нажмите Ctrl+C.')
browser=next((shutil.which(n) for n in ['google-chrome','chromium','msedge','chrome'] if shutil.which(n)),None)
if browser:subprocess.Popen([browser,'--app='+url])
else:webbrowser.open(url)
server.serve_forever()
