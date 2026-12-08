import struct,sys,math,json
D=b''
def load(data):
 global D
 D=data
u8=lambda o:D[o]
u16=lambda o:struct.unpack_from('>H',D,o)[0]
i16=lambda o:struct.unpack_from('>h',D,o)[0]
u32=lambda o:struct.unpack_from('>I',D,o)[0]
i32=lambda o:struct.unpack_from('>i',D,o)[0]
f32=lambda o:struct.unpack_from('>f',D,o)[0]
def pooled(field,base):
 rel=i32(field)
 if rel==0:return None
 p=base+rel
 if p<4 or p>len(D):return None
 n=u32(p-4)
 if n==0 or n>255 or p+n>len(D):return None
 try:return D[p:p+n].decode('ascii')
 except:return None
def count(g):return 0 if g<0 else u32(g+4)
def entry(g,i):return g+8+(i+1)*16
def res(g,i):
 if g<0 or i<0 or i>=count(g):return -1
 e=entry(g,i);rel=i32(e+12);p=g+rel
 return p if rel>=0 and p+4<=len(D) else -1
def ename(g,i):return pooled(entry(g,i)+8,g)
def group(m,v,idx):
 if idx==6:idx=8 if v>=10 else 6
 elif idx==7:idx=10 if v>=10 else 8
 elif idx==8:idx=11 if v>=10 else 9
 rel=i32(m+0x10+idx*4);p=m+rel
 return p if rel>0 and p+8<=len(D) and u32(p)>=8 and u32(p+4)<8192 and p+8+16*(u32(p+4)+1)<=len(D) else -1

def comp(o,fmt,div):
 fac=1/(1<<max(0,min(30,div)))
 if fmt==0:return u8(o)*fac
 if fmt==1:
  x=u8(o);return (x-256 if x>=128 else x)*fac
 if fmt==2:return u16(o)*fac
 if fmt==3:return i16(o)*fac
 if fmt==4:return f32(o)
 raise ValueError(fmt)
def csize(fmt):return 1 if fmt<2 else 2 if fmt<4 else 4 if fmt==4 else 0
def vec3(at,normal=False):
 if at<0:return []
 rel=i32(at+8);dim=i32(at+20);fmt=i32(at+24);div=u8(at+28);stride=u8(at+29);n=u16(at+30)
 nc=3 if normal or dim!=0 else 2;sz=csize(fmt)
 if rel<=0 or n==0 or sz==0 or stride<nc*sz:return []
 return [tuple(comp(at+rel+i*stride+k*sz,fmt,div) for k in range(nc)) for i in range(n)]
def vec2(at):
 if at<0:return []
 rel=i32(at+8);dim=i32(at+20);fmt=i32(at+24);div=u8(at+28);stride=u8(at+29);n=u16(at+30)
 nc=2 if dim!=0 else 1;sz=csize(fmt)
 if rel<=0 or n==0 or sz==0 or stride<nc*sz:return []
 return [tuple(comp(at+rel+i*stride+k*sz,fmt,div) for k in range(nc)) for i in range(n)]
def colors(at):
 if at<0:return []
 rel=i32(at+8);fmt=i32(at+24);n=u16(at+30);base=at+rel
 if rel<=0 or n==0:return []
 out=[]
 for i in range(n):
  p=base+i*4
  if p+4>len(D):break
  if fmt==5: # GX_RGBA8
   rgba=tuple(u8(p+k) for k in range(4))
  elif fmt==4: # GX_RGBA6 packed in 24 bits
   value=u32(p);rgba=tuple(round(((value>>shift)&63)*255/63) for shift in (18,12,6))+(round((value&63)*255/63),)
  elif fmt==0: # GX_RGB565
   value=u32(p)&0xffff;x=((value>>11)&31)*255//31;y=((value>>5)&63)*255//63;z=(value&31)*255//31;rgba=(x,y,z,255)
  elif fmt==1 or fmt==2: # GX_RGB8 / GX_RGBX8
   rgba=tuple(u8(p+k) for k in range(3))+(255,)
  elif fmt==3: # GX_RGBA4
   value=u32(p)&0xffff;rgba=tuple(((value>>shift)&15)*17 for shift in (12,8,4,0))
  else:
   rgba=(255,255,255,255)
  out.append(rgba)
 return out
