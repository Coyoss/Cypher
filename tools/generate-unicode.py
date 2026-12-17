"""Generate local skeleton mappings from installed ICU 76 (Unicode 16).
No network. Run from project root on Linux with libicui18n.so.76.
"""
import ctypes as c, json, pathlib, unicodedata as ud
lib=c.CDLL('libicui18n.so.76')
open_=lib.uspoof_open_76; open_.argtypes=[c.POINTER(c.c_int)]; open_.restype=c.c_void_p
skeleton=lib.uspoof_getSkeletonUTF8_76
skeleton.argtypes=[c.c_void_p,c.c_uint32,c.c_char_p,c.c_int32,c.c_char_p,c.c_int32,c.POINTER(c.c_int)]; skeleton.restype=c.c_int32
close=lib.uspoof_close_76; close.argtypes=[c.c_void_p]
e=c.c_int(0); checker=open_(c.byref(e)); assert checker and e.value<=0
mapping={}; buf=c.create_string_buffer(256)
for cp in range(0x110000):
    char=chr(cp)
    if ud.category(char) in ('Cs','Co') or ud.normalize('NFD',char)!=char: continue
    src=char.encode(); e.value=0
    n=skeleton(checker,0,src,len(src),buf,len(buf),c.byref(e))
    if e.value>0: raise RuntimeError((cp,e.value))
    out=buf.raw[:n].decode()
    if out!=ud.normalize('NFD',char): mapping[char]=out
close(checker)
pathlib.Path('lib/unicode-confusables.js').write_text('/* Generated from ICU 76 / Unicode 16 skeleton data. See docs/UNICODE-LICENSE.txt. */\n(function(g){"use strict";const PG=g.Cypher=g.Cypher||{}; PG.CONFUSABLES=Object.freeze('+json.dumps(mapping,ensure_ascii=True,separators=(',',':'))+');})(typeof self!=="undefined"?self:this);\n',encoding='utf-8')
print(len(mapping),ud.unidata_version)
