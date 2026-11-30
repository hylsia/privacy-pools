from pathlib import Path
from html import escape
import math
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
W, H = 2800, 2080
BG, INK, MUTED = '#FAFAF7', '#202C34', '#66717A'
BLUE, GOLD, BORDER = '#41657A', '#9B773B', '#CFD5D7'
im = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(im)
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">', f'<rect width="{W}" height="{H}" fill="{BG}"/>']

def font(size, style='regular'):
    paths = {'regular':'/System/Library/Fonts/Supplemental/Arial.ttf', 'bold':'/System/Library/Fonts/Supplemental/Arial Bold.ttf', 'serif':'/System/Library/Fonts/Supplemental/Georgia.ttf', 'mono':'/System/Library/Fonts/Menlo.ttc'}
    return ImageFont.truetype(paths[style], size)

def text(x,y,s,size=30,color=INK,style='regular',anchor='left'):
    f=font(size,style)
    width=d.textlength(s,font=f)
    if anchor=='middle': x-=width/2
    if anchor=='right': x-=width
    d.text((x,y),s,font=f,fill=color,anchor='lt')
    family={'regular':'Arial, sans-serif','bold':'Arial, sans-serif','serif':'Georgia, serif','mono':'Menlo, monospace'}[style]
    weight='700' if style=='bold' else '400'
    svg.append(f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{color}" dominant-baseline="text-before-edge">{escape(s)}</text>')

def rect(x,y,w,h,fill='#FFFFFF',stroke=BORDER,r=10,width=2):
    d.rounded_rectangle((x,y,x+w,y+h),radius=r,fill=fill,outline=stroke,width=width)
    svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"/>')

def line(points,color=BLUE,width=3,dash=False,arrow=False):
    if dash:
        for (x1,y1),(x2,y2) in zip(points,points[1:]):
            length=math.hypot(x2-x1,y2-y1)
            for step in range(0,int(length),21):
                end=min(step+11,length)
                d.line((x1+(x2-x1)*step/length,y1+(y2-y1)*step/length,x1+(x2-x1)*end/length,y1+(y2-y1)*end/length),fill=color,width=width)
    else: d.line(points,fill=color,width=width,joint='curve')
    coords=' '.join(f'{x},{y}' for x,y in points)
    dashattr=' stroke-dasharray="11 10"' if dash else ''
    svg.append(f'<polyline points="{coords}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round"{dashattr}/>')
    if arrow:
        x,y=points[-1]; px,py=points[-2]
        angle=math.atan2(y-py,x-px)
        a=[(x,y),(x-17*math.cos(angle-.45),y-17*math.sin(angle-.45)),(x-17*math.cos(angle+.45),y-17*math.sin(angle+.45))]
        d.polygon(a,fill=color)
        svg.append(f'<polygon points="{" ".join(f"{xx},{yy}" for xx,yy in a)}" fill="{color}"/>')

def tag(x,y,label,kind):
    palette={'local':('#EBF1EE','#476855'),'chain':('#EAF0F5',BLUE),'service':('#F5EFE4',GOLD)}
    bg,fg=palette[kind]
    width=int(d.textlength(label,font=font(23,'bold')))+32
    rect(x,y,width,40,bg,bg,5,1)
    text(x+16,y+8,label,23,fg,'bold')

def card(x,y,num,title,role,kind):
    rect(x,y,740,430)
    text(x+30,y+28,num,36,BLUE,'mono')
    text(x+102,y+29,title,36,INK,'bold')
    tag(x+30,y+91,role,kind)
    line([(x+30,y+154),(x+710,y+154)],BORDER,2)

def body(x,y,lines,size=29,gap=46):
    for i,s in enumerate(lines): text(x,y+i*gap,s,size)

# Editorial figure header.
text(100,62,'HYLSIA  /  PROTOCOL RESEARCH',26,BLUE,'bold')
text(100,122,'How HYLSIA works',78,INK,'serif')
text(100,227,'Native ETH privacy pool · Robinhood Chain Testnet · Chain ID 46630',32,MUTED)
text(2700,80,'FIGURE 01',25,MUTED,'mono','right')
text(2700,124,'IMPLEMENTATION OVERVIEW',23,MUTED,'regular','right')
line([(100,303),(2700,303)],BORDER,2)

# Legend identifies execution domains without suggesting that all metadata is private.
tag(100,337,'LOCAL COMPUTATION','local')
tag(440,337,'OFFCHAIN SERVICE','service')
tag(770,337,'ONCHAIN CONTRACT','chain')
line([(1300,357),(1380,357)],GOLD,4,arrow=True)
text(1395,344,'ETH transfer',25,MUTED)
line([(1820,357),(1900,357)],BLUE,3,arrow=True)
text(1915,344,'Protocol flow',25,MUTED)
line([(2200,357),(2280,357)],BLUE,3,True,True)
text(2295,344,'Data sync / alternate path',25,MUTED)

x1,x2,x3=100,1030,1960
top,bottom=430,1090
card(x1,top,'01','Prepare a note','USER DEVICE · VAULT','local')
body(x1+30,top+184,['Derive private nullifier n and secret s.','Compute the deposit precommitment.'])
rect(x1+30,top+290,680,65,'#F4F6F4','#E4E8E5',6,1)
text(x1+50,top+309,'p = Poseidon(n, s)',31,INK,'mono')
text(x1+30,top+383,'Note secrets remain on the user device.',27,MUTED)

card(x2,top,'02','Deposit ETH','ONCHAIN · PRIVACYPOOL','chain')
body(x2+30,top+181,['Wallet sends ETH + precommitment p.','Contract assigns deposit label L.'])
rect(x2+30,top+286,680,65,'#F0F4F7','#E0E7EC',6,1)
text(x2+50,top+307,'c = Poseidon(value, L, p)',28,INK,'mono')
text(x2+30,top+379,'Insert c into the state Merkle tree.',29)

card(x3,top,'03','Publish an association set','OFFCHAIN · ASP PUBLISHER','service')
body(x3+30,top+180,['Observe public deposit events.','Default eligibility delay: 1 hour.','Apply the exclusion policy.','Publish an ASP root to PrivacyPool.'],29,45)
text(x3+30,top+383,'Eligibility is followed by published inclusion.',26,MUTED)

# Main left-to-right deposit path.
line([(840,650),(1030,650)],GOLD,4,arrow=True)
text(935,587,'deposit(p)',23,GOLD,'mono','middle')
text(935,620,'+ ETH',23,GOLD,'bold','middle')
line([(1770,650),(1960,650)],BLUE,3,True,True)
text(1865,588,'Observe',23,MUTED,anchor='middle')
text(1865,619,'events',23,MUTED,anchor='middle')

# Explicit synchronization inputs to the local prover.
line([(1400,860),(1400,976),(2100,976),(2100,1090)],BLUE,3,True,True)
text(1660,935,'State tree + public events',26,BLUE,anchor='middle')
line([(2480,860),(2480,1090)],BLUE,3,True,True)
text(2450,930,'ASP root',26,BLUE,anchor='right')
text(2450,968,'+ labels',26,BLUE,anchor='right')
text(100,914,'WITHDRAWAL PREPARATION',24,MUTED,'bold')
text(100,954,'Reconstruct and check Merkle paths locally.',28,MUTED)

# Second row runs right-to-left, numbered to make the reading order explicit.
card(x3,bottom,'04','Generate a withdrawal proof','USER DEVICE · GROTH16','local')
body(x3+30,bottom+180,['Prove ownership of the unspent note.','Prove note + deposit-label membership.','Conserve value; derive fresh change.','Bind recipient, relayer, fee, deadline + scope.'],28,45)
text(x3+30,bottom+383,'Private witness: note secrets + Merkle paths.',26,MUTED)

card(x2,bottom,'05','Submit the transaction','OFFCHAIN · OPTIONAL RELAYER','service')
body(x2+30,bottom+183,['Receive proof + public parameters.','Submit withdraw(...) to the pool.','Receive the agreed fee from the pool.'],29,49)
text(x2+30,bottom+383,'Alternative: the user wallet pays gas.',28,MUTED)

card(x1,bottom,'06','Verify and settle','ONCHAIN · POOL + WITHDRAWVERIFIER','chain')
body(x1+30,bottom+177,['Check roots, context and deadline.','Check nullifier; verify the Groth16 proof.','Mark spent; insert change commitment.'],28,45)
line([(x1+30,bottom+322),(x1+710,bottom+322)],BORDER,2)
text(x1+30,bottom+344,'Recipient: amount − fee  |  Relayer: fee',28,GOLD,'bold')
text(x1+30,bottom+389,'Change commitment → pool state tree',27,BLUE)

line([(1960,1310),(1770,1310)],BLUE,3,arrow=True)
text(1865,1248,'Proof +',23,BLUE,anchor='middle')
text(1865,1280,'signals',23,BLUE,anchor='middle')
line([(1030,1310),(840,1310)],BLUE,3,arrow=True)
text(935,1248,'withdraw',23,BLUE,'mono','middle')
text(935,1280,'(...)',23,BLUE,'mono','middle')

# Optional submission bypass, using its own isolated connector below the cards.
line([(2330,1520),(2330,1615),(470,1615),(470,1520)],BLUE,3,True,True)
rect(1050,1588,710,54,BG,BG,0,1)
text(1405,1601,'Optional direct submission · wallet pays gas',26,BLUE,anchor='middle')

# Public exit is deliberately separated from the private-withdrawal protocol.
rect(100,1710,2600,184,'#F3F1EA','#D6D0C1',8,2)
text(130,1735,'ALTERNATIVE PATH  /  PUBLIC EXIT (RAGEQUIT)',26,GOLD,'bold')
text(130,1790,'Original depositor + ownership proof',29,INK,'bold')
line([(770,1808),(920,1808)],GOLD,3,arrow=True)
text(960,1790,'CommitmentVerifier',30,INK,'mono')
line([(1355,1808),(1515,1808)],GOLD,3,arrow=True)
text(1550,1790,'ETH returned to the original depositor',29,INK,'bold')
text(130,1848,'Requires a valid unspent note · no ASP approval · the deposit-to-exit link becomes public · subject to nullifier validity',27,MUTED)

# Research status and public-data limits, with no production-readiness claims.
text(100,1940,'TESTNET RESEARCH BUILD',24,BLUE,'bold')
text(550,1940,'Not independently audited · Development trusted setup · Known duplicate-note issue open (H-01)',25,MUTED)
text(100,1993,'Public amounts, timing and service metadata can reveal links. The proof does not explicitly identify the spent note.',26,MUTED)

svg.append('</svg>')
(OUT/'hylsia-how-it-works.svg').write_text('\n'.join(svg))
im.save(OUT/'hylsia-how-it-works.png',dpi=(240,240))
im.resize((1400,1040),Image.Resampling.LANCZOS).save(OUT/'preview.png')
print(OUT/'hylsia-how-it-works.png')
