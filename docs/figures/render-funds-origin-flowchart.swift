// Reproducible academic figure. Uses macOS Core Graphics; no network or signing.
// swift -module-cache-path /tmp/hylsia-figure-modules docs/figures/render-funds-origin-flowchart.swift
import Foundation
import CoreGraphics
import CoreText
import ImageIO
import PDFKit

let base = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let output = base.appendingPathComponent("output/pdf")
try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
let stem = "hylsia-funds-origin-flowchart-en"
let W: CGFloat = 1240, H: CGFloat = 1510, paperScale: CGFloat = 0.44
var media = CGRect(x: 0, y: 0, width: W * paperScale, height: H * paperScale)
let pdf = output.appendingPathComponent(stem + ".pdf")
let ctx = CGContext(pdf as CFURL, mediaBox: &media, [
    kCGPDFContextTitle: "Hylsia Funds Origin Certificate - Proposed Level-1 Workflow",
    kCGPDFContextAuthor: "Hylsia Research",
    kCGPDFContextSubject: "Phase A design proposal, 26 November 2026. No implementation or signing."
] as CFDictionary)!
ctx.beginPDFPage(nil)
ctx.translateBy(x: 0, y: media.height)
ctx.scaleBy(x: paperScale, y: -paperScale)

var svg: [String] = [
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1240\" height=\"1510\" viewBox=\"0 0 1240 1510\" role=\"img\" aria-labelledby=\"title desc\">",
    "<title id=\"title\">Hylsia Funds Origin Certificate: Proposed Level-1 Workflow</title>",
    "<desc id=\"desc\">Academic flowchart separating local certificate creation, verifier challenge exchange, historical Ethereum checks, recipient attestation, result states and RPC trust limitations. Phase A proposal only.</desc>"
]
func esc(_ s: String) -> String {
    s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;")
}
func color(_ hex: String) -> CGColor {
    let raw = hex.replacingOccurrences(of: "#", with: "")
    let n = UInt32(raw, radix: 16)!
    return CGColor(red: CGFloat((n >> 16) & 255)/255, green: CGFloat((n >> 8) & 255)/255, blue: CGFloat(n & 255)/255, alpha: 1)
}
let ink = "#243746", muted = "#52616D", lineColor = "#61717D"
func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, fill: String = "#FFFFFF", stroke: String = "#B4BEC6", radius: CGFloat = 0, width: CGFloat = 1.5, dash: [CGFloat] = []) {
    let r = CGRect(x: x, y: y, width: w, height: h)
    let path = CGPath(roundedRect: r, cornerWidth: radius, cornerHeight: radius, transform: nil)
    ctx.saveGState(); ctx.addPath(path); ctx.setFillColor(color(fill)); ctx.setStrokeColor(color(stroke)); ctx.setLineWidth(width); ctx.setLineDash(phase: 0, lengths: dash); ctx.drawPath(using: .fillStroke); ctx.restoreGState()
    let d = dash.isEmpty ? "" : " stroke-dasharray=\"\(dash.map{String(Double($0))}.joined(separator: ","))\""
    svg.append("<rect x=\"\(x)\" y=\"\(y)\" width=\"\(w)\" height=\"\(h)\" rx=\"\(radius)\" fill=\"\(fill)\" stroke=\"\(stroke)\" stroke-width=\"\(width)\"\(d)/>")
}
func text(_ s: String, _ x: CGFloat, _ y: CGFloat, size: CGFloat = 19, bold: Bool = false, fill: String = "#243746", align: String = "left", serif: Bool = false) {
    let fontName = serif ? (bold ? "TimesNewRomanPS-BoldMT" : "TimesNewRomanPSMT") : (bold ? "Helvetica-Bold" : "Helvetica")
    let font = CTFontCreateWithName(fontName as CFString, size, nil)
    let attrs: [NSAttributedString.Key: Any] = [NSAttributedString.Key(kCTFontAttributeName as String): font, NSAttributedString.Key(kCTForegroundColorAttributeName as String): color(fill)]
    let a = NSAttributedString(string: s, attributes: attrs)
    let line = CTLineCreateWithAttributedString(a)
    let measured = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
    let dx = align == "center" ? -measured / 2 : (align == "right" ? -measured : 0)
    ctx.saveGState(); ctx.translateBy(x: x + dx, y: y + size * 0.84); ctx.scaleBy(x: 1, y: -1); ctx.textMatrix = .identity; ctx.textPosition = .zero; CTLineDraw(line, ctx); ctx.restoreGState()
    let anchor = align == "center" ? "middle" : (align == "right" ? "end" : "start")
    let family = serif ? "Times New Roman, Times, serif" : "Helvetica, Arial, sans-serif"
    svg.append("<text x=\"\(x)\" y=\"\(y + size * 0.84)\" font-family=\"\(family)\" font-size=\"\(size)\" font-weight=\"\(bold ? 700 : 400)\" fill=\"\(fill)\" text-anchor=\"\(anchor)\">\(esc(s))</text>")
}
func arrow(_ points: [(CGFloat, CGFloat)], colorHex: String = "#61717D", dash: [CGFloat] = [], head: Bool = true, width: CGFloat = 1.8) {
    guard points.count > 1 else { return }
    ctx.saveGState(); ctx.setStrokeColor(color(colorHex)); ctx.setLineWidth(width); ctx.setLineJoin(.round); ctx.setLineDash(phase: 0, lengths: dash)
    ctx.beginPath(); ctx.move(to: CGPoint(x: points[0].0, y: points[0].1)); for p in points.dropFirst() { ctx.addLine(to: CGPoint(x: p.0, y: p.1)) }; ctx.strokePath(); ctx.restoreGState()
    let d = dash.isEmpty ? "" : " stroke-dasharray=\"\(dash.map{String(Double($0))}.joined(separator: ","))\""
    svg.append("<polyline points=\"\(points.map{"\($0.0),\($0.1)"}.joined(separator: " "))\" fill=\"none\" stroke=\"\(colorHex)\" stroke-width=\"\(width)\" stroke-linejoin=\"round\"\(d)/>")
    if head {
        let end = points.last!, before = points[points.count-2]
        let a = atan2(end.1-before.1, end.0-before.0), len: CGFloat = 10, spread: CGFloat = 0.43
        let p1 = (end.0-len*cos(a-spread), end.1-len*sin(a-spread)), p2 = (end.0-len*cos(a+spread), end.1-len*sin(a+spread))
        ctx.saveGState(); ctx.setFillColor(color(colorHex)); ctx.beginPath(); ctx.move(to: CGPoint(x:end.0,y:end.1)); ctx.addLine(to:CGPoint(x:p1.0,y:p1.1)); ctx.addLine(to:CGPoint(x:p2.0,y:p2.1)); ctx.closePath(); ctx.fillPath(); ctx.restoreGState()
        svg.append("<polygon points=\"\(end.0),\(end.1) \(p1.0),\(p1.1) \(p2.0),\(p2.1)\" fill=\"\(colorHex)\"/>")
    }
}
func diamond(_ cx: CGFloat, _ cy: CGFloat, _ w: CGFloat, _ h: CGFloat) {
    let p = [(cx,cy-h/2),(cx+w/2,cy),(cx,cy+h/2),(cx-w/2,cy)]
    ctx.saveGState();ctx.setFillColor(color("#F1F4F7"));ctx.setStrokeColor(color(lineColor));ctx.setLineWidth(1.6);ctx.beginPath();ctx.move(to:CGPoint(x:p[0].0,y:p[0].1));for v in p.dropFirst(){ctx.addLine(to:CGPoint(x:v.0,y:v.1))};ctx.closePath();ctx.drawPath(using:.fillStroke);ctx.restoreGState()
    svg.append("<polygon points=\"\(p.map{"\($0.0),\($0.1)"}.joined(separator:" "))\" fill=\"#F1F4F7\" stroke=\"\(lineColor)\" stroke-width=\"1.6\"/>")
}
func box(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ title: String, _ body: [String], accent: String = "#3F5C70", fill: String = "#F7F9FB") {
    rect(x,y,w,h,fill:fill,stroke:"#AAB7C1",radius:5)
    rect(x,y,4,h,fill:accent,stroke:accent,width:0)
    text(title,x+w/2,y+15,size:20,bold:true,align:"center")
    for (i,s) in body.enumerated() {text(s,x+w/2,y+43+CGFloat(i)*24,size:17.5,fill:muted,align:"center")}
}