def asize(fmt):return 1 if fmt==2 else 2 if fmt==3 else 0
class VR:
 __slots__=('p','n','uv','m','c0','c1')
 def __init__(self):self.p=-1;self.n=-1;self.uv=-1;self.m=-1;self.c0=-1;self.c1=-1
def primitives(start,size,lo,hi):
 pf=(lo>>9)&3;nf=(lo>>11)&3;uf=hi&3
 stride=(lo&1)+sum((lo>>(i+1))&1 for i in range(8))+asize(pf)+asize(nf)+asize((lo>>13)&3)+asize((lo>>15)&3)+sum(asize((hi>>(i*2))&3) for i in range(8))
 off=start;end=start+size;slots=[-1]*16;tris=[]
 while off<end:
  op=u8(off);off+=1
  if op==0:break
  if 0x20<=op<=0x38 and op&7==0:
   if op==0x20:
    slot=(u16(off+2)&0xfff)//12
    if slot<16:slots[slot]=u16(off)
   off+=4;continue
  mode=op&0xf8
  if mode not in (0x80,0x90,0x98,0xa0):raise ValueError(hex(mode))
  cnt=u16(off);off+=2;vs=[]
  for k in range(cnt):
   ptr=off+k*stride;v=VR()
   if lo&1:
    slot=u8(ptr)//3;v.m=slots[slot] if slot<16 else -1;ptr+=1
   ptr+=sum((lo>>(i+1))&1 for i in range(8))
   sz=asize(pf);v.p=u8(ptr) if sz==1 else u16(ptr) if sz==2 else -1;ptr+=sz
   sz=asize(nf);v.n=u8(ptr) if sz==1 else u16(ptr) if sz==2 else -1;ptr+=sz
   for attr,shift in (("c0",13),("c1",15)):
    sz=asize((lo>>shift)&3)
    if sz:
     setattr(v,attr,u8(ptr) if sz==1 else u16(ptr))
     ptr+=sz
   for uv in range(8):
    sz=asize((hi>>(uv*2))&3)
    if uv==0 and sz:v.uv=u8(ptr) if sz==1 else u16(ptr)
    ptr+=sz
   vs.append(v)
  off+=cnt*stride
  def face(a,b,c):tris.extend((a,b,c))
  if mode==0x90:
   for k in range(0,cnt-2,3):face(vs[k+2],vs[k+1],vs[k])
  elif mode==0x80:
   for k in range(0,cnt-3,4):face(vs[k],vs[k+2],vs[k+1]);face(vs[k],vs[k+3],vs[k+2])
  elif mode==0x98:
   for k in range(2,cnt):
    if k&1:face(vs[k],vs[k-2],vs[k-1])
    else:face(vs[k],vs[k-1],vs[k-2])
  else:
   for k in range(2,cnt):face(vs[0],vs[k],vs[k-1])
 return tris

