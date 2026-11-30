"""Export a deterministic, editable architecture figure and its high-resolution PNG."""
from pathlib import Path
from html import escape
import base64
import math
import argparse
import json
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--language', choices=('en',), default='en')
parser.add_argument('--investor', action='store_true', help='Add an English investor progress overview')
args = parser.parse_args()
LANG = args.language
INVESTOR = args.investor
if INVESTOR and LANG != 'en':
    parser.error('--investor requires --language en')
COPY = json.loads((OUT / 'copy_en.json').read_text()) if LANG == 'en' else {}
if INVESTOR:
    COPY.update({
        'Hylsia Local Privacy Architecture': 'Hylsia Investor & Technology Brief',
        'Adapting Aztec PXE design patterns for EVM privacy pools':
            'Deployed EVM pools, local proving, recovery, and PXE-inspired client architecture',
        'HYLSIA / ENGINEERING BRIEF': 'HYLSIA / INVESTOR & ENGINEERING BRIEF',
    })

def translate(value):
    return COPY.get(value, value)

W, H = 3200, 3860 if INVESTOR else 3100
Y_SHIFT = 0
BG, WHITE = '#FAF9FC', '#FFFFFF'
INK, MUTED, LINE = '#282432', '#696373', '#D9D4E2'
PURPLE, LAVENDER = '#7355AA', '#EFEAF8'
GREEN, MINT = '#286856', '#EAF4EF'
AMBER, SAND = '#8E652A', '#FBF4E7'
im = Image.new('RGB', (W, H), BG)
d = ImageDraw.Draw(im)
svg = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">',
       f'<title>{escape(translate("Hylsia Local Privacy Architecture"))}</title>',
       f'<desc>{escape(translate("Adapting Aztec PXE design patterns. The proving worker and artifact cache are implemented; unified preflight is planned."))}</desc>',
       f'<rect width="{W}" height="{H}" fill="{BG}"/>']
checked = []
FONTS = {
    'regular': '/System/Library/Fonts/Supplemental/Arial.ttf',
    'bold': '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    'serif': '/System/Library/Fonts/Supplemental/Georgia.ttf',
    'mono': '/System/Library/Fonts/Menlo.ttc',
}

def font(size, style='regular'):
    return ImageFont.truetype(FONTS[style], size)

def text(x, y, value, size=30, color=INK, style='regular', anchor='left', max_width=None):
    value = translate(value)
    y += Y_SHIFT
    f = font(size, style)
    width = d.textlength(value, font=f)
    if max_width is not None:
        assert width <= max_width, (value, width, max_width)
    if anchor == 'middle': x -= width / 2
    if anchor == 'right': x -= width
    box = d.textbbox((x, y), value, font=f, anchor='lt')
    assert box[0] >= 0 and box[1] >= 0 and box[2] <= W and box[3] <= H, (value, box)
    checked.append((value, box))
    d.text((x, y), value, font=f, fill=color, anchor='lt')
    family = {'regular': 'Arial, sans-serif', 'bold': 'Arial, sans-serif',
              'serif': 'Georgia, serif', 'mono': 'Menlo, monospace'}[style]
    weight = '700' if style == 'bold' else '400'
    svg.append(f'<text x="{x:g}" y="{y:g}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{color}" dominant-baseline="text-before-edge">{escape(value)}</text>')

def lines(x, y, values, size=30, gap=45, color=MUTED, style='regular', max_width=None):
    for i, value in enumerate(values):
        text(x, y + i * gap, value, size, color, style, max_width=max_width)

def rect(x, y, w, h, fill=WHITE, stroke=LINE, r=16, width=2, dash=False):
    rendered_y = y + Y_SHIFT
    if dash:
        d.rounded_rectangle((x, rendered_y, x+w, rendered_y+h), radius=r, fill=fill)
        for a, b in [([(x+r,y),(x+w-r,y)], True), ([(x+r,y+h),(x+w-r,y+h)], True),
                     ([(x,y+r),(x,y+h-r)], True), ([(x+w,y+r),(x+w,y+h-r)], True)]:
            line(a, stroke, width, dash=True)
    else:
        d.rounded_rectangle((x, rendered_y, x+w, rendered_y+h), radius=r, fill=fill, outline=stroke, width=width)
    dash_attr = ' stroke-dasharray="13 9"' if dash else ''
    svg.append(f'<rect x="{x}" y="{rendered_y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{width}"{dash_attr}/>')