rect(0,0,W,H,fill:"#FFFFFF",stroke:"#FFFFFF",width:0)
text("Hylsia Funds Origin Certificate",W/2,34,size:34,bold:true,align:"center",serif:true)
text("Proposed Level-1 creation and independent verification workflow",W/2,80,size:22,align:"center",serif:true)
rect(390,120,460,31,fill:"#F4F1E8",stroke:"#C6BDA7",radius:3,width:1)
text("PHASE A DESIGN PROPOSAL - NOT IMPLEMENTED",W/2,128,size:14,bold:true,fill:"#655940",align:"center")
text("Ethereum Mainnet (chain 1)  |  USDC  |  fixed pool",W/2,168,size:18,bold:true,align:"center")
text("0x02845158aef237047B741af64178494fe2757fFA",W/2,195,size:17,fill:muted,align:"center")

// Lane backgrounds, with a deliberately clear central exchange corridor.
rect(36,241,512,735,fill:"#FFFFFF",stroke:"#B7C2CB",radius:6)
rect(664,241,540,735,fill:"#FFFFFF",stroke:"#B7C2CB",radius:6)
text("(a) Certificate Creation",292,257,size:23,bold:true,align:"center",serif:true)
text("User device and recipient wallet",292,287,size:16.5,fill:muted,align:"center")
text("(b) Independent Verification",934,257,size:23,bold:true,align:"center",serif:true)
text("Verifier device; no vault or wallet connection required",934,287,size:16,fill:muted,align:"center")

