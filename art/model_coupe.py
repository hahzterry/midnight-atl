"""Original parametric body tooling for the AKARI GT coupe. Units are metres, forward is -Z.

Run with Blender in background to regenerate the editable scene and browser meshes:
    blender -b -P art/model_coupe.py
Plain Python regenerates the browser meshes alone.
"""
from __future__ import annotations

import base64
import json
import math
from collections import defaultdict
from pathlib import Path
from struct import pack

ROOT = Path(__file__).resolve().parent.parent
TAU = 2 * math.pi
cos, sin = math.cos, math.sin
materials = {
    # sRGB paint / metalness / roughness / luminous strength
    "paint": ("8598ae", .68, .28, 0),
    "shadowPaint": ("536575", .58, .34, 0),
    "rubber": ("1a1c22", .01, .88, 0),
    "carbon": ("252933", .38, .41, 0),
    "glass": ("465353", .04, .085, 0),
    "rearGlass": ("465353", .04, .085, 0),
    "leather": ("37383a", .05, .69, 0),
    "suede": ("252629", .015, .8, 0),
    "bright": ("bdc9d2", .87, .24, 0),
    "wheelAlloy": ("8f999e", .83, .31, 0),
    "gunmetal": ("353a44", .72, .36, 0),
    "redLens": ("560a12", .31, .27, 0),
    "stop": ("ff2d24", .07, .27, 2.8),
    "reverse": ("f2f7fb", .15, .23, .6),
    "head": ("d4edff", .10, .2, 4.0),
    "amber": ("ff9d36", .08, .25, 1.45),
    "plate": ("ede7cf", .17, .45, .16),
    "ink": ("174139", .02, .6, .08),
}
pieces = []

def sub(a, b): return tuple(x-y for x,y in zip(a,b))
def cross(a,b): return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def dot(a,b): return sum(x*y for x,y in zip(a,b))
def unit(a):
    scale = math.sqrt(dot(a,a)) or 1.
    return tuple(x/scale for x in a)
def lerp(a,b,u): return a+(b-a)*u
def interpolate(keys,x):
    if x <= keys[0][0]: return keys[0][1]
    for (k,v),(end,value) in zip(keys,keys[1:]):
        if x <= end: return lerp(v,value,(x-k)/(end-k))
    return keys[-1][1]

def part(name, mat, verts, faces, aim=None, group="chassis", smooth=False):
    polygons=[]
    for face in faces:
        face=tuple(face)
        if aim is not None:
            center=tuple(sum(verts[i][axis] for i in face)/len(face) for axis in range(3))
            normal=cross(sub(verts[face[1]],verts[face[0]]),sub(verts[face[-1]],verts[face[0]]))
            target=aim(center) if callable(aim) else aim
            if dot(normal,target)<0: face=face[::-1]
        polygons.append(face)
    pieces.append((name,group,mat,verts,polygons,smooth))

def grid(name,mat,rows,aim,group="chassis",smooth=True):
    n=len(rows[0])
    faces=[(r*n+c,r*n+c+1,(r+1)*n+c+1,(r+1)*n+c) for r in range(len(rows)-1) for c in range(n-1)]
    part(name,mat,[v for row in rows for v in row],faces,aim,group,smooth)

def box(name,mat,center,size,group="chassis"):
    x,y,z=center
    a,b,c=[s/2 for s in size]
    v=[(x+sx*a,y+sy*b,z+sz*c) for sz in (-1,1) for sy in (-1,1) for sx in (-1,1)]
    part(name,mat,v,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],lambda p:sub(p,center),group)

def strut(name,mat,a,b,radius,group="chassis",segments=8):
    axis=unit(sub(b,a))
    left=unit(cross(axis,(0,1,0) if abs(axis[1])<.95 else (1,0,0)))
    up=cross(axis,left)
    rows=[]
    for p in [a,b]:
        rows.append([tuple(p[i]+radius*(left[i]*cos(j*TAU/segments)+up[i]*sin(j*TAU/segments)) for i in range(3)) for j in range(segments+1)])
    grid(name,mat,rows,lambda p:sub(sub(p,a),tuple(axis[k]*dot(sub(p,a),axis) for k in range(3))),group)

def axle_surface(name,mat,profile,axis,center=(0,0,0),group="chassis",count=48):
    # Ordered (axial offset,radius) section. Winding follows the supplied section.
    rows=[]
    for fixed,radius in profile:
        row=[]
        for j in range(count+1):
            u=TAU*j/count
            v=(fixed,radius*cos(u),radius*sin(u)) if axis=="x" else (radius*cos(u),radius*sin(u),fixed)
            row.append(tuple(center[k]+v[k] for k in range(3)))
        rows.append(row)
    # grid winding points radially out with increasing axial offsets
    grid(name,mat,rows,None,group)

def surface_polygon(name,mat,points,aim,group="chassis"):
    part(name,mat,points,[tuple(range(len(points)))],aim,group)

