import struct,json,os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
path='UDVAB-Arms.glb'
with open(path,'rb') as f:
 f.seek(12);j=json.loads(f.read(struct.unpack('<I',f.read(4))[0]+4)[4:]);blob=f.read()
a=dict(name='ClearDoorway',channels=[],samplers=[])
for part in j['animations']:
 for c in part['channels']:
  c['sampler']+=len(a['samplers']);a['channels'].append(c)
 a['samplers']+=part['samplers']
assert len(a['channels'])==12
j['animations']=[a]
data=json.dumps(j,separators=(',',':')).encode()
data+=b' '*(-len(data)%4)
open(path,'wb').write(struct.pack('<4sIII4s',b'glTF',2,len(data)+20+len(blob),len(data),b'JSON')+data+blob)
