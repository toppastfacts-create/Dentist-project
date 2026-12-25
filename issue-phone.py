import hashlib, secrets, shutil, subprocess, sys
from pathlib import Path
from urllib.parse import urlsplit
import qrcode

# Run in the project folder, with Wrangler installed and authorized.
origin, database, output = sys.argv[1:]
url = urlsplit(origin)
if url.scheme != 'https' or not url.hostname or url.path not in ('', '/') or url.query or url.fragment:
    raise SystemExit('Supply the HTTPS origin of your own Worker.')
if Path(output).exists():
    raise SystemExit('Choose a new private PNG path.')
token = secrets.token_hex(32)
digest = hashlib.sha256(token.encode()).hexdigest()
sql = f"INSERT INTO staff_devices VALUES('{digest}','owner','ticket',unixepoch()+1800)"
subprocess.run([shutil.which('wrangler') or 'wrangler', 'd1','execute',database,'--remote','--command',sql],check=True)
qrcode.make(origin.rstrip('/')+'/admin#'+token).save(output)