WIDTH=[(-2.30,.76),(-2.22,.87),(-2.03,.955),(-1.64,.997),(-1.34,1.01),(-.86,.975),(-.52,.93),(.53,.937),(.97,.99),(1.38,1.025),(1.66,1.008),(1.98,.97),(2.16,.925),(2.22,.845)]
HEIGHT=[(-2.30,.563),(-2.20,.635),(-1.94,.679),(-1.49,.703),(-.83,.778),(-.52,.826),(.57,.851),(.99,.886),(1.47,.89),(1.92,.884),(2.14,.846),(2.22,.78)]
AXLES=(-1.34,1.34)
HUB_Y=.346
def width(z): return interpolate(WIDTH,z)
def shoulder(z): return interpolate(HEIGHT,z)
def arch(z):
    distance=min(abs(z-c) for c in AXLES)
    r=.39
    if distance < r: return HUB_Y+math.sqrt(r*r-distance*distance)
    return .195+max(0,1-(distance-r)/.055)*(HUB_Y-.195)
def flare(z): return max(max(0.,1.-((z-c)/.64)**2) for c in AXLES)
def crown(z,u):
    h=shoulder(z)
    return h+interpolate([(0,.024),(.43,.018),(.65,.005),(.78,.013),(.86,.022),(.92,.010),(.965,-.013),(1,-.064)],u)+flare(z)*interpolate([(0,0),(.55,0),(.82,.065),(.92,.087),(1,.072)],u)
def top(z,u): return width(z)*u,crown(z,abs(u)),z
def sided(side,z,v):
    w=width(z)
    h=crown(z,1)
    y=lerp(h,arch(z),v)
    narrowing=interpolate([(0,0),(.19,-.005),(.27,.012),(.56,.02),(.78,.044),(1,.031)],v)
    return side*(w-narrowing),y,z

def body():
    zs={z for z,_ in WIDTH+HEIGHT}
    for center in AXLES:
        zs.update(center+.39*cos(math.pi*i/22) for i in range(23))
        zs.update(center+sign*.445 for sign in (-1,1))
    zs=sorted(zs|{-.7,-.58,-.32,.00,.25,.72,1.86})
    for s in (-1,1):
        grid("Pressed alloy upper skin","paint",[[top(z,s*u) for u in (0,.43,.65,.78,.86,.92,.965,1)] for z in zs],(0,1,0))
        grid("Shoulder and rocker stamping","paint",[[sided(s,z,v) for v in (0,.19,.27,.56,.78,1)] for z in zs],(s,0,0))
        for center in AXLES:
            rows=[]
            for i in range(31):
                theta=math.pi*i/30
                z=center+.388*cos(theta)
                low=HUB_Y+.388*sin(theta)
                rows.append([(s*(width(z)-.022),low,z),(s*(width(z)-.005),low+.014,z),(s*(width(z)-.012),low+.034,z)])
            grid("Rolled wheel arch","paint",rows,(s,.2,0))
            rows=[]
            for i in range(31):
                theta=math.pi*i/30
                z=center+.388*cos(theta)
                y=HUB_Y+.388*sin(theta)
                rows.append([(s*(width(z)-.023),y-.002,z),(s*.70,y-.001,z)])
            grid("Wheel well liner","rubber",rows,lambda p:(0,HUB_Y-p[1],center-p[2]))
        # Shaped rocker extension, tapering away behind the front wheel.
        rows=[]
        for z,ww in [(-.92,.93),(-.79,.953),(.64,.966),(.82,.985),(.905,.98)]:
            rows.append([(s*(ww-.09),.172,z),(s*ww,.17,z),(s*(ww+.016),.192,z),(s*(ww-.015),.22,z)])
        grid("Side sill aero blade","carbon",rows,(s,.12,0))
        outline=[(-.72,.774),(-.70,.695),(-.67,.56),(-.63,.405),(-.56,.279),(-.43,.261),
                 (.16,.263),(.57,.277),(.69,.313),(.76,.421),(.792,.567),(.795,.693),(.79,.794)]
        shutline=[]
        for z,y in outline:
            upper=crown(z,1)
            fit=max(0,min(1,(upper-y)/(upper-arch(z))))
            x,_,_=sided(s,z,fit)
            shutline.append((x+s*.0025,y,z))
        for a,b in zip(shutline,shutline[1:]):
            strut("Door shut line","gunmetal",a,b,.0038,segments=5)
        box("Flush door handle","gunmetal",(s*.945,.744,.49),(.024,.032,.14))
        box("Door handle highlight","bright",(s*.958,.753,.49),(.008,.006,.106))
        # Hood turnover seam and front wing ridge
        for u0,u1,z0,z1 in [(.57,.66,-1.98,-1.58),(.66,.72,-1.58,-.91),(.72,.76,-.91,-.68)]:
            a=top(z0,s*u0); b=top(z1,s*u1)
            strut("Hood shut line","gunmetal",(a[0],a[1]+.002,a[2]),(b[0],b[1]+.002,b[2]),.0045,segments=5)
    box("Shadowed undertray","carbon",(0,.203,-.03),(1.61,.075,4.13))
    for z,d in [(zs[0],-1),(zs[-1],1)]:
        w=width(z)
        rows=[]
        for u in [-1,-.92,-.75,-.5,0,.5,.75,.92,1]:
            x=w*u
            rows.append([(x,crown(z,abs(u)),z),(x,.56,z+d*.018),(x*.99,.385,z+d*.025),(x*.946,.221,z-d*.018),(x*.91,.187,z-d*.052)])
        grid("Bumper fascia","paint",rows,(0,0,d))