box(60,327,464,92,"1. Select a confirmed withdrawal",["Encrypted activity log or local rediscovery","Private withdraw only; reject ragequit"])
box(60,463,464,92,"2. Reconstruct public payload",["Transaction, recipient, gross amount and fee","Historical ASP root and publication record"])
box(60,599,464,72,"3. Import verifier challenge",["Verifier identity, random nonce and expiry"])
box(60,715,464,92,"4. Obtain recipient attestation",["Off-chain EIP-712 signature over all fields","No approval or on-chain transaction"])
box(60,851,464,78,"5. Export Level-1 certificate",["Versioned JSON + printable view / PDF"])

box(688,327,492,72,"Issue a fresh challenge",["Retain expected values and a single-use nonce ledger"])
box(688,451,492,92,"1. Import and validate certificate",["Strict schema; fixed chain, pool and token","Compare with independently retained challenge"])
box(688,587,492,92,"2. Read the selected Ethereum RPC",["Canonical receipt and successful direct withdraw","Match calldata, public signals and event fields"])
box(688,723,492,92,"3. Verify historical ASP evidence",["Replay the 16-publication ring and publisher role","Rebuild the policy-v1 recipe to the same root"])
box(688,859,492,78,"4. Check recipient and challenge",["Signature, verifier identity, expiry and unused nonce"])

for (a,b) in [(419.0,463.0),(555.0,599.0),(671.0,715.0),(807.0,851.0)] {arrow([(292,CGFloat(a)),(292,CGFloat(b))])}
arrow([(934,399),(934,451)])
text("Retained challenge",950,414,size:14,fill:muted)
// The challenge and certificate are exchanged manually, not uploaded to Hylsia.
arrow([(688,363),(583,363),(583,635),(524,635)],colorHex:"#7E7053",dash:[6,5])
text("Challenge",578,344,size:14,fill:"#796A4D",align:"center")
arrow([(524,890),(631,890),(631,497),(688,497)],colorHex:"#496C7A",dash:[6,5])
text("JSON",577,868,size:14,fill:"#496C7A",align:"center")
for (a,b) in [(543.0,587.0),(679.0,723.0),(815.0,859.0)] {arrow([(934,CGFloat(a)),(934,CGFloat(b))])}

// Verdicts remain distinct: a missing history is not proof of forgery.
arrow([(934,937),(934,984)])
diamond(934,1027,226,86)
text("All checks pass?",934,1018,size:17,bold:true,align:"center")
arrow([(874,1047),(804,1083),(804,1113)],colorHex:"#406752")
text("Yes",795,1082,size:15,bold:true,fill:"#406752",align:"right")
arrow([(994,1047),(1075,1083),(1075,1113)],colorHex:"#80634F")
text("Otherwise",1086,1082,size:15,bold:true,fill:"#80634F")
rect(675,1113,258,100,fill:"#EFF5F0",stroke:"#6B8C77",radius:5)
text("Consume nonce atomically",804,1129,size:17,bold:true,fill:"#355741",align:"center")
text("Verified for this challenge",804,1158,size:17,bold:true,fill:"#355741",align:"center")
text("Historical claim only",804,1185,size:15,fill:muted,align:"center")
rect(956,1113,245,100,fill:"#F8F3EE",stroke:"#AA907B",radius:5)
text("No verified result",1078.5,1129,size:18,bold:true,fill:"#76553E",align:"center")
text("Failed / incomplete /",1078.5,1158,size:17,fill:muted,align:"center")
text("unsupported",1078.5,1184,size:17,fill:muted,align:"center")

