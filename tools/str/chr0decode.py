import struct,math,sys
D=b''
u16=lambda o:struct.unpack_from('>H',D,o)[0]
s16=lambda o:struct.unpack_from('>h',D,o)[0]
u32=lambda o:struct.unpack_from('>I',D,o)[0]
f32=lambda o:struct.unpack_from('>f',D,o)[0]
def name(group,rel):
 if rel==0:return ''
 o=group+rel;n=u32(o-4);return D[o:o+n].decode('latin1')
def entries(base):
 for i in range(u32(base+4)+1):
  o=base+8+i*16;yield struct.unpack_from('>HHHHII',D,o),o
def hermite(values,src,loop):
 count=len(values);wrap=(count-1,src[0][1],src[0][2]);has=loop and wrap[0]>src[-1][0];k=0
 for f in range(count):
  if f<=src[0][0]:values[f]=src[0][1];continue
  if not has and f>=src[-1][0]:values[f]=src[-1][1];continue
  if has and f>=wrap[0]:values[f]=wrap[1];continue
  while k+1<len(src) and src[k+1][0]<=f:k+=1
  a=src[k];end=src[k+1] if k+1<len(src) else wrap
  span=end[0]-a[0];off=f-a[0]
  if off<=0 or span<=0:values[f]=a[1];continue
  t=off/span;inv=t-1
  values[f]=a[1]+off*inv*(inv*a[2]+t*end[2])+t*t*(3-2*t)*(end[1]-a[1])
def axis(pos,fmt,frames,loop):
 vals=[0.0]*frames
 if fmt==5:
  return [f32(pos+4*i) for i in range(frames)]
 if fmt in (3,4):
  step=f32(pos);basis=f32(pos+4);w=1 if fmt==3 else 2
  return [basis+(D[pos+8+i] if w==1 else u16(pos+8+i*2))*step for i in range(frames)]
 if fmt in (0,1,2):
  keys=u16(pos);header=8 if fmt==2 else 16;width={0:4,1:6,2:12}[fmt]
  step=0 if fmt==2 else f32(pos+8);basis=0 if fmt==2 else f32(pos+12);src=[]
  for i in range(keys):
   p=pos+header+i*width
   if fmt==0:
    packed=u32(p);tan=packed&0xfff
    if tan>=2048:tan-=4096
    src.append(((packed>>24)&255,basis+((packed>>12)&0xfff)*step,tan/32))
   elif fmt==1:src.append((u16(p)>>5,basis+u16(p+2)*step,s16(p+4)/256))
   else:src.append((int(f32(p)),f32(p+4),f32(p+8)))
  hermite(vals,src,loop);return vals
 raise ValueError(fmt)
def read_axis(rec,cursor,constant,fmt,frames,loop):
 if constant:
  v=f32(cursor);return [v]*frames,cursor+4
 rel=u32(cursor);return axis(rec+rel,fmt,frames,loop),cursor+4
def decode(base, data=None):
 global D
 if data is not None: D=data
 frames=u16(base+0x20);loop=u32(base+0x24)!=0;n=frames+(1 if loop else 0);group=base+u32(base+0x10);out=[]
 for v,o in entries(group):
  if v[0]==0xffff:continue
  rec=group+v[5];nm=name(group,v[4]);code=u32(rec+4);cursor=rec+8;ch=[]
  for gid in range(3):
   if not ((code>>(22+gid))&1):ch.append(None);continue
   iso=(code>>(4+gid))&1;raw=(code>>(25 if gid==0 else 27 if gid==1 else 30))&(3 if gid!=1 else 7);fmt=(-1 if gid==1 else 2) if raw==0 else raw-1;bi=gid*3;axes=[]
   if iso:
    fixed=(code>>(13+bi+2))&1;a,cursor=read_axis(rec,cursor,fixed,fmt,n,loop);axes=[a,a,a]
   else:
    for a in range(3):
     fixed=(code>>(13+bi+a))&1;x,cursor=read_axis(rec,cursor,fixed,fmt,n,loop);axes.append(x)
   ch.append(axes)
  out.append((nm,code,ch))
 return frames,loop,out
if __name__=='__main__':
 # args: file base hex
 D=open(sys.argv[1],'rb').read()
 base=int(sys.argv[2],16);frames,loop,tracks=decode(base)
 print('frames',frames,'loop',loop,'tracks',len(tracks))
 for nm,code,ch in tracks:
  print('\n',nm,hex(code))
  for gid,g in enumerate(['scale','rot','trans']):
   if ch[gid] is None:continue
   for a,arr in enumerate(ch[gid]):
    print(gid,a,'n',len(arr),'first',arr[:3],'mid',arr[len(arr)//2:len(arr)//2+3],'last',arr[-3:])