# The glasshouse has a broad rear window, a narrow roof, and separate inset side lites.
def cabin():
    stations=[(-.86,.728,.812,.725,.814),(-.78,.753,.824,.704,.855),(-.23,.755,.85,.601,1.252),(-.125,.755,.851,.601,1.305),(.07,.764,.855,.615,1.336),(.49,.772,.87,.614,1.327),(.68,.774,.874,.594,1.283),(1.16,.772,.887,.651,1.006),(1.33,.746,.897,.689,.935),(1.42,.719,.901,.699,.908)]
    def point(st,u):
        z,bw,by,tw,ty=st
        return (tw*u,ty+.029*(1-u*u),z)
    for i in range(len(stations)-1):
        a,b=stations[i:i+2]
        mat="rearGlass" if i in (6,7) else "glass" if i==1 else "paint"
        grid("Roof pressing" if mat=="paint" else "Laminated glazing",mat,[[point(st,u) for u in (-1,-.84,-.53,0,.53,.84,1)] for st in (a,b)],(0,1,0))
        for s in (-1,1):
            p=lambda st,ht: (s*lerp(st[1],st[3],ht),lerp(st[2],st[4],ht),st[0])
            side_mat="glass" if i in (1,2,3,4,5,6) else "paint"
            grid("Side glazing" if side_mat=="glass" else "Pillar skin",side_mat,[[p(st,0),p(st,1)] for st in (a,b)],(s,0,0))
            if side_mat=="glass":
                def rail(st,u):
                    x,y,z=p(st,u)
                    return (x+s*.0045,y+.001,z)
                grid("Painted roof rail","paint",[[rail(st,.93),rail(st,1)] for st in (a,b)],(s,.3,0))
                strut("Belt weatherstrip","rubber",p(a,0),p(b,0),.012,segments=6)
    for s in (-1,1):
        # Project side glass onto the outside of the pillars.
        def sidepoint(z,y):
            bz=interpolate([(t[0],t[2]) for t in stations],z)
            ty=interpolate([(t[0],t[4]) for t in stations],z)
            bw=interpolate([(t[0],t[1]) for t in stations],z)
            tw=interpolate([(t[0],t[3]) for t in stations],z)
            return (s*(lerp(bw,tw,min(1,max(0,(y-bz)/max(.001,ty-bz))))+.008),y,z)
        for name,pts in [
          ("Door glass",[(-.698,.862),(-.186,1.226),(-.10,1.256),(.343,1.271),(.349,.89)]),
          ("Quarter glass",[(.406,.895),(.40,1.274),(.574,1.249),(.939,1.049),(1.076,.93)]),
        ]:
            points=[sidepoint(z,y) for z,y in pts]
            for a,b in zip(points,points[1:]+points[:1]): strut("Glass weatherstrip","rubber",a,b,.008,segments=6)
        for trim,pts in [
          ("paint",[(-.757,.839),(-.223,1.248),(-.156,1.285),(-.184,1.226),(-.697,.863)]),
          ("gunmetal",[(.343,1.28),(.404,1.276),(.410,.882),(.346,.88)]),
          ("paint",[(.569,1.256),(.65,1.277),(1.255,.955),(1.225,.901),(1.04,.911),(.941,1.044)])
        ]:
            surface_polygon("Pillar trim",trim,[sidepoint(z,y) for z,y in pts],(s,0,0))
        for z in (-.55,):
            strut("Mirror arm","carbon",(s*.765,.906,z),(s*.938,.926,z-.01),.032)
            # Tapered painted mirror shell, front leading edge and reflective rear insert.
            rows=[[(s*x,y,z+dz) for x,y in [(a,.931),(a+.015,.973),(b-.012,.981),(b,.947),(b-.018,.918),(a,.931)]] for dz,a,b in [(-.086,.947,1.013),(-.051,.904,1.064),(.025,.909,1.078),(.046,.932,1.063)]]
            grid("Aerodynamic mirror housing","paint",rows,None)
            surface_polygon("Mirror silver", "bright", rows[-1][:-1],(0,0,1))

