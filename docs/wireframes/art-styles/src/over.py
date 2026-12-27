import json,base64,re,math
import numpy as np
exec(open('land.py').read().split("SS=2")[0].replace("import json,numpy as np\nfrom PIL import Image,ImageDraw\nfrom scipy import ndimage as N",""))
t=open('/home/user/Medieval/ui/parts/icons.js').read()
def ic(n):
    b=re.search(r'^  "?%s"?: `(.*)`,'%n,t,re.M).group(1);return b.replace('${F}','fill="currentColor" stroke="none"')
prov={p['id'][5:]:p for p in m['provinces']}
ow=lambda i:s['provinces']['prov_'+i]['owner']
show=[k for k,p in prov.items() if L0<p['lon']<L1 and B0<p['lat']<47.7]
col={r['id']:r['color'] for r in s['realms']}
sh='M-15-19h30v17c0 12-7 18-15 22c-8-4-15-10-15-22z'
F={'A':('Almendra','Almendra.ttf'),'B':('Cinzel','Cinzel.ttf'),'C':('Baloo','Baloo2.ttf')}
G={'A':('Almendra','Almendra.ttf'),'B':('Garamond','EBGaramond.ttf'),'C':('Nunito','Nunito.ttf')}
b64=lambda f:base64.b64encode(open(f,'rb').read()).decode()
realms=[('HUNGARY',19.55,46.2,46,14,-2),('BULGARIA',25.3,43.55,30,6,-4),('BYZANTIUM',25.0,41.55,34,8,2),('SICILY',15.75,41.05,22,3,24)]
armies=[('serbia','serbia',20.5,43.42,2),('bulgaria','sredets',23.6,42.95,4),('hungary','slavonia',17.2,45.95,5),('byzantium','thessalonica',23.2,41.25,8),('croatia','croatia',16.5,44.3,2)]
rng=np.random.default_rng(5)
def scatter(kind,n,r):
    out=[]
    for k in show:
        p=prov[k]
        if p['terrain']!=kind: continue
        ring=max(p['polygon'],key=len);X=[xy(*q) for q in ring];xs,ys=zip(*X);got=[];c=xy(p['lon'],p['lat'])
        def ins(x,y):
            f=False
            for (a,b),(d,e) in zip(X,X[1:]+X[:1]):
                if (b>y)!=(e>y) and x<(d-a)*(y-b)/(e-b)+a:f=not f
            return f
        for _ in range(n*30):
            x=rng.uniform(min(xs),max(xs));y=rng.uniform(min(ys),max(ys))
            if len(got)>=n:break
            if all(ins(x+dx,y+dy) for dx,dy in((-r*.55,0),(r*.55,0),(0,-r*.6))) and (abs(x-c[0])>58 or not -26<y-c[1]<62) and all(math.hypot(x-a,(y-b)*1.4)>r for a,b in got):got.append((x,y))
        out+=got
    return sorted(out,key=lambda q:q[1])
def glyphs(st):
    if st=='B':return ''
    g=''
    if st=='A':
        for x,y in scatter('mountains',9,38):
            z=rng.uniform(.8,1.15);g+=f'<g transform="translate({x:.0f} {y:.0f}) scale({z:.2f})"><path d="M-17 8C-10 0-6-9-1-15C3-9 9-1 17 8" fill="#efe0bb"/><path d="M-1-15C3-9 9-1 17 8L6 8C5 1 2-6-1-15z" fill="#7b6040" opacity=".55"/><path d="M-17 8C-10 0-6-9-1-15C3-9 9-1 17 8M4-5l3 7M7-1l4 7M-7 1l-4 6" fill="none" stroke="#3a2a1a" stroke-width="1.3" stroke-linecap="round"/></g>'
        for x,y in scatter('hills',5,40):g+=f'<path transform="translate({x:.0f} {y:.0f})" d="M-13 5C-9-5 1-6 5 5M2-1C6-6 12-3 14 5" fill="none" stroke="#3a2a1a" stroke-width="1.2" opacity=".75"/>'
        for x,y in scatter('forest',12,28):g+=f'<g transform="translate({x:.0f} {y:.0f})"><path d="M0 9V2" stroke="#3a2a1a" stroke-width="1.5"/><path d="M0-9C6-8 8-2 6 2C3 6-4 6-6 2C-8-3-5-8 0-9z" fill="#7d8a55" stroke="#3a2a1a" stroke-width="1.1"/><path d="M1-7c5 2 5 6 3 9" fill="none" stroke="#3a2a1a" stroke-width=".8"/></g>'
        g+='<g transform="translate(505 690)" stroke="#3a2a1a" fill="none" opacity=".8"><circle r="44" /><circle r="38"/>'+''.join(f'<path transform="rotate({a})" d="M0 0L6-12L0-{60 if a%90==0 else 40}L-6-12z" fill="{"#8f2a1c" if a%90==0 else "#d9c08a"}"/><path transform="rotate({a})" d="M0 0L6-12L0-{60 if a%90==0 else 40}z" fill="#3a2a1a"/>' for a in range(0,360,45))+'</g>'
    else:
        for kind,n,r in(('mountains',4,62),('forest',5,54),('hills',2,66)):
            for x,y in scatter(kind,n,r):
                d={'mountains':'<path d="M-19 11L-3-15L13 11z" fill="#fff" opacity=".55"/><path d="M-3-15L13 11H1z" fill="#000" opacity=".16"/>','forest':'<path d="M0-15L11 7H-11z" fill="#123" opacity=".32"/><path d="M-2 7h4v6h-4z" fill="#123" opacity=".4"/>','hills':'<path d="M-17 9C-13-7 5-7 9 9z" fill="#fff" opacity=".32"/>'}[kind];g+=f'<g transform="translate({x:.0f} {y:.0f})">{d}</g>'
    return g