def parse(m):
 v=i32(m+8);bonesg=group(m,v,1);joints=[]
 for i in range(count(bonesg)):
  b=res(bonesg,i);joints.append(dict(name=ename(bonesg,i),node=i32(b+0x10),scale=[f32(b+0x20),f32(b+0x24),f32(b+0x28)],rot=[f32(b+0x2c),f32(b+0x30),f32(b+0x34)],trans=[f32(b+0x38),f32(b+0x3c),f32(b+0x40)],world=[[f32(b+0x70+(r*4+c)*4) for c in range(4)] for r in range(3)],rec=b))
 byrec={j['rec']:i for i,j in enumerate(joints)}
 for i,j in enumerate(joints):
  rel=i32(j['rec']+0x5c);j['parent']=byrec.get(j['rec']+rel,-1) if rel else -1
 # materials
 mats=[];mg=group(m,v,6)
 for i in range(count(mg)):
  mat=res(mg,i);tex=None
  if mat>=0:
   n=i32(mat+0x2c);rel=i32(mat+0x30)
   if n>0 and rel>0:tex=pooled(mat+rel,mat+rel)
  mats.append(dict(name=ename(mg,i),tex=tex))
 # map polygon material from draw commands
 objg=group(m,v,7);meshmat=[-1]*count(objg);defs=group(m,v,0)
 for i in range(count(defs)):
  p=res(defs,i)
  if p<0 or u8(p)!=4:continue
  c=0
  while p+8<=len(D) and u8(p)==4 and c<count(objg)*4+4:
   material=u16(p+1);which=u16(p+3)
   if which<len(meshmat) and material<len(mats) and meshmat[which]<0:meshmat[which]=material
   p+=8;c+=1
 # node mix
 nodeweights={};nodemix=res(defs,1) if count(defs)>1 and ename(defs,1)=='NodeMix' else -1
 p=nodemix;consumed=0
 while p>=0 and p+5<=len(D) and consumed<32768:
  flag=u8(p)
  if flag==5:p+=5;consumed+=5;continue
  if flag!=3:break
  node=u16(p+1);n=u8(p+3)
  if n<=0 or n>32 or p+4+n*6>len(D):break
  ws=[]
  for k in range(n):
   id=u16(p+4+k*6);w=f32(p+4+k*6+2)
   if w>0:ws.append((id,w))
  if ws:nodeweights[node]=ws
  skip=4+n*6;p+=skip;consumed+=skip
 posg=group(m,v,2);nrmg=group(m,v,3);colorg=group(m,v,4);uvg=group(m,v,5);meshes=[]
 for i in range(count(objg)):
  obj=res(objg,i);vid=i16(obj+0x48);nid=i16(obj+0x4a);c0id=i16(obj+0x4c);c1id=i16(obj+0x4e);uid=i16(obj+0x50)
  ps=vec3(res(posg,vid));ns=vec3(res(nrmg,nid),True);cs0=colors(res(colorg,c0id));cs1=colors(res(colorg,c1id));uvs=vec2(res(uvg,uid))
  node=i32(obj+8);lo=u32(obj+0x0c);hi=u32(obj+0x10);start=obj+0x24+i32(obj+0x2c);size=i32(obj+0x28)
  vs=primitives(start,size,lo,hi)
  meshes.append(dict(name=ename(objg,i),material=meshmat[i],node=node,nv=len(ps),nt=len(vs)//3,vs=vs,ps=ps,ns=ns,cs0=cs0,cs1=cs1,uvs=uvs,nodeweights=nodeweights.get(node,[])))
 return dict(version=v,joints=joints,materials=mats,meshes=meshes)

def find_models():
 root=u16(0xc);out=[]
 def walk(g):
  for i in range(count(g)):
   p=res(g,i)
   if p<0:continue
   sig=D[p:p+4]
   if sig==b'MDL0':out.append((ename(g,i),p))
   elif sig not in (b'TEX0',b'CHR0',b'SHP0',b'PLT0') and p+8<=len(D) and u32(p)>=8 and u32(p+4)<1000:walk(p)
 walk(root+8);return out
if __name__=='__main__':
 load(open(sys.argv[1],'rb').read())
 for nm,m in find_models():
  x=parse(m);print(nm,hex(m),'joints',len(x['joints']),'mats',[(a['name'],a['tex']) for a in x['materials']])
  for me in x['meshes']:print(' ',me['name'],'mat',me['material'],x['materials'][me['material']]['name'] if me['material']>=0 else None,'node',me['node'],'nv',me['nv'],'nt',me['nt'],'weights',me['nodeweights'][:5])