def interior():
    # Complete the visible cabin down to the beltline. The parcel shelf, bucket seats
    # and dashboard occlude each other naturally through the smoked safety glass.
    rows=[]
    for z in [-.76,-.4,.0,.45,.76,1.04,1.28]:
        points=[]
        for u in [-.75,-.51,0,.51,.75]:
            x,y,_=top(z,u)
            points.append((x,y+.006,z))
        rows.append(points)
    grid("Interior floor and parcel shelf","suede",rows,(0,1,0))
    for sx in [-.365,.365]:
        def cushion(name,profiles):
            rows=[]
            for y,w,z,depth in profiles:
                rows.append([(sx+w*cos(j*TAU/16),y,z+depth*sin(j*TAU/16)) for j in range(17)])
            grid(name,"leather",rows,lambda p:(p[0]-sx,0,p[2]-.29))
            surface_polygon(name+" top","leather",rows[-1][:-1],(0,1,0))
        cushion("Contoured sport seat",[(.842,.233,.213,.091),(.935,.219,.256,.086),(1.040,.184,.297,.07),(1.089,.133,.32,.062)])
        cushion("Seat head restraint",[(1.078,.098,.319,.052),(1.108,.138,.323,.066),(1.173,.130,.335,.06),(1.200,.096,.339,.044)])
        strut("Rear seat seam","leather",(sx-.21,.962,.945),(sx+.21,.962,.945),.024)
    # The seated driver's helmet, jacket and gloved hands are visible through all three lites.
    def helmet(rings,material,begin=0,end=TAU,steps=28):
        rows=[]
        for y,w,d,oz in rings:
            rows.append([(.34+w*cos(lerp(begin,end,j/steps)),y,oz+d*sin(lerp(begin,end,j/steps))) for j in range(steps+1)])
        grid("Driver helmet" if material=="carbon" else "Driver visor",material,rows,lambda p:(p[0]-.34,p[1]-1.165,p[2]-.072))
    rings=[(1.057,.065,.071,.07),(1.078,.088,.099,.056),(1.118,.106,.114,.045),
           (1.166,.113,.118,.048),(1.219,.107,.107,.056),(1.253,.085,.08,.063),(1.274,.048,.042,.066),(1.281,.002,.002,.065)]
    helmet(rings,"carbon")
    helmet([(1.137,.110,.121,.046),(1.16,.115,.122,.047),(1.191,.114,.120,.05)],"gunmetal",math.pi*1.09,math.pi*1.91)
    for s in [-1,1]:
        arm=(.34+s*.142,1.007,.083)
        elbow=(.34+s*.168,.878,-.075)
        wrist=(.34+s*.126,.976,-.265)
        strut("Driver jacket sleeve","suede",arm,elbow,.053,segments=12)
        strut("Driver jacket sleeve","suede",elbow,wrist,.039,segments=12)
        strut("Driver glove","rubber",wrist,(wrist[0],wrist[1],-.307),.033,segments=10)
    strut("Driver suit shoulders","suede",(.193,.982,.101),(.487,.982,.101),.103,segments=16)
    rows=[]
    for x in [-.69,-.48,-.18,.18,.48,.69]:
        dy=.045*(1-(x/.70)**2)
        rows.append([(x,.834,-.735),(x,.856+dy,-.645),(x,.884+dy,-.53),(x,.867+dy,-.445),(x,.824,-.42)])
    grid("Instrument panel","suede",rows,(0,1,0))
    for s in [-1,1]:
        box("Sun visor","suede",(s*.318,1.225,-.197),(.42,.018,.081))
    # Right-hand drive, in the Japanese domestic-market configuration.
    x,y,z=.334,.954,-.294
    circle=[(x+.148*cos(i*TAU/22),y+.135*sin(i*TAU/22),z+.05*sin(i*TAU/22)) for i in range(23)]
    for a,b in zip(circle,circle[1:]): strut("Steering wheel rim","rubber",a,b,.017,segments=7)
    for i in [0,11,16]:
        strut("Steering wheel spoke","gunmetal",circle[i],(x,y,z),.012,segments=5)
    box("Steering boss","rubber",(x,y,z),(.093,.067,.045))
    for s in [-1,1]:
        box("Dash air vent","gunmetal",(s*.546,.89,-.501),(.108,.017,.046))
    box("Centre console","suede",(0,.893,.133),(.19,.08,.39))

def horizontal_blade(name,mat,stations):
    # (x, front, rear, y)
    rows=[]
    for x,f,b,y in stations:
        rows.append([(x,y,f),(x,y+.024,lerp(f,b,.5)),(x,y+.016,b),(x,y-.004,b),(x,y-.011,f),(x,y,f)])
    grid(name,mat,rows,None)
    for idx,sign in [(0,-1),(-1,1)]: surface_polygon(name+" end",mat,rows[idx][:-1],(sign,0,0))