// Privacy boundary and carefully bounded statement, independent of operator API.
rect(36,1007,512,206,fill:"#FAFAF8",stroke:"#AEB7BC",radius:5)
text("Privacy boundary and claim limits",59,1026,size:20,bold:true,serif:true)
for (i,s) in [
    "No Hylsia API requests or certificate uploads.",
    "No seed, note secrets, deposit label or commitment.",
    "No disclosure of the selected deposit or change path.",
    "Attests ASP acceptance and recipient control only.",
    "Does not establish that funds are absolutely clean."
].enumerated() {text(s,59,1062+CGFloat(i)*27,size:17,fill:muted)}

// Read-only RPC is an external trust boundary, not a Hylsia verification service.
rect(36,1256,1168,100,fill:"#F3F6F8",stroke:"#99ABB8",radius:5,dash:[5,4])
text("External data boundary: verifier-selected Ethereum RPC",620,1274,size:21,bold:true,align:"center",serif:true)
text("Public chain reads only. The RPC can observe the transaction hash, IP address and timing.",620,1308,size:17,fill:muted,align:"center")
text("No raw certificate, challenge or signature is uploaded. A dishonest RPC remains a trust limitation.",620,1333,size:17,fill:muted,align:"center")
arrow([(1180,633),(1221,633),(1221,1306),(1204,1306)],colorHex:"#708593",dash:[2,5])

arrow([(49,1390),(95,1390)],head:false,width:1.8)
text("Local processing",105,1381,size:15,fill:muted)
arrow([(304,1390),(350,1390)],dash:[6,5],head:false)
text("Manual exchange",360,1381,size:15,fill:muted)
arrow([(561,1390),(607,1390)],dash:[2,5],head:false)
text("RPC reads",617,1381,size:15,fill:muted)
text("Scope: EOA recipient; direct pool call; screening policy v1.",1198,1381,size:14,fill:muted,align:"right")
text("Figure 1. Proposed privacy-preserving certificate workflow for the Ethereum USDC pool.",36,1430,size:19,serif:true)
text("Root evidence is historical; operator screening quality and present-day funds status are not certified.",36,1458,size:17,fill:muted,serif:true)
text("Phase A design, 26 November 2026. Phase B implementation and recipient signing require approval.",36,1483,size:15,fill:muted,serif:true)

ctx.endPDFPage(); ctx.closePDF()
svg.append("</svg>")
try svg.joined(separator:"\n").write(to:output.appendingPathComponent(stem+".svg"),atomically:true,encoding:.utf8)

// Render the final vector PDF through Core Graphics for independent visual QA.
let doc = CGPDFDocument(pdf as CFURL)!, page = doc.page(at:1)!
func render(_ scale: CGFloat, _ name: String) throws {
    let width = Int(W*scale), height = Int(H*scale)
    let bitmap = CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:width*4,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    bitmap.setFillColor(color("#FFFFFF"));bitmap.fill(CGRect(x:0,y:0,width:width,height:height))
    bitmap.scaleBy(x:scale/paperScale,y:scale/paperScale)
    bitmap.drawPDFPage(page)
    let image = bitmap.makeImage()!
    let dest = CGImageDestinationCreateWithURL(output.appendingPathComponent(name) as CFURL,"public.png" as CFString,1,nil)!
    CGImageDestinationAddImage(dest,image,[kCGImagePropertyDPIWidth:scale*72/paperScale,kCGImagePropertyDPIHeight:scale*72/paperScale] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else {throw NSError(domain:"figure",code:1)}
}
try render(3,stem+".png")
try render(1,stem+"-preview.png")
let checkPDF = PDFDocument(url:pdf)!
precondition(checkPDF.pageCount == 1, "Figure must be one page")
let extracted = checkPDF.string ?? ""
for required in ["Hylsia Funds Origin Certificate", "DESIGN PROPOSAL", "EIP-712", "Verified for this challenge", "No verified result", "dishonest RPC"] {
    precondition(extracted.contains(required), "Missing or unextractable PDF text: " + required)
}
print("Created vector PDF and SVG; PNG 3720 x 4530; rendered PDF preview.")
print("PDF verified: one page, selectable text and required labels present.")
