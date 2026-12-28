from land import *
grain=np.random.default_rng(1).standard_normal((H,W));fib=N.gaussian_filter(grain,(.6,2.2))*1.6
paper=fbm(11,260,7)
fl=ls.astype(float);aa=N.gaussian_filter(fl,.8)
# A manuscript
pa=rgb('#ecdcb6')*(1+.055*paper[...,None]+.022*fib[...,None])
C=colors('#d9c79c');C=C*.8+rgb('#b98a55')*.2
wob=dr+5*fbm(21,30,4);wash=.24+.42*np.exp(-np.clip(wob-2,0,None)/13);wash=np.where(realm>=0,wash,.12)*(1+.22*fbm(22,55,5))
neutral=np.array([n not in col for n in names]+[True])[np.where(realm>=0,realm,len(names))];wash=np.where(neutral,wash*.5,wash)
la=pa*(1-wash[...,None])+C*pa*1.12*wash[...,None]
sh=shade(N.gaussian_filter(hgt,2.2),26);la=la*(1+.30*(sh-.707)[...,None])
sea=rgb('#a9c0b4')*(1+.07*paper[...,None]+.02*fib[...,None])
ink=rgb('#3a2a1a')
for k,d in enumerate((7,15,25,37)):
    l=np.exp(-((dc+1.2*fbm(30+k,20,3)-d)/1.0)**2)*(.55-.11*k);sea=mix(sea,rgb('#3f6460'),l)
im=mix(sea,la,aa)
im=mix(im,ink,np.where(ls,np.exp(-(dp/.9)**2)*.42*((N.gaussian_filter(grain,2)>-.06)),0))
im=mix(im,rgb('#8f2a1c'),np.where(ls&(di>2),np.exp(-(dr/1.7)**4)*.9,0))
im=mix(im,ink,np.exp(-((dc-di)/1.7)**2)*.9)
save(im,'A')
# B painted
z=hgt+0;sB=shade(N.gaussian_filter(z,1.1),44,315,42);sb2=shade(N.gaussian_filter(z,6),110)
g=rgb('#66703f');t=np.ones((H,W,3))*g
t=mix(t,rgb('#8f8a4a'),tm('steppe',22)*.8);t=mix(t,rgb('#7c7a42'),tm('plains',18)*.55*(1+.9*fbm(40,50,6)).clip(0,1))
fo=np.clip(tm('forest',10)+.35*tm('mountains',14)*(fbm(41,40,5)>0)+.3*tm('hills',12)*(fbm(42,30,5)>.1),0,1);fo=N.gaussian_filter(fo,2)
t=mix(t,rgb('#2f4427'),fo*.8);t=mix(t,rgb('#77654a'),S(z,.2,.6)*.85);t=mix(t,rgb('#e4e2dc'),S(z,.80,1.02)*.8)
t=mix(t,rgb('#4e6350'),tm('marsh',9)*.7)
t*=(1+.10*fbm(43,14,4)[...,None]);tr=np.clip(N.gaussian_filter(grain,1.1)*2.2,-1,1);t*=1+(.16*fo*tr)[...,None]
t=t*(.42+.62*(sB/.707)[...,None]+.12*(sb2/.707-1)[...,None]).clip(.25,1.65)
t=t*np.array([1.06,1.0,.9])
C=colors('#8a8068');glow=np.where(neutral,.10,.17+.58*np.exp(-np.clip(dr-1,0,None)/15));lum=(t@np.array([.3,.59,.11]))[...,None]
t=mix(t,(C*1.05)*(.45+1.45*lum),glow)
t=mix(t,rgb('#1c140c'),np.exp(-(dp/1.0)**2)*.42);t=mix(t,rgb('#120c07'),np.exp(-(dr/2.6)**2)*.85);t=mix(t,rgb('#e2bf72'),np.exp(-(dr/.95)**2)*.85*np.where(di>2,1,0))
deep=S(dc,0,150);se=mix(np.ones((H,W,3))*rgb('#3f7680'),rgb('#122f40'),deep**.6);w=fbm(50,16,5);wv=shade(w+.5*N.zoom(fbm(51,40,4),1),5)
se=se*(1+.45*(wv-.707)[...,None]);se=mix(se,rgb('#cfe0d8'),np.exp(-((dc-2.5)/1.8)**2)*.5)
shd=N.shift(N.gaussian_filter(fl,4),(5,5),order=1);se=se*(1-.35*shd[...,None])
im=mix(se,t,aa);yy,xx=np.mgrid[0:H,0:W];v=((xx/W-.5)**2+(yy/H-.5)**2)*.75;im=im*(1.13-v[...,None])
save(im,'B')
# C board
C=colors('#e6dcc6');C=np.where(neutral[...,None],C,C*.80+.20);im=C.copy()
sc=shade(np.round(N.gaussian_filter(hgt,5)*7)/7,9);im=im*(1+.16*np.sign(np.where(np.abs(sc-.707)<.03,0,sc-.707))[...,None]*.6)
im=mix(im,np.ones(3),np.exp(-(dp/1.5)**4)*.5);im=mix(im,np.ones(3),np.exp(-(dr/3.6)**6)*.98)
se=np.ones((H,W,3))*rgb('#5fb4cf');se=np.where((dc<14)[...,None],rgb('#8fd0e0'),se);se=np.where((dc<30)[...,None]&(dc>=14)[...,None],rgb('#76c3d8'),se)
se=N.gaussian_filter(se,(.7,.7,0));shd=N.shift(aa,(9,0),order=1);se=mix(se,rgb('#2c6f8a'),shd*.75)
im=mix(se,im,aa);save(im,'C')
