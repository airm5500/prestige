"""Variables d'environnement choisies du processus qui ecoute sur un port local (Windows 64 bits, sans dependance).
Usage : python environnement_processus.py <port> <VARIABLE>...   -> {"pid": n, "VARIABLE": valeur ou null}
Lecture seule ; n'affiche que les variables demandees. Sert a prouver qu'un Payara d'essai tourne sur un profil fictif."""
import ctypes as C
import json
import re
import subprocess
import sys
from ctypes import wintypes as W

port, noms = sys.argv[1], [n.upper() for n in sys.argv[2:]]
sortie = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, errors="replace").stdout
pids = {int(m.group(1)) for m in re.finditer(r"TCP\s+\S+:%s\s+\S+:0\s+\S+\s+(\d+)" % re.escape(port), sortie)}
if len(pids) != 1:
    sys.exit("aucun processus unique sur le port " + port)
pid = pids.pop()
k, n = C.WinDLL("kernel32", use_last_error=True), C.WinDLL("ntdll")
k.OpenProcess.restype = W.HANDLE
k.ReadProcessMemory.argtypes = [W.HANDLE, C.c_void_p, C.c_void_p, C.c_size_t, C.POINTER(C.c_size_t)]
h = k.OpenProcess(0x0410, False, pid)
if not h:
    sys.exit("processus illisible")


def lire(adresse, taille):
    t, lu = C.create_string_buffer(taille), C.c_size_t()
    if not k.ReadProcessMemory(h, adresse, t, taille, C.byref(lu)):
        sys.exit("memoire illisible")
    return t.raw


def pointeur(adresse):
    return int.from_bytes(lire(adresse, 8), "little")


base = (C.c_uint64 * 6)()
n.NtQueryInformationProcess(W.HANDLE(h), 0, C.byref(base), 48, None)
parametres = pointeur(base[1] + 0x20)
env = lire(pointeur(parametres + 0x80), pointeur(parametres + 0x3F0)).decode("utf-16-le", "replace")
valeurs = {x.split("=", 1)[0].upper(): x.split("=", 1)[1] for x in env.split("\0") if "=" in x[1:] and x[0] != "="}
print(json.dumps(dict([("pid", pid)] + [(v, valeurs.get(v)) for v in noms])))