def line(points, color=PURPLE, width=4, arrow=False, dash=False):
    points = [(x, y + Y_SHIFT) for x, y in points]
    if dash:
        for (x1,y1),(x2,y2) in zip(points, points[1:]):
            distance = math.hypot(x2-x1,y2-y1)
            if not distance: continue
            for start in range(0, int(distance), 24):
                end = min(start+14, distance)
                d.line((x1+(x2-x1)*start/distance, y1+(y2-y1)*start/distance,
                        x1+(x2-x1)*end/distance, y1+(y2-y1)*end/distance), fill=color, width=width)
    else:
        d.line(points, fill=color, width=width, joint='curve')
    coords = ' '.join(f'{x},{y}' for x,y in points)
    dash_attr = ' stroke-dasharray="14 10"' if dash else ''
    svg.append(f'<polyline points="{coords}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round"{dash_attr}/>')
    if arrow:
        x,y = points[-1]
        px,py = points[-2]
        angle = math.atan2(y-py,x-px)
        tip = [(x,y), (x-20*math.cos(angle-.45), y-20*math.sin(angle-.45)),
               (x-20*math.cos(angle+.45), y-20*math.sin(angle+.45))]
        d.polygon(tip, fill=color)
        coords = ' '.join(f'{x:g},{y:g}' for x,y in tip)
        svg.append(f'<polygon points="{coords}" fill="{color}"/>')

def badge(x,y,value,fg=GREEN,bg=MINT,size=23):
    value = translate(value)
    width = math.ceil(d.textlength(value, font=font(size,'bold'))) + 30
    rect(x,y,width,43,bg,bg,r=6,width=1)
    text(x+15,y+10,value,size,fg,'bold')
    return width

def card(x,y,w,step,title,body):
    rect(x,y,w,360)
    text(x+28,y+28,step,23,PURPLE,'bold',max_width=w-56)
    text(x+28,y+88,title,37,INK,'bold',max_width=w-56)
    line([(x+28,y+151),(x+w-28,y+151)],LINE,2)
    lines(x+28,y+185,body,29,48,max_width=w-56)

# Research brief header.
mark = ROOT / 'client/public/brand/hylsia/mark-256.png'
logo = Image.open(mark).convert('RGBA').resize((58,58),Image.Resampling.LANCZOS)
im.paste(logo,(100,78),logo)
encoded = base64.b64encode(mark.read_bytes()).decode()
svg.append(f'<image x="100" y="78" width="58" height="58" href="data:image/png;base64,{encoded}"/>')
text(180,93,'HYLSIA / ENGINEERING BRIEF',27,PURPLE,'bold')
text(3100,96,'23 NOVEMBER 2026',24,MUTED,'mono','right')
text(100,172,'Hylsia Local Privacy Architecture',82,INK,'serif')
text(100,282,'Adapting Aztec PXE design patterns for EVM privacy pools',35,MUTED)

if INVESTOR:
    text(100,352,'Investor highlights / what is built today',44,INK,'bold')
    highlights = [
        (100,435,'DEPLOYED / EXPERIMENTAL','Multichain privacy pools',[
            'ETH + USDG on Ethereum and Robinhood Chain.',
            'USDC on Ethereum.',
            'Separate pools for each network and asset.',
        ]),
        (1130,435,'IMPLEMENTED','Proofs generated on the device',[
            'Prove note ownership without sending the',
            'master seed or private witness to a server.',
            'Transactions and metadata remain public.',
        ]),
        (2160,435,'IMPLEMENTED','Partial withdrawals + recovery',[
            'Withdraw part of a note; retain change.',
            'Restore access with an encrypted backup',
            'and public chain events.',
        ]),
        (100,755,'IMPLEMENTED / CONDITIONS APPLY','Screening + public exit',[
            'Private withdrawals use an association set.',
            'Ragequit does not require ASP approval.',
            'Needs proof, an unspent note, depositor wallet',
            'and gas; protocol and token limits apply.',
        ]),
        (1130,755,'UPDATED PRODUCT INTERFACE','An integrated product to demo',[
            'Dashboard, network and asset selection,',
            'vault, and documentation have been updated.',
            'Product walkthroughs can show the full flow.',
        ]),
        (2160,755,'IMPLEMENTED / PXE-INSPIRED','Local execution modules',[
            'Dedicated proving worker + persistent cache.',
            'Public artifacts bound to protocol, release ID',
            'and SHA-256. Unified preflight is planned.',
        ]),
    ]
    for x,y,status,title,body in highlights:
        accent = status.endswith('PXE-INSPIRED')
        rect(x,y,940,292,MINT if accent else WHITE,'#C7DDD2' if accent else LINE,r=14)
        text(x+28,y+22,status,22,GREEN if accent else PURPLE,'bold',max_width=884)
        text(x+28,y+63,title,34,INK,'bold',max_width=884)
        lines(x+28,y+120,body,29,40,INK,max_width=884)
    Y_SHIFT = 760

