# オリジナルキャラクターの SVG を作る（モチーフ ＋ 動物）
# 使い方：python3 make_images.py images
import sys, os, re
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
INK = '#3a2e2e'
S = f'stroke="{INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"'

def eyes(cx, cy, gap=36, r=13):
    s = ''
    for x in (cx - gap, cx + gap):
        s += f'<circle cx="{x}" cy="{cy}" r="{r}" fill="{INK}"/><circle cx="{x+4}" cy="{cy-5}" r="{r*0.35:.1f}" fill="#fff"/>'
    return s
def cheeks(cx, cy, gap=62):
    return ''.join(f'<ellipse cx="{x}" cy="{cy}" rx="16" ry="9" fill="#ff8fa3" opacity="0.7"/>' for x in (cx - gap, cx + gap))
def mouth_w(cx, cy):  # ω の口
    return f'<path d="M{cx-16} {cy} q8 10 16 0 q8 10 16 0" fill="none" {S} stroke-width="5"/>'
def smile(cx, cy, w=18):
    return f'<path d="M{cx-w} {cy} q{w} {w} {w*2} 0" fill="none" {S} stroke-width="5"/>'
def dedupe(text):
    # 同じタグに同じ属性が 2 回あると画像として読めないので、後に書いたほうだけ残す
    def fix(m):
        attrs = re.findall(r'([\w:-]+)="([^"]*)"', m.group(2))
        merged = dict(attrs)
        return '<' + m.group(1) + ''.join(f' {k}="{v}"' for k, v in merged.items()) + m.group(3)
    return re.sub(r'<(\w+)((?:\s+[\w:-]+="[^"]*")*)\s*(/?>)', fix, text)