def build(st):
    o=glyphs(st);ink={'A':'#2b1d10','B':'#f3e6c4','C':'#22303a'}[st];hal={'A':'#f0e2bf','B':'#120c07','C':'#ffffff'}[st]
    # roads round Serbia
    seen=set()
    for k in show:
        for n in prov[k]['neighbors']:
            j=n['id'][5:]
            if j not in prov or n['link'] not in('land','pass') or (j,k) in seen:continue
            seen.add((k,j));a=xy(prov[k]['lon'],prov[k]['lat']);b=xy(prov[j]['lon'],prov[j]['lat'])
            if math.dist(a,b)>235:continue
            q=((a[0]+b[0])/2+(b[1]-a[1])*.07,(a[1]+b[1])/2-(b[0]-a[0])*.07)
            sty={'A':'stroke="#6b3a1e" stroke-width="1.8" stroke-dasharray="6 5" opacity=".6"','B':'stroke="#e9d3a0" stroke-width="1.7" opacity=".42"','C':'stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-dasharray=".1 11" opacity=".9"'}[st]
            if 'corridor':
                pass
            o+=f'<path d="M{a[0]:.0f} {a[1]:.0f}Q{q[0]:.0f} {q[1]:.0f} {b[0]:.0f} {b[1]:.0f}" fill="none" {sty}/>'
    for n,lo,la,z,ls,r in realms:
        x,y=xy(lo,la);o+=f'<text x="{x:.0f}" y="{y:.0f}" transform="rotate({r} {x:.0f} {y:.0f})" class="r" font-size="{z}" letter-spacing="{ls}" fill="{ink}" opacity="{.5 if st!="C" else .8}" {"fill=#fff" if 0 else ""}>{n if st!="C" else n.title()}</text>'
    for k in show:
        p=prov[k];x,y=xy(p['lon'],p['lat']);big=s['provinces']['prov_'+k].get('capital');sel=k=='serbia'
        if st=='A':
            o+=f'<g transform="translate({x:.0f} {y:.0f})" stroke="#2b1d10" stroke-width="1.3">'+('<path d="M-13 6V-6h5v-6l5-5 5 5v6h5V6z" fill="#f3e2b4"/><path d="M-13-6l2.500-5 2.500 5zM2-6l2.500-5L7-6z" fill="#8f2a1c"/><path d="M-5 6v-5a2 2 0 0 1 4 0v5" fill="#2b1d10"/>' if big else '<path d="M-6 5V-2l4-5 4 5v7zM2 5V0l3-3 3 3v5z" fill="#f3e2b4"/>')+'</g>'
        elif st=='B':
            o+=f'<g transform="translate({x:.0f} {y:.0f})"><ellipse cy="8" rx="{17 if big else 9}" ry="4" fill="#000" opacity=".5"/>'+('<path d="M-14 7V-6h2v2h3v-2h2V-14h3v2h2v-2h4v2h2v-2h3v8h2v2h3v-2h2V7z" fill="url(#st)" stroke="#120c07"/><path d="M5-14h4v21H5z" fill="#000" opacity=".25"/><path d="M-3 7V1a2.500 2.500 0 0 1 5 0v6z" fill="#120c07"/>' if big else '<path d="M-7 7V-3h2v2h2v-2h2v2h2v-2h2v2h2v-2h2V7z" fill="url(#st)" stroke="#120c07" stroke-width=".8"/>')+'</g>'
        else:
            o+=f'<g transform="translate({x:.0f} {y:.0f})"><circle r="{14 if big else 8}" cy="2" fill="#000" opacity=".2"/><circle r="{14 if big else 8}" fill="#fff"/>'+('<path d="M0-9l2.600 5.600 6.100.7-4.500 4.200 1.200 6L0 3.500l-5.400 3 1.200-6L-8.700-2.700l6.100-.7z" fill="#e0a21b"/>' if big else '<circle r="3.600" fill="#22303a"/>')+'</g>'
        z=(23 if big else 18)+(1 if st=='A' else 0);yy=y+(28 if big else 25)
        o+=f'<text class="p" x="{x:.0f}" y="{yy:.0f}" font-size="{z}" fill="{ink}" stroke="{hal}" stroke-width="{4 if st!="B" else 3.5}" stroke-opacity="{.75 if st!="B" else .7}">{p["name"]}</text>'
        rc={'gold':'#b88716','grain':'#8f8a2a','timber':'#4b7a3a','iron':'#5b6672','horses':'#9a5a2c'}[p['resource']]
        yy+=19
        if st=='A':o+=f'<g transform="translate({x-10:.0f} {yy-11:.0f}) scale(.84)" class="i" color="{rc}">{ic(p["resource"])}</g>'
        elif st=='B':o+=f'<g transform="translate({x:.0f} {yy:.0f})"><circle r="12" fill="#1c140c" stroke="#c9a255" stroke-width="1.4"/><g transform="translate(-8.400 -8.400) scale(.7)" class="i" color="#f0cf86">{ic(p["resource"])}</g></g>'
        else:o+=f'<g transform="translate({x:.0f} {yy+3:.0f})"><rect x="-13" y="-13" width="26" height="26" rx="8" fill="{rc}" stroke="#fff" stroke-width="2.5"/><g transform="translate(-8.400 -8.400) scale(.7)" class="i" color="#fff">{ic(p["resource"])}</g></g>'
    for r,_,lo,la,n in armies:
        x,y=xy(lo,la);y-=26;c=col[r];cross='<path d="M-3.500-19h7v13h11.500v7H3.500v16l-3.500 3-3.500-3V1H-15v-7h11.500z"'
        if st=='A':o+=f'<g transform="translate({x:.0f} {y:.0f}) scale(1.15)"><path d="{sh}" fill="{c}" stroke="#2b1d10" stroke-width="2.200"/>{cross} fill="#e2b84a"/><path d="{sh}" fill="none" stroke="#2b1d10" stroke-width="2"/><path d="M-14 24h28l-4 6 4 6h-28l4-6z" fill="#f3e2b4" stroke="#2b1d10" stroke-width="1.200"/><text class="p" y="35" font-size="15" fill="#2b1d10">{n}</text></g>'
        elif st=='B':o+=f'<g transform="translate({x:.0f} {y:.0f}) scale(1.2)"><ellipse cy="34" rx="15" ry="4" fill="#000" opacity=".55"/><path d="M-1-32h2.600v66H-1z" fill="#c9a255"/><path d="M0-40l4 8h-8z" fill="#f4dfa6"/><path d="M-20-28C-10-24 8-31 20-27V14C10 9-4 20-20 12z" fill="{c}" stroke="#120c07"/><path d="M-20-28C-10-24 8-31 20-27V14C10 9-4 20-20 12z" fill="url(#cl)"/><path d="M-3-26h6V-9h14v6H3v17h-6V-3h-14v-6h14z" fill="#e8c878"/><g transform="translate(0 28)"><rect x="-15" y="-9" width="30" height="18" rx="2" fill="#1c140c" stroke="#c9a255"/><text class="p" y="6" font-size="16" fill="#f3e6c4">{n}</text></g></g>'
        else:o+=f'<g transform="translate({x:.0f} {y:.0f})"><circle cy="5" r="25" fill="#000" opacity=".25"/><circle r="25" fill="{c}" stroke="#fff" stroke-width="4.500"/><path transform="translate(-11 -14) scale(.92)" d="M12 2l8 3v6c0 5-3 9-8 11c-5-2-8-6-8-11V5z" fill="#fff" opacity=".95"/><circle cx="19" cy="17" r="12.500" fill="#22303a" stroke="#fff" stroke-width="2.500"/><text class="p" x="19" y="23" font-size="17" fill="#fff">{n}</text></g>'
    f,ff=F[st];g,gf=G[st]
    css=f'@font-face{{font-family:X{f};src:url(data:font/ttf;base64,{b64(ff)})}}@font-face{{font-family:X{g}2;src:url(data:font/ttf;base64,{b64(gf)})}}body{{margin:0;background:url({st}.png);width:{W}px;height:{H}px}}text{{text-anchor:middle}}.p{{font-family:X{g}2;font-weight:700;paint-order:stroke;stroke-linejoin:round}}.r{{font-family:X{f};{"font-weight:700" if st=="C" else ""}}}.i{{fill:none;stroke:currentColor;stroke-width:{2.2 if st=="C" else 1.8};stroke-linecap:round;stroke-linejoin:round}}'
    d='<defs><linearGradient id="st" x2="0" y2="1"><stop stop-color="#e9dcc0"/><stop offset="1" stop-color="#8d7a5c"/></linearGradient><linearGradient id="cl"><stop stop-color="#fff" stop-opacity=".25"/><stop offset=".35" stop-color="#000" stop-opacity=".3"/><stop offset=".6" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></linearGradient></defs>'
    open(st+'.html','w').write(f'<meta charset=utf8><style>{css}</style><svg width={W} height={H}>{d}{o}</svg>')
for st in'ABC':build(st)
