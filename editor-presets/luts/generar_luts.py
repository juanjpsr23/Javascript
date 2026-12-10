import numpy as np, sys
N=33
def ss(x,a,b):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def make(P):
    g=np.linspace(0,1,N); B,G,R=np.meshgrid(g,g,g,indexing='ij')  # cube order: R fastest
    rgb=np.stack([R,G,B],-1)
    Y=rgb@np.array([0.2126,0.7152,0.0722])
    # curva de tono: contraste (S) alrededor de pivote + negro levantado + blanco limitado
    c=P['contrast']; p=P['pivot']
    y=np.where(Y<p, p*(Y/p)**c, 1-(1-p)*((1-Y)/(1-p))**c)
    y=y**P.get('gamma',1.0)
    y=P['black']+(P['white']-P['black'])*y
    chroma=(rgb-Y[...,None])*P['sat']
    # proteger un poco la saturación en sombras profundas
    out=y[...,None]+chroma*(0.4+0.6*ss(Y,0.0,0.25))[...,None]
    ws=(1-ss(y,0.0,P.get('sh_end',0.45)))[...,None]; wh=ss(y,P.get('hi_start',0.5),1.0)[...,None]; wm=(1-ws-wh).clip(0,1)
    out+=ws*np.array(P['sh'])+wm*np.array(P.get('mid',[0,0,0]))+wh*np.array(P['hi'])
    # mezcla de canales opcional (p. ej. verdes → teal)
    if 'mix' in P: out=out@np.array(P['mix']).T
    return np.clip(out,0,1)
def write(path,title,lut):
    with open(path,'w') as f:
        f.write(f'TITLE "{title}"\nLUT_3D_SIZE {N}\n')
        for v in lut.reshape(-1,3): f.write(f'{v[0]:.5f} {v[1]:.5f} {v[2]:.5f}\n')
LOOKS={
 'nocturna':('Visión Nocturna',dict(contrast=1.55,pivot=0.32,black=0.035,white=0.92,sat=1.35,gamma=1.15,
    sh=[-0.05,0.045,0.02],mid=[0.03,-0.01,-0.02],hi=[0.0,0.0,-0.01],sh_end=0.35,
    mix=[[1.08,-0.06,-0.02],[-0.02,0.96,0.06],[-0.02,0.10,0.92]])),
 'vintage_cocina':('Vintage Cocina',dict(contrast=1.15,pivot=0.4,black=0.1,white=0.965,sat=0.8,gamma=1.05,
    sh=[-0.06,0.01,0.05],mid=[-0.015,0.0,0.02],hi=[0.02,0.005,-0.02],sh_end=0.5,hi_start=0.55)),
 'show_omar_courts':('Show Omar Courts',dict(contrast=1.35,pivot=0.35,black=0.05,white=0.93,sat=0.95,gamma=1.1,
    sh=[0.0,-0.005,0.02],mid=[0.04,-0.03,0.04],hi=[0.03,-0.02,0.01],sh_end=0.4)),
 'street_fighters_flash':('Street Fighters Flash',dict(contrast=1.25,pivot=0.38,black=0.04,white=0.82,sat=0.85,gamma=1.08,
    sh=[0.03,0.012,-0.01],mid=[0.10,0.025,-0.07],hi=[0.06,-0.03,-0.11],sh_end=0.45,hi_start=0.45)),
}
for k,(t,P) in LOOKS.items(): write(f'luts/{k}.cube',t,make(P))
print('ok')
