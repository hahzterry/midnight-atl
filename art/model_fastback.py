"""Original Hikari RS body, cabin, lighting and wheel tooling.

Run blender -b -P art/model_fastback.py to regenerate both the browser mesh
and an editable, lit Blender scene. Plain Python regenerates just the mesh.
Dimensions in metres. The model faces -Z, with +Y up before Blender export.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from model_coupe import (
    AXLES, HUB_Y, TAU, DIGITS, arch, axle_surface, box, build_packed, cos,
    details, distant_wheel, flare, grid, horizontal_blade, interior, interpolate,
    lerp, make_blend, materials, pieces, sin, strut, surface_polygon, wheel,
)

# Stations along the longitudinal axis. The central crease drops between flared
# wheel haunches at the front, then sweeps over the rear-mounted engine.
WIDTH = [
    (-2.33,.658),(-2.28,.782),(-2.15,.924),(-1.91,.976),(-1.48,1.027),
    (-1.24,1.021),(-.93,.977),(-.56,.929),(.03,.926),(.42,.943),
    (.75,.990),(1.08,1.034),(1.36,1.05),(1.62,1.042),(1.91,1.001),
    (2.09,.977),(2.19,.938),(2.23,.864),
]
SPINE = [
    (-2.33,.485),(-2.20,.534),(-1.80,.591),(-1.22,.675),(-.89,.727),
    (-.61,.737),(-.3,.732),(.42,.744),(.90,.768),(1.28,.786),
    (1.60,.791),(1.78,.805),(2.06,.84),(2.20,.886),(2.23,.882),
]
SHOULDER = [
    (-2.33,.428),(-2.16,.544),(-1.90,.639),(-1.68,.743),(-1.37,.782),
    (-1.10,.738),(-.82,.659),(-.48,.642),(.15,.653),(.45,.676),
    (.79,.745),(1.04,.81),(1.33,.84),(1.6,.832),(1.97,.796),(2.23,.784),
]
def width(z):
    return interpolate(WIDTH,z)

def deck(z,u):
    h = interpolate(SPINE,z)
    edge = interpolate(SHOULDER,z)
    r = abs(u)
    crown = interpolate([(0,0),(.43,-.012),(.64,-.002),(.77,.011),(.87,.021),(.95,.008),(1,0)],r)
    raised = interpolate([(0,0),(.50,0),(.70,.32),(.82,.95),(.88,1),(.95,.65),(1,0)],r)
    blend = interpolate([(0,0),(.5,.01),(.72,.24),(.88,.58),(.96,.79),(1,1)],r)
    return (width(z)*u,lerp(h,edge,blend)+crown+flare(z)*raised*.101,z)

def flank(s,z,v):
    waist=max(0,1-(z/.92)**2)
    inset=interpolate([(0,0),(.06,-.004),(.22,.012),(.44,.035),(.69,.067),(.9,.051),(1,.02)],v)
    sculpt=waist*interpolate([(0,0),(.22,0),(.54,.055),(.72,.07),(1,.012)],v)
    return s*(width(z)-inset-sculpt),lerp(interpolate(SHOULDER,z),arch(z),v),z

def skin():
    stations={z for z,_ in WIDTH+SPINE+SHOULDER}
    for axle in AXLES:
        stations.update(axle+.39*cos(TAU*i/56) for i in range(29))
        stations.update([axle-.445,axle+.445])
    zs=sorted(stations|{-.79,-.72,-.66,-.1,.28,.56,.61,.71,.83,1.76,1.85,2.14})
    for s in [-1,1]:
        grid("Front clamshell and engine cover","paint",
             [[deck(z,s*u) for u in (0,.26,.43,.50,.58,.64,.70,.77,.82,.87,.905,.95,.98,1)] for z in zs],(0,1,0))
        grid("Sculpted bodyside","paint",
             [[flank(s,z,v) for v in (0,.06,.22,.44,.69,.9,1)] for z in zs],(s,0,0))
        for axle in AXLES:
            rows=[]
            wells=[]
            for i in range(35):
                t=TAU*i/68
                z=axle+.387*cos(t)
                y=HUB_Y+.387*sin(t)
                x=width(z)
                rows.append([(s*(x-.031),y,z),(s*(x-.008),y+.015,z),(s*(x-.004),y+.023,z),(s*(x-.012),y+.038,z)])
                wells.append([(s*(x-.027),y-.002,z),(s*.69,y-.002,z)])
            grid("Folded fender return","paint",rows,(s,.2,0))
            grid("Wheel arch liner","rubber",wells,lambda p:(0,HUB_Y-p[1],axle-p[2]))
        # Side intakes occupy the concave section between the door skin and rear wing.
        gap=[(.13,.282,.884),(.42,.483,.936),(.68,.627,.989),(.80,.657,1.006),
             (.72,.433,.958),(.60,.245,.945),(.25,.208,.914)]
        intake=[(s*x,y,z) for z,y,x in gap]
        surface_polygon("Deep engine intake","rubber",intake,(s,0,0))
        for a,b in zip(intake,intake[1:]+intake[:1]):
            strut("Air channel lip","carbon",a,b,.009,segments=6)
        for i in range(6):
            z=.444+.042*i
            x=.939+.008*i
            strut("Intake vane","gunmetal",(s*x,.278,z),(s*(x+.016),.388+.031*i,z+.023),.004,segments=5)
        grid("Side intake fin","paint",[
            [(s*.904,.225,.19),(s*.89,.216,.22),(s*.868,.239,.26)],
            [(s*.967,.335,.53),(s*.947,.312,.57),(s*.911,.326,.61)],
            [(s*1.007,.622,.78),(s*.998,.564,.795),(s*.951,.488,.81)],
        ],(s,.2,0))
        grid("Carbon aero rocker","carbon",[
            [(s*(w-.1),.175,z),(s*(w-.017),.147,z),(s*w,.159,z),(s*(w+.008),.194,z),(s*(w-.05),.23,z)]
            for z,w in [(-.92,.948),(-.84,.973),(-.35,.959),(.22,.961),(.66,.991),(.88,1.013),(.92,.996)]],(s,.15,0))
        # Door perimeter follows the varying flanks rather than a flat side plane.
        path=[(-.83,.04),(-.79,.24),(-.71,.62),(-.57,.85),(-.46,.9),(-.19,.93),(.031,.88),
              (.18,.74),(.28,.55),(.378,.24),(.398,.04)]
        edge=[]
        for z,v in path:
            x,y,_=flank(s,z,v)
            edge.append((x+s*.003,y,z))
        for a,b in zip(edge,edge[1:]):
            strut("Door shut line","gunmetal",a,b,.004,segments=5)
        strut("Flush electronic door release","carbon",(s*.934,.631,.14),(s*.94,.641,.28),.012,segments=7)
        for u in (.56,.59):
            points=[]
            for z in [-2.19,-2.08,-1.79,-1.5,-1.21,-1.11]:
                x,y,_=deck(z,s*(u+(z+2.19)*.061))
                points.append((x,y+.003,z))
            for a,b in zip(points,points[1:]):
                strut("Pressed bonnet scallop","carbon" if u==.56 else "paint",a,b,.004 if u==.56 else .008,segments=5)
    box("Flat composite floor","carbon",(0,.185,0),(1.52,.065,4.12))
    for z,d in [(zs[0],-1),(zs[-1],1)]:
        rows=[]
        for u in [-1,-.94,-.86,-.72,-.58,-.36,0,.36,.58,.72,.86,.94,1]:
            x,y,_=deck(z,u)
            rows.append([(x,y,z),(x,.69 if d>0 else .39,z+d*.007),(x*.993,.351,z+d*.013),
                         (x*.968,.236,z-d*.025),(x*.92,.167,z-d*.043)])
        grid("Rear bumper skin" if d>0 else "Nose stamping","paint",rows,(0,0,d))

def canopy():
    # z, belt width/height, rail width/height. The roof crown continues into the engine deck.
    sections=[
        (-1.24,.672,.681,.666,.697),(-1.146,.736,.699,.688,.745),(-.96,.777,.717,.672,.861),
        (-.62,.779,.719,.621,1.054),(-.416,.777,.715,.595,1.131),(-.322,.776,.718,.593,1.155),
        (-.18,.767,.721,.595,1.179),(.04,.756,.735,.596,1.183),(.28,.748,.75,.594,1.16),
        (.41,.736,.763,.586,1.129),(.60,.724,.777,.586,1.066),(.83,.72,.795,.597,.996),
        (1.04,.715,.821,.591,.943),(1.34,.698,.854,.587,.882),(1.54,.661,.837,.569,.837),
    ]
    def roof(st,u):
        z,bw,by,tw,ty=st
        return tw*u,ty+.036*(1-u*u),z
    def side(st,s,t):
        z,bw,by,tw,ty=st
        return s*(lerp(bw,tw,t)+.009*sin(t*TAU/2)),lerp(by,ty,t),z
    for i,(a,b) in enumerate(zip(sections,sections[1:])):
        windshield=1<=i<=4
        roof_mat="glass" if windshield else "carbon" if 5<=i<=8 else "glass" if 9<=i<=12 else "paint"
        grid("Panoramic windshield" if windshield else "Roof and engine glass",roof_mat,
             [[roof(st,u) for u in (-1,-.91,-.71,-.48,-.25,0,.25,.48,.71,.91,1)] for st in (a,b)],(0,1,0))
        for s in [-1,1]:
            side_mat="glass" if 2<=i<=9 else "paint"
            panel="Curved door glass" if side_mat=="glass" else "Flying buttress" if i>=10 else "Pillar skin"
            grid(panel,side_mat,[[side(st,s,t) for t in (0,.46,.9,1)] for st in (a,b)],(s,.2,0))
            strut("Metallic canopy rail","paint",roof(a,s),roof(b,s),.024 if i>=4 else .018)
            strut("Window seal","carbon",side(a,s,0),side(b,s,0),.011,segments=6)
    for s in (-1,1):
        for i,t in [(2,.015),(8,.025),(10,.035)]:
            strut("Door glass upright","carbon",side(sections[i],s,0),side(sections[i],s,1),t)
        strut("Mirror bracket","carbon",(s*.755,.791,-.738),(s*.94,.828,-.767),.023)
        shell=[]
        for z,x0,x1 in [(-.858,.976,1.002),(-.825,.922,1.052),(-.739,.924,1.093),(-.70,.941,1.074)]:
            shell.append([(s*x,y,z) for x,y in [(x0,.814),(x0,.858),(x1-.007,.871),(x1,.836),(x1-.015,.819),(x0,.814)]])
        grid("Blade mirror","paint",shell,lambda p:(s*.3,p[1]-.837,0))
        surface_polygon("Mirror silver","bright",shell[-1][:-1],(0,0,1))
    # The forward-shifted, lowered seating position clears the tight roof arch.
    start=len(pieces)
    interior()
    cabin=pieces[start:]
    del pieces[start:]
    for name,g,mat,verts,faces,smooth in cabin:
        if name in {"Rear seat seam","Sun visor"}:
            continue
        verts=[(x*.944,.725+(y-.84)*.941,z-.18) for x,y,z in verts]
        pieces.append((name,g,mat,verts,faces,smooth))
    box("Firewall","suede",(0,.839,.45),(1.22,.20,.038))
    for s in [-1,1]:
        # Cast covers and intake runners under the sloping rear window.
        box("Power unit cam cover","gunmetal",(s*.256,.842,.898),(.369,.082,.688))
        for i in range(5):
            z=.635+.125*i
            strut("Inlet runner","bright",(s*.062,.873,z),(s*.39,.884,z+.038),.025)
        box("Cam cover inlay","redLens",(s*.377,.89,.88),(.042,.018,.535))
    for i in range(6):
        z=1.5+i*.066
        x,y,_=deck(z,.45)
        horizontal_blade("Rear deck heat extractor","carbon",[
            (-.555,z,z+.052,y+.03),(-.468,z-.021,z+.045,y+.029),
            (0,z-.032,z+.037,y+.031),(.468,z-.021,z+.045,y+.029),(.555,z,z+.052,y+.03)])

def rear_fascia():
    def panel(name,mat,points,z):
        surface_polygon(name,mat,[(x,y,z) for x,y in points],(0,0,1))
    # The lip grows directly out of the deck. Its tips run into the outer quarter.
    rows=[]
    for u in [-1,-.94,-.78,-.55,-.3,0,.3,.55,.78,.94,1]:
        x,y,z=deck(2.20,u)
        rise=.05*(1-.69*abs(u)**3)
        rows.append([(x,y-.02,2.09),(x,y+.002,2.20),(x*.991,y+rise,2.248),
                     (x*.99,y+rise-.027,2.261),(x*.96,y-.036,2.224)])
    grid("Integral ducktail","paint",rows,(0,1,.4))
    panel("Full width rear reveal","carbon",[
        (-.873,.768),(-.795,.817),(-.34,.823),(0,.806),(.34,.823),(.795,.817),
        (.873,.768),(.84,.562),(.61,.527),(-.61,.527),(-.84,.562)],2.254)
    panel("Black vent panel","rubber",[(-.818,.648),(.818,.648),(.731,.556),(-.731,.556)],2.257)
    for i in range(-20,21):
        x=i*.037
        strut("Air outlet grille","gunmetal",(x,.557,2.259),(x+.018,.647,2.259),.004,segments=5)
    for s in (-1,1):
        # Two chamfered red blades taper towards the centre. Secondary segments
        # give the light a physical structure seen at a distance in chase view.
        def strip(name,mat,points,half,z):
            grid(name,mat,[[(s*x,y-half,z),(s*x,y+half,z)] for x,y in points],(0,0,1),smooth=False)
        path=[(.0,.743),(.299,.743),(.554,.768),(.767,.768),(.828,.742)]
        strip("Smoked LED carrier","redLens",path,.028,2.264)
        strip("Continuous rear light blade","stop",path,.013,2.271)
        strip("Red light core","hotLED",path,.004,2.274)
        strip("Boomerang return","stop",[(.828,.742),(.79,.697),(.628,.697),(.583,.706)],.009,2.271)
        for i in range(5):
            x=.425+i*.053
            strip("Segmented brake LED","stop",[(x,.718+i*.003),(x+.033,.722+i*.003)],.009,2.273)
        box("Reverse strip","reverse",(s*.257,.675,2.268),(.115,.012,.01))
        reflector=[(.721,.447),(.831,.456),(.866,.495),(.842,.42),(.723,.427)]
        panel("Side reflex strip","redLens",[(s*x,y) for x,y in reflector],2.249)
        panel("Diffuser shoulder","carbon",[(s*x,y) for x,y in [(.338,.342),(.602,.416),(.876,.454),(.831,.252),(.615,.156),(.285,.152)]],2.256)
        # Twin central exhausts sit within the recessed diffuser rather than the outer wings.
        c=(s*.121,.277,2.244)
        axle_surface("Titanium exhaust surround","bright",[(-.05,.082),(.064,.078),(.075,.074),(.075,.061),(.009,.058)],"z",c,count=32)
        axle_surface("Exhaust bore","rubber",[(.012,.001),(.012,.064)],"z",c,count=28)
        for x in (.30,.46,.60,.747):
            surface_polygon("Diffuser strake","carbon",[(s*x,.322,1.86),(s*x,.322,2.269),(s*x,.138,2.317),(s*x,.154,1.893)],(s,0,0))
    panel("Ground effect diffuser","rubber",[(-.819,.306),(-.31,.374),(.31,.374),(.819,.306),(.738,.178),(.5,.131),(-.5,.131),(-.738,.178)],2.251)
    box("Plate bezel","rubber",(0,.466,2.252),(.405,.181,.018))
    box("Plate face","plate",(0,.466,2.267),(.337,.151,.013))
    for digit,x in zip("30-71",[-.107,-.052,0,.053,.108]):
        for i,pixel in enumerate(DIGITS[digit]):
            if pixel=="1":
                box("Plate stamped numeral","ink",(x+(i%3-1)*.011,.454+(2-i//3)*.013,2.276),(.0115,.0135,.002))
    for i in range(4):
        box("Plate registration detail","ink",(-.062+i*.033,.515,2.276),(.021,.005,.002))
        box("Plate registration detail","ink",(-.066+i*.033,.506,2.276),(.005,.019,.002))
    for x in [-.065,0,.065]:
        strut("Hikari crest","bright",(x-.011,.639,2.272),(x+.011,.675,2.272),.005,segments=6)
    for s in [-1,1]:
        strut("Hikari crest crossbar","bright",(s*.01,.657,2.272),(s*.063,.657,2.272),.004,segments=6)

def front_fascia():
    horizontal_blade("Floating carbon splitter","carbon",[
        (-.968,-2.026,-1.87,.167),(-.93,-2.219,-2.055,.163),(-.678,-2.365,-2.268,.145),
        (0,-2.394,-2.287,.135),(.678,-2.365,-2.268,.145),(.93,-2.219,-2.055,.163),(.968,-2.026,-1.87,.167)])
    for s in (-1,1):
        intake=[(.025,.351),(.296,.395),(.593,.379),(.475,.213),(.04,.193)]
        surface_polygon("Side radiator mouth","rubber",[(s*x,y,-2.352) for x,y in intake],(0,0,-1))
        for i in range(3):
            strut("Air guide","gunmetal",(s*.062,.225+i*.048,-2.355),(s*(.454+i*.026),.251+i*.046,-2.355),.007,segments=6)
        # Thin, angular projector headlamps swept back over the front wheel arches.
        lamp_rows=[]
        for z,u0,u1 in [(-2.278,.566,.90),(-2.196,.605,.956),(-2.062,.706,.965),(-1.942,.875,.949)]:
            row=[]
            for u in [u0,lerp(u0,u1,.37),lerp(u0,u1,.72),u1]:
                x,y,_=deck(z,s*u)
                row.append((x,y+.012,z))
            lamp_rows.append(row)
        grid("Swept front light housing","rubber",lamp_rows,(0,1,-.3))
        for a,b in zip(lamp_rows,lamp_rows[1:]):
            strut("Daylight blade","head",a[0],b[0],.012)
            strut("Outer light blade","head",a[-1],b[-1],.007)
        for a,b in zip(lamp_rows[0],lamp_rows[0][1:]):
            strut("Daylight blade","head",a,b,.012)
        for i in (1,2):
            a=lamp_rows[1][i]
            strut("LED projector","head",a,(a[0]+s*.034,a[1]+.011,a[2]+.037),.021)
        side=[(.65,.209,-2.302),(.841,.27,-2.245),(.899,.475,-2.174),(.754,.398,-2.291)]
        surface_polygon("Wing intake","carbon",[(s*x,y,z) for x,y,z in side],(s,0,-1))

def forged_wheels():
    wheel()
    pieces[:]=[p for p in pieces if p[0] not in {"Forged spoke","Spoke bevel","Hex lug","Centre cap"}]
    for i in range(5):
        u=TAU*i/5
        def point(radius,offset,x):
            return x,radius*cos(u)-offset*sin(u),radius*sin(u)+offset*cos(u)
        for side in (-1,1):
            section=[(.036,.0,.143),(.102,.004,.117),(.221,.054,.142),(.239,.071,.144),(.230,.094,.14),(.113,.038,.116),(.046,.027,.141)]
            face=[point(r,t*side,x) for r,t,x in section]
            back=[(x-.026,y,z) for x,y,z in face]
            surface_polygon("Split forged spoke","bronze",face,(1,0,0),"wheel")
            grid("Spoke bevel","gunmetal",[face+[face[0]],back+[back[0]]],None,"wheel",False)
        axle_surface("Recessed wheel lug","bright",[(.142,.001),(.142,.008),(.133,.01)],"x",(.0,.060*cos(u),.060*sin(u)),"wheel",count=6)
    axle_surface("Anodised centre lock","gunmetal",[(.151,.001),(.151,.041),(.143,.047),(.134,.053)],"x",group="wheel",count=24)
    axle_surface("Centre lock surround","bronze",[(.149,.037),(.154,.040),(.154,.044),(.146,.046)],"x",group="wheel",count=24)
    distant_wheel()

if __name__=="__main__":
    materials["paint"]=("c74926",.72,.22,0)
    materials["bronze"]=("bb9568",.87,.27,0)
    materials["hotLED"]=("ff7751",.03,.19,3.1)
    details.update({"Segmented brake LED","Air outlet grille","Hikari crest crossbar","Recessed wheel lug","Centre lock surround"})
    skin()
    canopy()
    rear_fascia()
    front_fascia()
    forged_wheels()
    build_packed("fastback-data.js","model_fastback.py")
    try:
        import bpy
    except ModuleNotFoundError:
        pass
    else:
        make_blend("hikari-rs.blend")
