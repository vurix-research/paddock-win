#!/usr/bin/env python3
"""Prueba de paddock-run: lo corre dentro de una pty (como una terminal real), le inyecta ordenes por el socket y verifica.
Imprime una linea JSON con el resultado."""
import json, os, pty, select, socket, struct, fcntl, termios, sys, time, tempfile, stat

AQUI = os.path.dirname(os.path.abspath(__file__))
PADDOCKRUN = os.path.join(AQUI, '..', '..', 'bin', 'paddock-run')
EKO = "import sys,os\nsys.stdout.write('READY size=%s\\n' % (os.get_terminal_size(),)); sys.stdout.flush()\nfor l in sys.stdin:\n    l = l.replace('\\x1b[200~', '').replace('\\x1b[201~', '')\n    sys.stdout.write('GOT[' + l.rstrip('\\r\\n') + ']\\n'); sys.stdout.flush()\n    if l.strip() == 'bye': sys.exit(7)\n"

run = tempfile.mkdtemp(prefix='paddockrun-t-')
os.chmod(run, 0o700)
env = dict(os.environ, XDG_RUNTIME_DIR=run)
pid, fd = pty.fork()
if pid == 0:
    os.environ.update(env)
    os.execv(sys.executable, [sys.executable, PADDOCKRUN, sys.executable, '-c', EKO])
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 31, 97, 0, 0))
salida = b''
def leer(t):
    global salida
    fin = time.time() + t
    while time.time() < fin:
        r, _, _ = select.select([fd], [], [], 0.05)
        if r:
            try:
                d = os.read(fd, 65536)
            except OSError:
                return False
            if not d: return False
            salida += d
    return True
def esperar(txt, t=6):
    fin = time.time() + t
    while time.time() < fin:
        if txt.encode() in salida: return True
        if not leer(0.1): break
    return txt.encode() in salida

res = {}
res['listo'] = esperar('READY')
carpeta = os.path.join(run, 'paddock-run')
res['carpeta_modo'] = oct(stat.S_IMODE(os.stat(carpeta).st_mode))
socks = [n for n in os.listdir(carpeta) if n.endswith('.sock')]
res['sockets'] = len(socks)
ruta = os.path.join(carpeta, socks[0])
res['socket_modo'] = oct(stat.S_IMODE(os.stat(ruta).st_mode))
res['nombre_es_pid'] = socks[0][:-5].isdigit()
res['tamano'] = 'size=os.terminal_size(columns=97, lines=31)' in salida.decode(errors='replace')
# cambio de tamano
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 20, 70, 0, 0))
os.kill(pid, 28)  # SIGWINCH al paddock-run
time.sleep(0.2)
# inyectar texto
s = socket.socket(socket.AF_UNIX); s.connect(ruta)
t0 = time.time()
s.sendall(b'{"type":"text","text":"hola mundo"}\n')
res['ack'] = s.recv(100).decode().strip()
res['texto'] = esperar('GOT[hola mundo]')
res['demora_enviar'] = time.time() - t0 >= 0.1
# varias lineas + caracteres de control: sin controles, pegado entre corchetes, la ultima linea se envia con \r
s.sendall(json.dumps({'type': 'text', 'text': 'xx\x01\x07yy\nzz'}).encode() + b'\n'); s.recv(100)
res['multilinea'] = esperar('GOT[xxyy]') and esperar('GOT[zz]') and b'\x01' not in salida.split(b'GOT[xxyy]')[0][-12:]
# teclas crudas (sin enter) + enter manual
s.sendall(b'{"type":"keys","data":"abc"}\n'); s.recv(100)
leer(0.3)
res['keys_sin_enter'] = b'GOT[abc]' not in salida
s.sendall(b'{"type":"keys","data":"\\r"}\n'); s.recv(100)
res['keys_enter'] = esperar('GOT[abc]')
# JSON malo
s.sendall(b'esto no es json\n')
res['malo'] = '"ok": false' in s.recv(200).decode()
# teclado de la persona pasa tal cual
os.write(fd, b'tecleado\r')
res['teclado'] = esperar('GOT[tecleado]')
s.close()
# salida con codigo
s2 = socket.socket(socket.AF_UNIX); s2.connect(ruta)
s2.sendall(b'{"type":"text","text":"bye"}\n'); s2.recv(100)
leer(1.5)
_, st = os.waitpid(pid, 0)
res['codigo'] = os.WEXITSTATUS(st) if os.WIFEXITED(st) else -1
time.sleep(0.1)
res['socket_borrado'] = not os.path.exists(ruta)
print(json.dumps(res))
