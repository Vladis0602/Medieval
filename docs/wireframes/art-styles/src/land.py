import json,numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as N
R='/home/user/Medieval/map/europe_full/'
m=json.load(open(R+'map.json'));s=json.load(open(R+'scenario-1200.json'))
W,H=1800,1150;L0,L1,B0=11.8,29.2,39.35
K=W/(L1-L0);my=lambda la:np.degrees(np.log(np.tan(np.pi/4+np.radians(la)/2)))
def xy(lo,la):return ((lo-L0)*K,H-(my(la)-my(B0))*K)
SS=2
def mask(rings):
    im=Image.new('L',(W*SS,H*SS));d=ImageDraw.Draw(im)
    for r in rings:
        if len(r)>2:d.polygon([tuple(c*SS for c in xy(*p)) for p in r],fill=255)
    return np.asarray(im.resize((W,H),Image.BOX))/255
P=m['provinces'];near=[p for p in P if L0-6<p['lon']<L1+6 and B0-5<p['lat']<54]
A=np.array([mask(p['polygon']) for p in near]);off=np.zeros((H,W))
for v in m['background']['offMap'].values(): off=np.maximum(off,mask(v))
cov=A.sum(0);land=np.clip(cov+off,0,1);ls=land>.5
# close slits between neighbouring shapes
ls=N.binary_closing(np.pad(ls,4,mode='edge'),iterations=2)[4:-4,4:-4]|ls
pid=np.where(cov>.05,A.argmax(0),-1)
idx=N.distance_transform_edt(pid<0,return_distances=False,return_indices=True)
offm=(off>.5)&(cov<.3)
pid=np.where(offm,-2,pid[idx[0],idx[1]]);pid=np.where(ls,pid,-1)
own=[s['provinces'][p['id']]['owner'] for p in near];names=sorted(set(own));oi=np.array([names.index(o) for o in own])
realm=np.where(pid>=0,oi[np.clip(pid,0,None)],pid-10)
def edge(a):
    e=np.zeros(a.shape,bool);e[:,1:]|=a[:,1:]!=a[:,:-1];e[1:]|=a[1:]!=a[:-1];return e
def dist(e):return N.distance_transform_edt(~e)
col={r['id']:r['color'] for r in s['realms']}
rgb=lambda h:np.array([int(h[i:i+2],16) for i in(1,3,5)])/255
def colors(neutral):
    t=np.array([rgb(col.get(n,neutral)) for n in names]+[rgb(neutral)]);return t[np.where(realm>=0,realm,len(names))]
terr=np.array([p['terrain'] for p in near])
def tm(name,sig=9):
    f=np.isin(pid,np.where(terr==name)[0]).astype(float);return N.gaussian_filter(f,sig)
def fbm(seed,base=90,octs=6,ridge=False,gain=.5):
    g=np.random.default_rng(seed);o=np.zeros((H,W));a=1;t=0
    for k in range(octs):
        c=base/2**k;n=g.standard_normal((int(H/c)+4,int(W/c)+4));z=N.zoom(n,(H/(n.shape[0]-3),W/(n.shape[1]-3)),order=3)[:H,:W];z=z/2
        if ridge:z=1-2*np.abs(z).clip(0,1)
        o+=a*z;t+=a;a*=gain
    return o/t
dc=N.distance_transform_edt(~ls);di=N.distance_transform_edt(ls)
coast=np.clip(di/26,0,1)
hgt=(tm('mountains',20)*(.42+.62*fbm(3,80,7,True,.48))*1.0+tm('hills',18)*(.16+.26*fbm(4,46,6,True))+tm('forest',10)*.1*(1+fbm(5,30,5))+.03*fbm(6,60,5))*coast
hgt=np.clip(hgt,0,None)
def shade(z,k,az=315,alt=45):
    gy,gx=np.gradient(z*k);sl=np.sqrt(gx**2+gy**2+1);l=np.radians(az);e=np.radians(alt)
    return ((-gx*np.sin(l)*np.cos(e)*1+gy*np.cos(l)*np.cos(e)+np.sin(e))/sl)
dp=dist(edge(pid));dr=dist(edge(realm))
mix=lambda a,b,t:a*(1-t[...,None])+b*t[...,None]
S=lambda x,a,b:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1))
def save(im,n):Image.fromarray((im.clip(0,1)*255).astype('uint8')).save(n+'.png')