def svg(body, bg):
    return dedupe(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><rect width="400" height="400" rx="40" fill="{bg}"/>{body}</svg>')

chars = {}

# 1 いちごニャン：いちごの体にネコの耳とひげ
seeds = ''.join(f'<ellipse cx="{x}" cy="{y}" rx="4" ry="7" fill="#ffe27a"/>' for x, y in [(130,260),(170,300),(230,300),(270,260),(200,330),(150,215),(250,215),(115,190),(285,190)])
chars['01'] = svg(f'''
<path d="M108 165 L118 72 L178 120 Z" fill="#e8384f" {S}/><path d="M292 165 L282 72 L222 120 Z" fill="#e8384f" {S}/>
<path d="M200 112 C300 100 334 170 314 232 C294 300 236 350 200 362 C164 350 106 300 86 232 C66 170 100 100 200 112 Z" fill="#e8384f" {S}/>
{seeds}
<path d="M200 128 L170 96 L188 104 L200 80 L212 104 L230 96 Z" fill="#4cbf63" {S} stroke-width="5"/>
{eyes(200, 200)}{cheeks(200, 232)}{mouth_w(200, 236)}
<path d="M120 228 h-40 M122 244 l-38 10 M280 228 h40 M278 244 l38 10" {S} stroke-width="4"/>
''', '#fff1f3')

# 2 おにぎりペン：おにぎりの体にペンギンのくちばし・羽・足
chars['02'] = svg(f'''
<ellipse cx="78" cy="235" rx="22" ry="52" transform="rotate(25 78 235)" fill="#2b3a67" {S}/>
<ellipse cx="322" cy="235" rx="22" ry="52" transform="rotate(-25 322 235)" fill="#2b3a67" {S}/>
<path d="M200 70 Q218 70 228 88 L334 288 Q346 322 306 322 L94 322 Q54 322 66 288 L172 88 Q182 70 200 70 Z" fill="#ffffff" {S}/>
<path d="M140 250 H260 V322 H140 Z" fill="#1f3329" {S} stroke-width="5"/>
{eyes(200, 178, 34)}{cheeks(200, 210, 58)}
<path d="M182 200 L218 200 L200 224 Z" fill="#ff9a2e" {S} stroke-width="5"/>
<ellipse cx="160" cy="340" rx="28" ry="12" fill="#ff9a2e" {S} stroke-width="5"/><ellipse cx="240" cy="340" rx="28" ry="12" fill="#ff9a2e" {S} stroke-width="5"/>
''', '#eef6ff')

# 3 すいかウサ：すいかの体にウサギの長い耳
wseeds = ''.join(f'<path d="M{x} {y} q5 -12 10 0 q-5 8 -10 0 Z" fill="{INK}"/>' for x, y in [(112,186),(278,186),(155,250),(235,250),(195,266)])
chars['03'] = svg(f'''
<ellipse cx="150" cy="105" rx="26" ry="72" transform="rotate(-12 150 105)" fill="#fff" {S}/><ellipse cx="150" cy="110" rx="11" ry="50" transform="rotate(-12 150 110)" fill="#ffb3c4"/>
<ellipse cx="250" cy="105" rx="26" ry="72" transform="rotate(12 250 105)" fill="#fff" {S}/><ellipse cx="250" cy="110" rx="11" ry="50" transform="rotate(12 250 110)" fill="#ffb3c4"/>
<path d="M60 170 A140 140 0 0 0 340 170 Z" fill="#3c9a4b" {S}/>
<path d="M78 170 A122 122 0 0 0 322 170 Z" fill="#f4fbe9"/>
<path d="M92 170 A108 108 0 0 0 308 170 Z" fill="#ff5a6a"/>
<path d="M60 170 H340" {S}/>
{wseeds}{eyes(200, 205, 40)}{cheeks(200, 232, 66)}{mouth_w(200, 232)}
''', '#f3fff0')

# 4 くもワン：雲の体にイヌのたれ耳・鼻・舌
circles = [(140,225,68),(215,185,85),(285,230,62),(205,262,78),(110,265,45),(300,275,45)]
outline = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff" {S} stroke-width="12"/>' for x, y, r in circles)
fill = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff"/>' for x, y, r in circles)
chars['04'] = svg(f'''
{outline}{fill}
<ellipse cx="122" cy="200" rx="26" ry="52" transform="rotate(22 122 200)" fill="#b07a4f" {S}/>
<ellipse cx="292" cy="196" rx="26" ry="52" transform="rotate(-22 292 196)" fill="#b07a4f" {S}/>
{eyes(205, 215, 40)}{cheeks(205, 250, 70)}
<ellipse cx="205" cy="245" rx="16" ry="11" fill="{INK}"/>
<path d="M190 262 q15 12 30 0" fill="none" {S} stroke-width="5"/>
<path d="M198 266 q7 26 14 0" fill="#ff7d93" {S} stroke-width="4"/>
''', '#dff1ff')

# 5 きのこケロ：カエルの体にきのこのかさ
dots = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff"/>' for x, y, r in [(130,140,18),(200,105,22),(270,140,18),(165,175,10),(240,178,10)])
chars['05'] = svg(f'''
<ellipse cx="200" cy="275" rx="128" ry="92" fill="#5cc46a" {S}/>
<ellipse cx="200" cy="300" rx="70" ry="45" fill="#c9f0b0"/>
<path d="M58 205 Q58 70 200 64 Q342 70 342 205 Q200 232 58 205 Z" fill="#e04848" {S}/>
{dots}
<circle cx="150" cy="250" r="24" fill="#fff" {S} stroke-width="5"/><circle cx="250" cy="250" r="24" fill="#fff" {S} stroke-width="5"/>
<circle cx="154" cy="254" r="11" fill="{INK}"/><circle cx="254" cy="254" r="11" fill="{INK}"/>
{cheeks(200, 285, 82)}
<path d="M150 290 q50 32 100 0" fill="none" {S} stroke-width="5"/>
''', '#f5ffe9')

# 6 ドーナツパンダ：ドーナツの体にパンダの耳と目のまわり
spr = ''.join(f'<rect x="{x}" y="{y}" width="16" height="6" rx="3" fill="{c}" transform="rotate({a} {x} {y})"/>' for x, y, c, a in [(110,240,'#ff6b8b',30),(290,240,'#6bc5ff',-40),(130,290,'#ffd34d',-20),(255,295,'#7be07b',50),(200,320,'#ff6b8b',10),(95,190,'#ffd34d',70),(300,185,'#7be07b',-60)])
chars['06'] = svg(f'''
<circle cx="102" cy="98" r="38" fill="{INK}"/><circle cx="298" cy="98" r="38" fill="{INK}"/>
<circle cx="200" cy="210" r="140" fill="#e2a868" {S}/>
<path d="M200 82 C270 80 330 130 330 205 C330 250 310 280 290 300 C270 290 260 315 240 318 C220 330 180 330 160 318 C140 315 130 290 110 300 C90 280 70 250 70 205 C70 130 130 80 200 82 Z" fill="#fff"/>
{spr}
<ellipse cx="150" cy="150" rx="26" ry="32" transform="rotate(-25 150 150)" fill="{INK}"/><ellipse cx="250" cy="150" rx="26" ry="32" transform="rotate(25 250 150)" fill="{INK}"/>
<circle cx="154" cy="150" r="9" fill="#fff"/><circle cx="246" cy="150" r="9" fill="#fff"/>
<ellipse cx="200" cy="185" rx="12" ry="8" fill="{INK}"/>
<circle cx="200" cy="245" r="44" fill="#ffe7c2" {S}/>
''', '#fff6ea')

# 7 サボテンクマ：サボテンの体にクマの耳と鼻、鉢植え
spines = ''.join(f'<path d="M{x} {y} l{dx} {dy}" stroke="#2f6b3a" stroke-width="4" stroke-linecap="round"/>' for x, y, dx, dy in [(150,250,-10,-4),(250,250,10,-4),(160,285,-10,4),(240,285,10,4),(100,180,-10,-2),(300,180,10,-2)])
chars['07'] = svg(f'''
<circle cx="160" cy="112" r="26" fill="#58b368" {S}/><circle cx="240" cy="112" r="26" fill="#58b368" {S}/>
<circle cx="160" cy="112" r="12" fill="#ffc2cf"/><circle cx="240" cy="112" r="12" fill="#ffc2cf"/>
<rect x="82" y="150" width="44" height="100" rx="22" fill="#58b368" {S}/>
<rect x="274" y="150" width="44" height="100" rx="22" fill="#58b368" {S}/>
<rect x="132" y="105" width="136" height="215" rx="68" fill="#58b368" {S}/>
<path d="M120 225 H140 M280 225 H260" stroke="#58b368" stroke-width="30"/>
{spines}
{eyes(200, 185, 32)}{cheeks(200, 215, 50)}
<ellipse cx="200" cy="225" rx="28" ry="20" fill="#d7f2c4" {S} stroke-width="4"/>
<ellipse cx="200" cy="218" rx="9" ry="6" fill="{INK}"/>
<path d="M120 300 H280 L262 375 H138 Z" fill="#cf7446" {S}/>
<rect x="112" y="290" width="176" height="28" rx="8" fill="#e08a5a" {S}/>
''', '#fffbe6')

# 8 でんきゅうピヨ：電球の体にヒヨコのくちばし・羽・とさか
rays = ''.join(f'<path d="M{x1} {y1} L{x2} {y2}" stroke="#ffcf3a" stroke-width="8" stroke-linecap="round"/>' for x1, y1, x2, y2 in [(200,30,200,52),(95,75,110,92),(305,75,290,92),(50,170,72,172),(350,170,328,172)])
chars['08'] = svg(f'''
{rays}
<path d="M178 70 q-10 -26 8 -30 q2 18 8 26 q6 -30 22 -26 q-6 18 -10 30 Z" fill="#ffd84a" {S} stroke-width="5"/>
<ellipse cx="96" cy="200" rx="22" ry="38" transform="rotate(30 96 200)" fill="#ffd84a" {S}/>
<ellipse cx="304" cy="200" rx="22" ry="38" transform="rotate(-30 304 200)" fill="#ffd84a" {S}/>
<path d="M200 68 C270 68 312 120 312 175 C312 220 280 245 262 270 L258 296 H142 L138 270 C120 245 88 220 88 175 C88 120 130 68 200 68 Z" fill="#fff07a" {S}/>
<rect x="142" y="296" width="116" height="20" rx="6" fill="#b9c1cc" {S} stroke-width="5"/>
<rect x="148" y="316" width="104" height="20" rx="6" fill="#9aa4b2" {S} stroke-width="5"/>
<rect x="156" y="336" width="88" height="20" rx="6" fill="#b9c1cc" {S} stroke-width="5"/>
<path d="M185 356 H215 L208 372 H192 Z" fill="{INK}"/>
{eyes(200, 165, 38)}{cheeks(200, 198, 64)}
<path d="M184 186 L216 186 L200 206 Z" fill="#ff9a2e" {S} stroke-width="5"/>
''', '#fffdf0')

# 9 ちょうちんタコ：ちょうちんの体にタコの足とすぼめた口
legs = ''
for i, x in enumerate([128, 156, 184, 216, 244, 272]):
    d = -1 if i % 2 == 0 else 1
    legs += f'<path d="M{x} 300 q{d*18} 30 0 52 q{-d*14} 18 {d*8} 30" fill="none" stroke="#e23b3b" stroke-width="22" stroke-linecap="round"/>'
    legs += f'<path d="M{x} 300 q{d*18} 30 0 52 q{-d*14} 18 {d*8} 30" fill="none" stroke="{INK}" stroke-width="30" stroke-linecap="round" opacity="0"/>'
ribs = ''.join(f'<path d="M{200-w} {y} Q200 {y+14} {200+w} {y}" fill="none" stroke="#a82222" stroke-width="4"/>' for y, w in [(110,80),(140,103),(170,110),(200,110),(230,104),(260,86)])
chars['09'] = svg(f'''
{legs}
<ellipse cx="200" cy="188" rx="115" ry="122" fill="#e23b3b" {S}/>
{ribs}
<rect x="160" y="58" width="80" height="26" rx="6" fill="{INK}"/>
<rect x="160" y="292" width="80" height="24" rx="6" fill="{INK}"/>
<path d="M200 58 V36" {S}/>
<circle cx="155" cy="175" r="22" fill="#fff" {S} stroke-width="5"/><circle cx="245" cy="175" r="22" fill="#fff" {S} stroke-width="5"/>
<circle cx="158" cy="179" r="10" fill="{INK}"/><circle cx="242" cy="179" r="10" fill="{INK}"/>
{cheeks(200, 215, 78)}
<ellipse cx="200" cy="232" rx="18" ry="15" fill="#ff8a8a" {S} stroke-width="5"/>
<ellipse cx="200" cy="232" rx="7" ry="6" fill="{INK}"/>
''', '#fff0e6')

# 10 かがみもちゾウ：鏡もちの体にゾウの大きな耳と鼻、上にみかん
chars['10'] = svg(f'''
<path d="M70 330 H330 L312 380 H88 Z" fill="#d9a35b" {S}/>
<rect x="60" y="318" width="280" height="24" rx="6" fill="#e8b874" {S} stroke-width="5"/>
<ellipse cx="200" cy="280" rx="140" ry="52" fill="#fffaf0" {S}/>
<ellipse cx="88" cy="190" rx="52" ry="62" transform="rotate(-15 88 190)" fill="#f2f2f6" {S}/><ellipse cx="94" cy="192" rx="30" ry="40" transform="rotate(-15 94 192)" fill="#ffd3dc"/>
<ellipse cx="312" cy="190" rx="52" ry="62" transform="rotate(15 312 190)" fill="#f2f2f6" {S}/><ellipse cx="306" cy="192" rx="30" ry="40" transform="rotate(15 306 192)" fill="#ffd3dc"/>
<ellipse cx="200" cy="200" rx="110" ry="58" fill="#fffaf0" {S}/>
<circle cx="200" cy="112" r="40" fill="#ff9a2e" {S}/>
<path d="M200 74 q14 -22 34 -12 q-14 18 -34 12 Z" fill="#4cbf63" {S} stroke-width="4"/>
{eyes(200, 190, 44, 11)}{cheeks(200, 212, 74)}
<path d="M190 205 C188 240 196 262 220 262 C236 262 240 248 230 244" fill="none" stroke="{INK}" stroke-width="30" stroke-linecap="round"/>
<path d="M190 205 C188 240 196 262 220 262 C236 262 240 248 230 244" fill="none" stroke="#fffaf0" stroke-width="18" stroke-linecap="round"/>
''', '#f6f3ff')

for k, v in chars.items():
    open(f'{out}/{k}.svg', 'w').write(v)
print('ok', len(chars))