# Explicitly distinguish architectural inspiration from Hylsia implementation.
rect(100,360,3000,258,WHITE,LINE,r=18)
text(136,393,'INSPIRATION / AZTEC PXE [1,2]',25,PURPLE,'bold')
lines(136,454,['Private state, synchronization,','simulation, and proving on the client.'],33,48,INK,max_width=1060)
text(1330,425,'DESIGN ADAPTATION',22,MUTED,'bold','middle')
line([(1230,494),(1430,494)],PURPLE,4,arrow=True)
text(1500,393,'ADOPTION / HYLSIA',25,GREEN,'bold')
lines(1500,451,['Proving worker + verified artifact cache.','Circom / snarkjs / Groth16 stack and EVM contracts.'],33,48,INK,max_width=1555)
text(1500,563,'Contribution: local orchestration and proving artifact integrity.',27,MUTED)

# Architecture lanes and four steps.
text(100,692,'Implemented execution flow',46,INK,'bold')
badge(2690,690,'IMPLEMENTED')
rect(80,788,2280,990,'#F0EDF6','#D8D0E4',r=22)
rect(2400,788,720,990,'#F3F5F7','#D7DDE1',r=22)
text(120,822,'USER DEVICE / LOCAL EXECUTION',25,PURPLE,'bold')
text(2440,822,'PUBLIC PATH / EVM',25,'#506371','bold')

card(120,900,660,'01 / PREPARATION','Vault and transaction',[
    'Select note, amount and recipient.',
    'Check eligibility and relayer quote.',
    'Master seed stays in the vault.',
])
card(900,900,660,'02 / PROVING MATERIAL','Verify artifacts',[
    'Match manifest to deployment.',
    'Bind protocol, release ID and hash.',
    'WASM, zkey and vkey are public.',
])
card(1680,900,640,'03 / LOCAL COMPUTATION','Local proving',[
    'Witness handled in a dedicated worker.',
    'Groth16 through snarkjs.',
    'Check session + public signals locally.',
])
card(2440,900,640,'04 / PUBLIC SUBMISSION','Submit and verify',[
    'User wallet / relayer submits.',
    'Proof + public transaction parameters.',
    'EVM contract verifies the proof.',
])
line([(780,1080),(900,1080)],PURPLE,4,arrow=True)
text(840,1031,'Flow',22,PURPLE,anchor='middle')
line([(1560,1080),(1680,1080)],PURPLE,4,arrow=True)
text(1620,1031,'Artifact',22,PURPLE,anchor='middle')
line([(2320,1080),(2440,1080)],'#506371',4,arrow=True)
text(2380,1028,'Proof',22,'#506371',anchor='middle')
text(2380,1110,'+ signals',21,'#506371',anchor='middle')

# Persistent public cache is explicitly outside the private-data path.
rect(900,1378,660,228,WHITE,'#CFC4DF',r=12)
text(928,1403,'PERSISTENT CACHE / PUBLIC FILES',24,PURPLE,'bold')
lines(928,1459,[
    'Hit: recheck size and SHA-256.',
    'Miss / corrupt: download and verify.',
    'Never stores seeds, notes or witnesses.',
],28,43,max_width=604)
line([(1040,1260),(1040,1378)],PURPLE,3,arrow=True)
text(1070,1300,'Read',24,PURPLE)
line([(1420,1378),(1420,1260)],PURPLE,3,arrow=True)
text(1450,1300,'Valid',24,PURPLE)

text(148,1389,'DATA BOUNDARIES',25,GREEN,'bold')
lines(148,1454,[
    'Seed: local vault.',
    'Witness: proving memory.',
    'Cache: public artifacts only.',
],30,47,INK,max_width=604)
text(1708,1389,'EXECUTION CONTROLS',25,GREEN,'bold')
lines(1708,1454,[
    '1 job / worker; managed timeout.',
    'Cleanup on completion / vault lock.',
    'Errors omit witness details.',
],28,47,INK,max_width=584)
rect(2440,1378,640,228,WHITE,'#D7DDE1',r=12)
text(2468,1403,'STILL PUBLIC',24,'#506371','bold')
lines(2468,1459,[
    'Addresses, amounts, timing, and gas.',
    'RPC / relayer may observe metadata.',
    'Usage patterns still affect privacy.',
],28,43,max_width=584)