DIGITS={"1":"010110010010111","7":"111001010010010","8":"111101111101111","6":"111100111101111","3":"111001111001111","0":"111101101101111","-":"000000111000000"}
def rear():
    # Recessed tail fascia, plate pocket, original four-ring stop lamp assemblies.
    def patch(name,mat,pts,z): surface_polygon(name,mat,[(x,y,z) for x,y in pts],(0,0,1))
    patch("Rear smoked garnish","gunmetal",[(-.852,.702),(-.79,.776),(-.37,.777),(-.24,.752),(.24,.752),(.37,.777),(.79,.776),(.852,.702),(.832,.573),(.71,.544),(-.71,.544),(-.832,.573)],2.249)
    patch("Rear carbon diffuser","carbon",[(-.846,.353),(-.66,.37),(-.49,.337),(.49,.337),(.66,.37),(.846,.353),(.767,.220),(.58,.146),(-.58,.146),(-.767,.220)],2.243)
    # Plate behind a raised rear bumper ridge.
    box("Licence recess","rubber",(0,.46,2.252),(.412,.192,.017))
    box("Plate face","plate",(0,.46,2.264),(.337,.151,.013))
    for digit,x in zip("17-86",[-.107,-.052,0,.053,.108]):
        for i,pixel in enumerate(DIGITS[digit]):
            if pixel=="1": box("Plate stamped numeral","ink",(x+(i%3-1)*.011,.452+(2-i//3)*.013,2.273),(.0115,.0135,.002))
    for i in range(4):
        box("Plate registration detail","ink",(-.062+i*.033,.514,2.273),(.021,.004,.002))
        box("Plate registration detail","ink",(-.066+i*.033,.505,2.273),(.004,.019,.002))
    horizontal_blade("Rear deck spoiler","paint",[(-.888,1.948,2.11,1.004),(-.79,1.866,2.109,1.008),(-.59,1.862,2.07,1.004),(0,1.878,2.035,.996),(.59,1.862,2.07,1.004),(.79,1.866,2.109,1.008),(.888,1.948,2.11,1.004)])
    for s in (-1,1):
        for x,r in [(.655,.096),(.416,.086)]:
            c=(s*x,.657,2.249)
            axle_surface("Recessed stop lamp bezel","carbon",[(.002,.003),(.004,r+.019),(.014,r+.015),(.021,r+.005)],"z",c,count=36)
            axle_surface("Moulded red lens","redLens",[(.024,.001),(.023,r*.5),(.019,r),(.015,r+.005)],"z",c,count=36)
            axle_surface("LED stop ring","stop",[(.025,r*.73),(.029,r*.77),(.029,r*.94),(.023,r*.99)],"z",c,count=48)
            axle_surface("Internal lamp optic","redLens",[(.03,.002),(.03,r*.17),(.025,r*.27)],"z",c,count=24)
        box("Reverse lamp","reverse",(s*.22,.653,2.252),(.081,.024,.012))
        box("Amber bumper reflector","amber",(s*.77,.455,2.246),(.085,.012,.011))
        strut("Spoiler mounting bracket","carbon",(s*.633,.872,1.995),(s*.622,1.005,1.963),.041)
        c=(s*.683,.248,2.215)
        axle_surface("Rolled exhaust tip","bright",[(-.09,.068),(.058,.071),(.08,.066),(.08,.054),(.006,.051)],"z",c,count=24)
        axle_surface("Exhaust bore","rubber",[(.004,.001),(.004,.053)],"z",c,count=24)
        for x in (.16,.36,.52):
            surface_polygon("Diffuser strake","carbon",[(s*x,.30,1.76),(s*x,.28,2.25),(s*x,.139,2.289),(s*x,.17,1.79)],(s,0,0))
    # Small metal diamond crest below the trunk shut line.
    patch("Akari crest","bright",[(0,.723),(.044,.695),(0,.674),(-.044,.695)],2.254)
    patch("Akari crest inlay","carbon",[(0,.710),(.021,.695),(0,.687),(-.021,.695)],2.258)

def front():
    def patch(name,mat,pts,z): surface_polygon(name,mat,[(x,y,z) for x,y in pts],(0,0,-1))
    patch("Intercooler opening","rubber",[(-.66,.393),(-.50,.493),(.5,.493),(.66,.393),(.547,.285),(-.547,.285)],-2.33)
    for i in range(5):
        box("Intercooler horizontal fins","gunmetal",(0,.304+i*.034,-2.334),(1.04,.008,.006))
    horizontal_blade("Aero front splitter","carbon",[(-.902,-2.20,-2.1,.197),(-.78,-2.34,-2.14,.183),(0,-2.385,-2.16,.168),(.78,-2.34,-2.14,.183),(.902,-2.20,-2.1,.197)])
    for s in (-1,1):
        # Light clusters follow the hood corner; backplate, two projector lenses and white DRL.
        pts=[(.265,.589),(.47,.627),(.81,.637),(.83,.564),(.65,.539),(.36,.54)]
        z=-2.325
        patch("Headlamp dark housing","gunmetal",[(s*x,y) for x,y in pts],z)
        for x,r in [(.526,.029),(.707,.031)]:
            axle_surface("Headlight projector","head",[(0,r+.004),(-.009,r),(-.023,.008),(-.024,.001)],"z",(s*x,.582,z),count=20)
        for a,b in [((.327,.597),(.497,.619)),((.497,.619),(.802,.619)),((.802,.619),(.792,.576))]:
            strut("LED running light","head",(s*a[0],a[1],z-.008),(s*b[0],b[1],z-.008),.008,segments=8)
        for zz in [-1.25,-1.155,-1.06]:
            x,y,_=top(zz,s*.45)
            strut("Vented hood louvre","gunmetal",(x-.064,y+.007,zz),(x+.064,y+.007,zz),.007,segments=6)

def wheel():
    group="wheel"
    # Half-millimetre bead details and a rounded tyre section.
    axle_surface("Performance radial tyre","rubber",[
        (-.129,.232),(-.147,.245),(-.150,.276),(-.146,.309),(-.131,.332),(-.109,.344),(-.086,.346),
        (-.076,.343),(-.070,.346),(-.032,.346),(-.027,.342),(-.021,.346),(.021,.346),(.027,.342),
        (.032,.346),(.070,.346),(.076,.343),(.086,.346),(.109,.344),(.131,.332),(.146,.309),(.15,.276),(.147,.245),(.129,.232)
    ],"x",group=group,count=48)
    axle_surface("Machined alloy rim","wheelAlloy",[(-.116,.231),(.131,.231),(.143,.239),(.148,.244),(.149,.251),(.141,.253),(.127,.248)],"x",group=group)
    axle_surface("Sidewall moulding","carbon",[(.146,.276),(.151,.279),(.148,.282)],"x",group=group)
    axle_surface("Wheel barrel","gunmetal",[(-.112,.222),(.126,.222),(.14,.231)],"x",group=group)
    axle_surface("Vented brake disc","bright",[(.077,.046),(.077,.19),(.069,.202),(.057,.202),(.054,.049)],"x",group=group)
    axle_surface("Disc bell","gunmetal",[(.089,.024),(.089,.092),(.077,.099)],"x",group=group)
    for i in range(10):
        u=i*TAU/10
        # A sculpted, swept double-spoke wheel, machined polished front face.
        def pt(radius,offset,depth):
            return depth,radius*cos(u)-offset*sin(u),radius*sin(u)+offset*cos(u)
        outline=[(.052,-.019,.131),(.105,-.014,.123),(.226,.012,.141),(.237,.023,.141),(.235,.037,.141),(.12,.014,.125),(.055,.02,.13)]
        topface=[pt(*p) for p in outline]
        underside=[(x-.022,y,z) for x,y,z in topface]
        surface_polygon("Forged spoke","wheelAlloy",topface,(1,0,0),group)
        grid("Spoke bevel","gunmetal",[topface+[topface[0]],underside+[underside[0]]],None,group,False)
        for d in (.127,.161,.184):
            u2=u+d*2
            axis=(.079,d*cos(u2),d*sin(u2))
            axle_surface("Drilled brake rotor","gunmetal",[(.001,.001),(.001,.0045)],"x",axis,group,count=7)
    axle_surface("Centre cap","gunmetal",[(.14,.002),(.14,.041),(.135,.048),(.125,.052)],"x",group=group,count=24)
    for i in range(5):
        u=i*TAU/5
        axle_surface("Hex lug","bright",[(.141,.001),(.141,.009),(.131,.011)],"x",(.0,.057*cos(u),.057*sin(u)),group,count=6)
    box("Four-piston fixed caliper","redLens",(.06,.103,.136),(.044,.115,.063),"caliper")

def distant_wheel():
    # Dedicated racing AI wheel mesh. Preserve the rim/tyre silhouette at road distance.
    g="wheelLow"
    axle_surface("LOD tyre","rubber",[(-.135,.239),(-.147,.294),(-.132,.335),(-.10,.346),(.10,.346),(.132,.335),(.147,.294),(.135,.239)],"x",group=g,count=24)
    axle_surface("LOD rim","wheelAlloy",[(.118,.220),(.145,.237),(.144,.250),(.133,.252)],"x",group=g,count=24)
    axle_surface("LOD rotor","gunmetal",[(.082,.001),(.082,.195)],"x",group=g,count=20)
    for j in range(8):
        u=j*TAU/8
        def point(r,t,x): return (x,r*cos(u)-t*sin(u),r*sin(u)+t*cos(u))
        surface_polygon("LOD forged spoke","wheelAlloy",[point(.04,-.018,.128),point(.234,.012,.138),point(.232,.039,.138),point(.04,.026,.128)],(1,0,0),g)
    axle_surface("LOD centre cap","bright",[(.135,.001),(.135,.051)],"x",group=g,count=12)

def track_kit():
    # The GT-R exchanges the body-coloured lip spoiler for a raised carbon airfoil.
    start=len(pieces)
    horizontal_blade("GT-R carbon airfoil","carbon",[(-1.05,1.86,2.13,1.173),(-.93,1.80,2.128,1.165),(0,1.846,2.102,1.139),(.93,1.80,2.128,1.165),(1.05,1.86,2.13,1.173)])
    for s in (-1,1):
        side=[(s*1.052,1.128,1.79),(s*1.052,1.235,1.835),(s*1.052,1.259,2.163),(s*1.052,1.12,2.118)]
        surface_polygon("GT-R wing endplate","carbon",side,(s,0,0))
        for a,b in zip(side,side[1:]+side[:1]):
            strut("GT-R endplate edge","gunmetal",a,b,.004,segments=5)
        for x in [.49,.515]:
            surface_polygon("GT-R wing mount","gunmetal",[(s*x,.868,1.839),(s*x,.884,1.968),(s*x,1.146,2.052),(s*x,1.158,1.947)],(s,0,0))
        for z in [-1.99,-1.88]:
            surface_polygon("GT-R dive plane","carbon",[(s*.907,.438,z),(s*.992,.46,z+.19),(s*.994,.494,z+.235),(s*.933,.48,z+.211)],(0,1,0))
        strut("GT-R splitter tether","bright",(s*.65,.195,-2.303),(s*.72,.37,-2.231),.008)
    for i in range(start,len(pieces)):
        name,_,mat,v,f,smooth=pieces[i]
        pieces[i]=(name,"trackKit",mat,v,f,smooth)
    for i,(name,grp,mat,v,f,smooth) in enumerate(pieces[:start]):
        if name.startswith("Rear deck spoiler") or name=="Spoiler mounting bracket":
            pieces[i]=(name,"streetKit",mat,v,f,smooth)


details = {"Door shut line","Door handle highlight","Hood shut line","Glass weatherstrip","Plate stamped numeral","Plate registration detail","Diffuser strake","Akari crest inlay","Internal lamp optic","Intercooler horizontal fins","Vented hood louvre","Drilled brake rotor","Hex lug","Sidewall moulding","GT-R endplate edge","GT-R splitter tether"}

def build_packed(filename="car-data.js", generator="model_coupe.py"):
    bins=defaultdict(lambda:[[],[],{}])
    for name,group,mat,verts,faces,smooth in pieces:
        points,indices,seen=bins[(group,mat,int(name in details))]
        # Compute the normals of the faces at their actual fitted points.
        def facenormal(face):
            # Newell normal remains stable on the end of a turned surface.
            n=[0.,0.,0.]
            for a,b in zip(face,face[1:]+face[:1]):
                v,w=verts[a],verts[b]
                n[0]+=(v[1]-w[1])*(v[2]+w[2])
                n[1]+=(v[2]-w[2])*(v[0]+w[0])
                n[2]+=(v[0]-w[0])*(v[1]+w[1])
            return n
        normals=[facenormal(f) for f in faces]
        averages=[[0.,0.,0.] for _ in verts]
        if smooth:
            for face,n in zip(faces,normals):
                for i in face:
                    for k in range(3): averages[i][k]+=n[k]
        for face,n in zip(faces,normals):
            faceidx=[]
            for i in face:
                p=verts[i]; normal=unit(averages[i] if smooth else n)
                vert=tuple(round(t*8192) for t in p)+tuple(round(t*127) for t in normal)
                if vert not in seen: seen[vert]=len(points); points.append(vert)
                faceidx.append(seen[vert])
            for k in range(1,len(faceidx)-1): indices.extend([faceidx[0],faceidx[k],faceidx[k+1]])
    raw=bytearray()
    manifest=[]
    for (group,material,detail),(v,idx,_) in bins.items():
        start=len(raw)
        for vert in v: raw.extend(pack("<hhhbbb",*vert))
        for i in idx: raw.extend(pack("<H",i))
        manifest.append([group,material,detail,start,len(v),len(idx)])
    out=ROOT/"src"/filename
    with out.open("w") as f:
        f.write(f"// Generated by art/{generator}. Geometry is expressed in metres.\n")
        f.write("export const finishes = "+json.dumps(materials,separators=(",",":"))+";\n")
        f.write("export const batches = "+json.dumps(manifest,separators=(",",":"))+";\n")
        f.write("export const packed = '"+base64.b64encode(raw).decode()+"';\n")
    print(f"Car mesh: {sum(len(b[0]) for b in bins.values()):,} packed vertices, {sum(len(b[1])//3 for b in bins.values()):,} triangles, {len(raw):,} bytes.")

def make_blend(filename="akari-gt.blend"):
    import bpy
    from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.unit_settings.system="METRIC"
    def srgb(s):
        return tuple((c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for c in [int(s[i:i+2],16)/255 for i in (0,2,4)])
    mats={}
    for name,(rgb,metal,rough,emission) in materials.items():
        m=bpy.data.materials.new(name)
        color=(*srgb(rgb),1)
        m.diffuse_color=color
        m.use_nodes=True
        bs=m.node_tree.nodes.get("Principled BSDF")
        bs.inputs["Base Color"].default_value=color
        bs.inputs["Metallic"].default_value=metal
        bs.inputs["Roughness"].default_value=rough
        if name=="paint":
            bs.inputs["Coat Weight"].default_value=1
            bs.inputs["Coat Roughness"].default_value=.09
            bs.inputs["Metallic"].default_value=.73
        if name in ("glass","rearGlass"):
            bs.inputs["Transmission Weight"].default_value=.68
            bs.inputs["IOR"].default_value=1.50
            bs.inputs["Alpha"].default_value=.65
            m.diffuse_color=(*srgb(rgb),.65)
        bs.inputs["Emission Color"].default_value=color
        bs.inputs["Emission Strength"].default_value=emission
        if name in ("paint","glass","rearGlass"):
            # Local metric-space beads alter only the clear layer. Their height is
            # less than a millimetre, so the underlying silhouette stays smooth.
            nodes,links=m.node_tree.nodes,m.node_tree.links
            tex=nodes.new("ShaderNodeTexCoord")
            voronoi=nodes.new("ShaderNodeTexVoronoi")
            voronoi.inputs["Scale"].default_value=105.
            links.new(tex.outputs["Object"],voronoi.inputs["Vector"])
            ramp=nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].color=(1,1,1,1)
            ramp.color_ramp.elements[1].position=.26
            ramp.color_ramp.elements[1].color=(0,0,0,1)
            links.new(voronoi.outputs["Distance"],ramp.inputs["Fac"])
            bump=nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value=.12
            bump.inputs["Distance"].default_value=.00064
            links.new(ramp.outputs["Color"],bump.inputs["Height"])
            links.new(bump.outputs["Normal"],bs.inputs["Coat Normal"] if name=="paint" else bs.inputs["Normal"])
            if name=="rearGlass":
                # UV-free printed copper traces follow the backlight's longitudinal axis.
                xyz=nodes.new("ShaderNodeSeparateXYZ")
                links.new(tex.outputs["Generated"],xyz.inputs["Vector"])
                mult=nodes.new("ShaderNodeMath"); mult.operation="MULTIPLY"
                mult.inputs[1].default_value=TAU*11.2
                links.new(xyz.outputs["Y"],mult.inputs[0])
                wave=nodes.new("ShaderNodeMath"); wave.operation="COSINE"
                links.new(mult.outputs[0],wave.inputs[0])
                threshold=nodes.new("ShaderNodeMath"); threshold.operation="GREATER_THAN"
                threshold.inputs[1].default_value=.995
                links.new(wave.outputs[0],threshold.inputs[0])
                tint=nodes.new("ShaderNodeMixRGB")
                tint.inputs[1].default_value=color
                tint.inputs[2].default_value=(*srgb("786653"),1)
                links.new(threshold.outputs[0],tint.inputs[0])
                links.new(tint.outputs[0],bs.inputs["Base Color"])
        mats[name]=m
    collections={}
    for name in sorted({group for _,group,*_ in pieces} - {"wheel","caliper","wheelLow"} | {"wheels"}):
        col=bpy.data.collections.new(name)
        scene.collection.children.link(col)
        collections[name]=col
    # Keep both manufactured kits available for editing. The GT is the visible default.
    if "trackKit" in collections:
        collections["trackKit"].hide_render=True
        collections["trackKit"].hide_viewport=True
    groups=defaultdict(lambda:[[],[],[]])
    for name,g,material,v,faces,smooth in pieces:
        if g=="wheelLow": continue
        coords,polys,smoothing=groups[(g,name,material)]
        base=len(coords)
        coords.extend((x,-z,y) for x,y,z in v)
        polys.extend(tuple(i+base for i in f) for f in faces)
        smoothing.extend([smooth]*len(faces))
    for (g,name,material),(coords,faces,smooth) in groups.items():
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata(coords,[],faces); mesh.materials.append(mats[material]); mesh.update()
        for p,flag in zip(mesh.polygons,smooth): p.use_smooth=flag
        if g in ["wheel","caliper"]:
            for z in AXLES:
                for sign in (-1,1):
                    obj=bpy.data.objects.new(name,mesh)
                    collections["wheels"].objects.link(obj)
                    obj.location=(sign*.853,-z,HUB_Y)
                    if sign==-1: obj.rotation_euler.z=math.pi
        else:
            obj=bpy.data.objects.new(name,mesh); collections[g].objects.link(obj)
    # A studio camera and lights make the editable scene directly renderable.
    studio=bpy.data.collections.new("Studio")
    scene.collection.children.link(studio)
    cam=bpy.data.cameras.new("Rear three-quarter")
    camera=bpy.data.objects.new("Rear three-quarter",cam)
    studio.objects.link(camera); scene.camera=camera
    camera.location=(5.5,-7.5,3.2)
    camera.rotation_euler=(Vector((0,0,.63))-camera.location).to_track_quat("-Z","Y").to_euler()
    cam.lens=56
    for name,loc,color,energy,size in [
        ("Large front softbox",(3,1,6),(.72,.87,1),1050,5),
        ("Rear rim",(-3,-3,3),(1,.65,.44),850,3),
        ("Overhead",(-2,3,5),(.70,.81,1),1200,5),
        ("Tail fill",(1,-5,2),(1,.89,.77),420,3),
    ]:
        lamp=bpy.data.lights.new(name,"AREA"); obj=bpy.data.objects.new(name,lamp); studio.objects.link(obj)
        obj.location=loc; obj.rotation_euler=(Vector((0,0,.6))-obj.location).to_track_quat("-Z","Y").to_euler()
        lamp.shape="DISK"; lamp.size=size; lamp.energy=energy; lamp.color=color
    scene.world=bpy.data.worlds.new("Overcast blue")
    scene.world.color=(.16,.2,.26)
    scene.render.engine="CYCLES"; scene.cycles.samples=12
    scene.render.resolution_x=1200; scene.render.resolution_y=750; scene.render.resolution_percentage=100
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"art"/filename),compress=True)
    print(f"Blender scene verified: {len(scene.objects)} editable objects.")
    import os
    if "AKARI_PREVIEW" in os.environ:
        scene.render.resolution_percentage=65
        scene.render.filepath=os.environ["AKARI_PREVIEW"]
        bpy.ops.render.render(write_still=True)

if __name__=="__main__":
    body()
    cabin()
    interior()
    rear()
    front()
    wheel()
    distant_wheel()
    track_kit()
    build_packed()
    try: import bpy
    except ModuleNotFoundError: pass
    else: make_blend()