line([(120,1665),(2320,1665)],'#D2C9DE',2)
text(148,1698,'The master seed never enters the worker; required proof inputs are processed locally.',28,PURPLE,max_width=2144)
text(2468,1698,'Outbound: proof + public parameters.',26,'#506371',max_width=584)

# Proposed work has its own dashed container and status, outside the current flow.
rect(100,1840,3000,228,SAND,'#CFA765',r=16,dash=True)
badge(130,1865,'PLANNED NEXT STEP',AMBER,'#F3E6CA',22)
text(130,1924,'Unified transaction preflight',40,INK,'bold')
text(130,1986,'Unify note, eligibility, quote, payout and change checks before proving.',31,INK,max_width=2940)
text(130,2031,'Target: final simulation uses the actual proof; early checks do not guarantee transaction success.',27,AMBER,max_width=2940)

# Engineering rationale, with benefits qualified by what has actually been tested.
text(100,2141,'Why Hylsia adopts this architecture',44,INK,'bold')
for x in (100,1130,2160):
    line([(x,2220),(x+940,2220)],LINE,2)
text(100,2250,'More responsive UI',37,PURPLE,'bold')
lines(100,2311,['Move proving computation away from','the interface thread into a worker.'],30,43,INK,max_width=940)
text(100,2411,'Browser benchmarks are needed to quantify gains.',25,MUTED,max_width=940)
text(1130,2250,'Reuse downloaded artifacts',37,PURPLE,'bold')
lines(1130,2311,['Valid cached files reduce repeated','proving-file downloads after reload.'],30,43,INK,max_width=940)
text(1130,2411,'Manifest and integrity checks remain in place.',25,MUTED,max_width=940)
text(2160,2250,'Preserve EVM compatibility',37,PURPLE,'bold')
lines(2160,2311,['Circuits, verifiers, deployed contracts,','and backup formats are preserved.'],30,43,INK,max_width=940)
text(2160,2411,'Changes focus on the client execution layer.',25,MUTED,max_width=940)

# Real verification counts, without representing the Node harness as browser benchmarking.
rect(100,2490,3000,230,MINT,'#C7DDD2',r=16)
text(130,2515,'IMPLEMENTATION VALIDATION / 23 NOVEMBER 2026',24,GREEN,'bold')
text(130,2570,'42 tests passed',44,INK,'bold')
text(1130,2570,'6 valid proofs',44,INK,'bold')
text(2160,2570,'3 protocols',44,INK,'bold')
text(130,2628,'Worker lifecycle, cache, and integrity.',27,GREEN,max_width=930)
text(1130,2628,'Commitment + withdrawal for each protocol.',27,GREEN,max_width=930)
text(2160,2628,'v1, v2 ETH, v2 ERC20; signal mutations rejected.',27,GREEN,max_width=900)
text(130,2680,'Method: Vite worker bundle using Node worker_threads transport. These results are not browser benchmarks.',25,GREEN,max_width=2940)

# Scope and readable primary references.
lines(100,2775,[
    'Scope: workers are not security enclaves; hash verification depends on trusted release bindings.',
    'Mainnet remains experimental, with a single-operator trusted setup and no independent audit.',
],27,42,MUTED,max_width=3000)
line([(100,2874),(3100,2874)],LINE,2)
text(100,2900,'[1] PXE: https://docs.aztec.network/developers/docs/foundational-topics/pxe',23,MUTED,max_width=3000)
text(100,2941,'[2] Simulations: https://docs.aztec.network/developers/docs/foundational-topics/pxe/kernelless_simulations',23,MUTED,max_width=3000)
text(100,2982,'[3] Web Workers: https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers',23,MUTED,max_width=3000)
text(100,3023,'Code basis: client/src/privacy/ and scripts/privacy/check-browser-prover.ts. Architectural adaptation using the Hylsia runtime.',23,MUTED,max_width=3000)

svg.append('</svg>')
stem = f'hylsia-investor-technology-brief-{LANG}' if INVESTOR else f'hylsia-pxe-adoption-flowchart-{LANG}'
svg_path = OUT / f'{stem}.svg'
png_path = OUT / f'{stem}.png'
svg_path.write_text('\n'.join(svg),encoding='utf-8')
im.save(png_path,dpi=(240,240))
preview_name = 'preview-investor-en.png' if INVESTOR else f'preview-{LANG}.png'
im.resize((1600,round(H/2)),Image.Resampling.LANCZOS).save(OUT/preview_name)
print(f'Created {png_path.name} ({W} x {H}) and editable SVG; checked {len(checked)} text bounds.')
